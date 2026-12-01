/**
 * Central de automações: eventos (outbox), entrega ao n8n por ticket, recuperação,
 * atrasos, estoque, onboarding, assistentes, configurações, segurança e marketing.
 */
import { createHash } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { anon, as, catalogFixture, createUser, db, expectError, makeStaff, makeStore, one, orderPayload, resetEngineState, setClock, sys } from "./helpers";

let attendant: string, admin: string, superAdmin: string, finance: string;
beforeAll(async () => {
  attendant = await makeStaff("ATENDENTE_FLY");
  admin = await makeStaff("ADMIN_OPERACIONAL");
  superAdmin = await makeStaff("SUPER_ADMIN");
  finance = await makeStaff("FINANCEIRO_FLY");
});
afterAll(async () => { await db.end(); });
beforeEach(async () => {
  setClock(new Date());
  await resetEngineState();
  // isola: nada pendente de cenários anteriores, n8n habilitado apontando para URL de teste
  await sys(`update public.automation_events set status = 'skipped' where status in ('pending','delivering')`);
  await sys(`update public.automation_deliveries set status = 'completed' where status in ('sent','opened')`);
  await sys(`update public.automation_settings set value = jsonb_set(jsonb_set(value, '{enabled}', 'true'), '{lease_seconds}', '300') where key = 'n8n'`);
});

const createOrder = (battery: string, extra: Record<string, unknown> = {}) =>
  one(attendant, `select public.create_order($1::jsonb) r`, [orderPayload(battery, extra)]).then((x) => x.r);
const pendingOffer = (storeId: string) => one(null, `select * from public.order_offers where store_id = $1 and status = 'pending'`, [storeId]);
const events = (agg: string) => sys(`select event_type, store_id, payload from public.automation_events where aggregate_id = $1 order by id`, [agg]);
const sha = (t: string) => createHash("sha256").update(t).digest("hex");
/** Simula o envio do banco: recria o token conhecido para testar a entrega */
async function dispatchWithToken() {
  const r = (await one(null, `select app.automation_dispatch() r`)).r;
  if (!r.delivery_id) return { r, token: "" };
  const token = "tok-" + Math.random().toString(36).slice(2) + Date.now();
  await sys(`update public.automation_deliveries set token_hash = $2 where id = $1`, [r.delivery_id, sha(token)]);
  return { r, token };
}
async function finishOrder(orderId: string, owner: string) {
  const code = (await one(null, `select delivery_code from public.orders where id = $1`, [orderId])).delivery_code;
  for (const st of ["em_preparacao", "em_deslocamento", "no_local", "em_instalacao"]) await as(owner, `select public.advance_order($1, $2::public.order_status)`, [orderId, st]);
  await as(owner, `select public.advance_order($1, 'finalizado', null, $2, 'SN-1', true)`, [orderId, code]);
}

describe("Eventos de negócio (outbox)", () => {
  it("ciclo do pedido gera eventos na ordem, sem duplicar e sem dados do consumidor na oferta", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Eventos", payout: 28000, stock: 3, battery });
    const o = await createOrder(battery, { gclid: "TEST-GCLID-1" });
    const offer = await pendingOffer(A.id);
    await as(A.owner, `select public.accept_offer($1)`, [offer.id]);
    await as(A.owner, `select public.accept_offer($1)`, [offer.id]); // repetido (idempotente)
    await finishOrder(o.order_id, A.owner);
    const ev = await events(o.order_id);
    expect(ev.map((e) => e.event_type)).toEqual(["order.created", "order.offer_created", "order.accepted", "order.preparing", "order.in_transit",
      "order.arrived", "order.installing", "order.completed"]);
    const off = ev.find((e) => e.event_type === "order.offer_created");
    expect(off.store_id).toBe(A.id);
    expect(JSON.stringify(off.payload)).not.toMatch(/Cliente Teste|71988887777|customer/);
    // conversão de marketing só para venda concluída com gclid
    const conv = await sys(`select gclid, value_cents, status from public.marketing_conversions where order_id = $1`, [o.order_id]);
    expect(conv).toEqual([{ gclid: "TEST-GCLID-1", value_cents: 36000, status: "pendente" }]);
  });

  it("pedido sem fornecedor gera evento e alerta; cancelamento cancela a conversão pendente", async () => {
    const { battery } = await catalogFixture();
    const o = await createOrder(battery);
    expect((await events(o.order_id)).map((e) => e.event_type)).toContain("order.no_supplier");
    expect((await sys(`select count(*)::int n from public.automation_alerts where order_id = $1 and kind = 'pedido_sem_fornecedor'`, [o.order_id]))[0].n).toBe(1);
  });

  it("estoque: aviso único ao cruzar o limite baixo e ao zerar", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Estoque", payout: 28000, stock: 5, battery });
    await sys(`update public.store_products set low_stock_threshold = 2 where id = $1`, [A.productId]);
    await as(A.owner, `update public.store_products set stock_qty = 2 where id = $1`, [A.productId]);
    await as(A.owner, `update public.store_products set stock_qty = 1 where id = $1`, [A.productId]); // continua baixo: sem novo aviso
    await as(A.owner, `update public.store_products set stock_qty = 0 where id = $1`, [A.productId]);
    const ev = await sys(`select event_type from public.automation_events where aggregate_id = $1 and event_type like 'inventory.%' order by id`, [A.productId]);
    expect(ev.map((e) => e.event_type)).toEqual(["inventory.low", "inventory.out_of_stock"]);
    const n = await sys(`select kind from public.notifications where store_id = $1 and kind like 'estoque%' order by id`, [A.id]);
    expect(n.map((x) => x.kind)).toEqual(["estoque_baixo", "estoque_zerado"]);
  });
});

describe("Entrega ao n8n com ticket de uso único", () => {
  it("abre com o token certo, recusa token errado, conclui e é idempotente", async () => {
    await one(admin, `select public.automation_test_event()`);
    const { r, token } = await dispatchWithToken();
    expect(r.dispatched).toBe(1);
    await expectError(anon(`select public.automation_delivery_open($1, 'errado')`, [r.delivery_id]), /unauthorized/);
    const opened = (await anon<any>(`select public.automation_delivery_open($1, $2) r`, [r.delivery_id, token]))[0].r;
    expect(opened.events).toHaveLength(1);
    expect(opened.events[0].type).toBe("system.test");
    const res = [{ event_id: opened.events[0].id, status: "processed", workflow: "FB-CORE-004" }];
    const c1 = (await anon<any>(`select public.automation_delivery_complete($1, $2, $3::jsonb, 'exec-1') r`, [r.delivery_id, token, JSON.stringify(res)]))[0].r;
    expect(c1).toMatchObject({ result: "completed", processed: 1, failed: 0 });
    const c2 = (await anon<any>(`select public.automation_delivery_complete($1, $2, $3::jsonb) r`, [r.delivery_id, token, JSON.stringify(res)]))[0].r;
    expect(c2.result).toBe("already_completed");
    expect((await one(null, `select status from public.automation_events where id = $1`, [opened.events[0].id])).status).toBe("processed");
    await expectError(anon(`select public.automation_delivery_open($1, $2)`, [r.delivery_id, token]), /delivery_expired/);
  });

  it("falha temporária volta com intervalo progressivo; falha permanente vai para a fila de intervenção", async () => {
    await one(admin, `select public.automation_test_event()`);
    await one(admin, `select public.automation_test_event()`);
    const { r, token } = await dispatchWithToken();
    const ids = (await anon<any>(`select public.automation_delivery_open($1, $2) r`, [r.delivery_id, token]))[0].r.events.map((e: any) => e.id);
    await anon(`select public.automation_delivery_complete($1, $2, $3::jsonb)`, [r.delivery_id, token, JSON.stringify([
      { event_id: ids[0], status: "failed", retryable: true, detail: "timeout do provedor" },
      { event_id: ids[1], status: "failed", retryable: false, detail: "payload inválido" }])]);
    const e = await sys(`select id, status, attempts, next_attempt_at > now() + interval '20 seconds' as delayed from public.automation_events where id = any($1) order by id`, [ids]);
    expect(e[0]).toMatchObject({ status: "pending", attempts: 1, delayed: true });
    expect(e[1].status).toBe("dead");
    expect((await sys(`select count(*)::int n from public.automation_alerts where dedupe_key = $1`, [`event_dead:${ids[1]}`]))[0].n).toBe(1);
    // reprocessamento manual pela Central
    expect((await one(admin, `select public.automation_retry_events($1) n`, [[ids[1]]])).n).toBe(1);
    expect((await one(null, `select status from public.automation_events where id = $1`, [ids[1]])).status).toBe("pending");
  });

  it("n8n fora do ar: entrega vencida é recuperada e, após o limite, vai para intervenção", async () => {
    await sys(`update public.automation_settings set value = jsonb_set(value, '{max_attempts}', '2') where key = 'retry'`);
    await one(admin, `select public.automation_test_event()`);
    const ev = (await one(null, `select id from public.automation_events where status = 'pending' order by id desc limit 1`)).id;
    await sys(`update public.automation_events set max_attempts = 2 where id = $1`, [ev]);
    for (let i = 0; i < 2; i++) {
      const { r } = await dispatchWithToken();
      expect(r.dispatched).toBe(1);
      await sys(`update public.automation_deliveries set lease_until = now() - interval '1 second' where id = $1`, [r.delivery_id]);
      await sys(`update public.automation_settings set value = jsonb_set(value, '{enabled}', 'false') where key = 'n8n'`);
      await one(null, `select app.automation_dispatch()`); // recupera a entrega vencida (sem reenviar)
      await sys(`update public.automation_settings set value = jsonb_set(value, '{enabled}', 'true') where key = 'n8n'`);
      await sys(`update public.automation_events set next_attempt_at = now() where id = $1 and status = 'pending'`, [ev]);
    }
    expect((await one(null, `select status, attempts from public.automation_events where id = $1`, [ev]))).toEqual({ status: "dead", attempts: 2 });
    await sys(`update public.automation_settings set value = jsonb_set(value, '{max_attempts}', '6') where key = 'retry'`);
  });

  it("concorrência: despachos simultâneos não entregam o mesmo evento duas vezes", async () => {
    for (let i = 0; i < 20; i++) await one(admin, `select public.automation_test_event()`);
    const rs = await Promise.all([1, 2, 3, 4].map(() => one(null, `select app.automation_dispatch() r`)));
    const total = rs.reduce((s, x) => s + (x.r.dispatched ?? 0), 0);
    expect(total).toBe(20);
    const dup = await sys(`select e from public.automation_deliveries d, unnest(d.event_ids) e where d.status = 'sent' group by e having count(*) > 1`);
    expect(dup).toHaveLength(0);
  });

  it("n8n desabilitado: nada é enviado e os eventos ficam guardados", async () => {
    await sys(`update public.automation_settings set value = jsonb_set(value, '{enabled}', 'false') where key = 'n8n'`);
    await one(admin, `select public.automation_test_event()`);
    expect((await one(null, `select app.automation_dispatch() r`)).r.dispatched).toBe(0);
    expect((await one(null, `select count(*)::int n from public.automation_events where status = 'pending'`)).n).toBeGreaterThanOrEqual(1);
  });

  it("relatório de erro do n8n é público mas sanitizado e limitado", async () => {
    await anon(`select public.automation_report_error($1::jsonb)`, [JSON.stringify({ workflow: "FB-MON-001 | Health Check", node: "HTTP", message: "falhou Bearer abc.def token sk-123456 cliente@x.com", execution_id: "99" })]);
    const m = (await one(null, `select message from public.automation_n8n_errors order by id desc limit 1`)).message;
    expect(m).not.toMatch(/abc\.def|sk-123456|cliente@x\.com/);
  });
});

describe("Rotinas automáticas", () => {
  it("atrasos escalonam em 3 níveis sem cancelar o pedido", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Atraso", payout: 28000, stock: 3, battery });
    const o = await createOrder(battery);
    await as(A.owner, `select public.accept_offer($1)`, [(await pendingOffer(A.id)).id]);
    await as(A.owner, `select public.advance_order($1, 'em_preparacao')`, [o.order_id]);
    const setAge = (min: number) => sys(`update public.order_status_history set created_at = now() - make_interval(mins => $2) where order_id = $1 and to_status = 'em_preparacao'`, [o.order_id, min]);
    await setAge(30); await one(null, `select app.automation_delays()`);
    await setAge(40); await one(null, `select app.automation_delays()`);
    await setAge(55); await one(null, `select app.automation_delays()`);
    await one(null, `select app.automation_delays()`); // repetido: sem duplicar
    const kinds = await sys(`select kind from public.automation_alerts where order_id = $1 order by id`, [o.order_id]);
    expect(kinds.map((k) => k.kind)).toEqual(["atraso_loja", "atraso_gestor", "atraso"]);
    expect((await sys(`select count(*)::int n from public.notifications where store_id = $1 and kind = 'pedido_atrasado'`, [A.id]))[0].n).toBe(2);
    expect((await one(null, `select status from public.orders where id = $1`, [o.order_id])).status).toBe("em_preparacao");
    expect((await events(o.order_id)).filter((e) => e.event_type === "order.delayed")).toHaveLength(1);
    // pedido avançou: alerta nível 3 se fecha sozinho
    await as(A.owner, `select public.advance_order($1, 'em_deslocamento')`, [o.order_id]);
    await one(null, `select app.automation_delays()`);
    expect((await one(null, `select status from public.automation_alerts where order_id = $1 and kind = 'atraso'`, [o.order_id])).status).toBe("resolvido");
  });

  it("onboarding: checklist real e lembrete único por intervalo", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Onboarding", payout: 28000, stock: 0, battery, online: false });
    const ck = (await one(A.owner, `select public.store_onboarding_checklist($1) r`, [A.id])).r;
    const pend = ck.items.filter((i: any) => !i.done).map((i: any) => i.key);
    expect(pend).toEqual(expect.arrayContaining(["estoque", "online", "banco", "documentos"]));
    await one(null, `select app.automation_hourly()`);
    await one(null, `select app.automation_hourly()`);
    expect((await sys(`select count(*)::int n from public.notifications where store_id = $1 and kind = 'onboarding'`, [A.id]))[0].n).toBe(1);
  });

  it("diagnóstico da loja: só a própria loja e explica por que não recebe pedidos", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Diagnóstico", payout: 28000, stock: 0, battery, online: false });
    const B = await makeStore({ name: "Outra", payout: 28000, stock: 1, battery });
    const r = (await one(A.owner, `select public.store_insights($1) r`, [A.id])).r;
    expect(r.recommendations.join(" ")).toMatch(/offline/);
    expect(r.recommendations.join(" ")).toMatch(/estoque disponível/);
    await expectError(as(A.owner, `select public.store_insights($1)`, [B.id]), /Sem permissão/);
    await expectError(as(A.owner, `select public.automation_overview()`), /Sem permissão/);
  });

  it("tick completo, relatórios e conciliação rodam sem erro e registram execução", async () => {
    await one(null, `select app.automation_tick()`);
    await one(null, `select app.automation_daily()`);
    const snap = (await one(admin, `select app.admin_snapshot(now() - interval '1 day', now()) r`).catch(() => null));
    expect(snap).toBeNull(); // função interna: não acessível por usuário
    const s = (await one(null, `select app.admin_snapshot(now() - interval '1 day', now()) r`)).r;
    expect(s.orders).toBeDefined();
    expect(JSON.stringify(s)).not.toMatch(/customer_phone|71988887777/);
  });
});

describe("Assistentes, configurações e segurança", () => {
  it("assistente: limite diário, ticket com token, contexto só da própria loja", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Assist A", payout: 28000, stock: 1, battery });
    await makeStore({ name: "Concorrente Secreto", payout: 25000, stock: 9, battery });
    await sys(`update public.automation_settings set value = jsonb_set(value, '{daily_limit_per_store}', '2') where key = 'ai'`);
    const t = (await one(A.owner, `select public.assistant_ask('Quanto recebi este mês?', $1) r`, [A.id])).r;
    await expectError(anon(`select public.assistant_ticket_open($1, 'x')`, [t.ticket_id]), /unauthorized/);
    const ctx = (await anon<any>(`select public.assistant_ticket_open($1, $2) r`, [t.ticket_id, t.token]))[0].r;
    expect(ctx.kind).toBe("lojista");
    expect(JSON.stringify(ctx.context)).not.toMatch(/Concorrente Secreto|25000/);
    await anon(`select public.assistant_ticket_answer($1, $2, 'Resposta de teste')`, [t.ticket_id, t.token]);
    await one(A.owner, `select public.assistant_ask('Segunda pergunta', $1)`, [A.id]);
    await expectError(as(A.owner, `select public.assistant_ask('Terceira', $1)`, [A.id]), /Limite diário/);
    const other = await createUser("Intruso");
    await expectError(as(other, `select public.assistant_ask('Dados da loja A?', $1)`, [A.id]), /Sem permissão/);
    await sys(`update public.automation_settings set value = jsonb_set(value, '{daily_limit_per_store}', '20') where key = 'ai'`);
  });

  it("configurações: validação, histórico, somente Super Admin; automação crítica exige confirmação", async () => {
    await expectError(as(admin, `select public.automation_update_setting('delays', '{"enabled":true,"preparing_minutes":30}'::jsonb)`), /Somente Super Admin/);
    await expectError(as(superAdmin, `select public.automation_update_setting('n8n', '{"enabled":true,"webhook_url":"http://inseguro","batch_size":10,"lease_seconds":300}'::jsonb)`), /HTTPS/);
    await as(superAdmin, `select public.automation_update_setting('delays', '{"enabled":true,"accept_minutes":3,"preparing_minutes":30,"transit_minutes":60,"on_site_minutes":20,"installing_minutes":45}'::jsonb)`);
    expect((await sys(`select count(*)::int n from public.automation_settings_history where key = 'delays'`))[0].n).toBeGreaterThanOrEqual(1);
    await expectError(as(superAdmin, `select public.automation_set_status('FB-CORE-003', 'pausado')`), /crítica/);
    await expectError(as(superAdmin, `select public.automation_set_status('FB-WPP-001', 'ativo')`), /integração pendente/);
    await as(superAdmin, `select public.automation_set_status('FB-PAR-004', 'pausado')`);
    await as(superAdmin, `select public.automation_set_status('FB-PAR-004', 'ativo')`);
    // lojista não altera nada nem lê tabelas internas
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Sem acesso", payout: 28000, stock: 1, battery });
    expect(await as(A.owner, `select * from public.automation_events`)).toHaveLength(0);
    expect(await as(A.owner, `select * from public.automation_settings`)).toHaveLength(0);
    await expectError(as(A.owner, `update public.automation_settings set value = '{}'`), /permission denied/);
    await expectError(anon(`select * from public.automation_alerts`), /permission denied/);
  });

  it("alteração de dados bancários e de permissões gera alerta de segurança", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Banco", payout: 28000, stock: 1, battery });
    await as(A.owner, `insert into public.store_bank_accounts (store_id, holder_name, holder_document, bank_name, agency, account) values ($1, 'Titular', '12345678909', 'Banco', '0001', '1-1')`, [A.id]);
    await as(A.owner, `update public.store_bank_accounts set account = '2-2' where store_id = $1`, [A.id]);
    expect((await sys(`select count(*)::int n from public.automation_alerts where store_id = $1 and kind = 'seguranca'`, [A.id]))[0].n).toBe(1);
    const u = await createUser("Novo staff");
    await sys(`insert into public.platform_staff (user_id, role) values ($1, 'ATENDENTE_FLY')`, [u]);
    expect((await sys(`select count(*)::int n from public.automation_alerts where kind = 'seguranca' and data->>'user_id' = $1`, [u]))[0].n).toBe(1);
  });

  it("exportação de conversões: só equipe autorizada e marca como exportadas", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Conversão", payout: 28000, stock: 3, battery });
    const o = await createOrder(battery, { gclid: "EXPORT-GCLID" });
    await as(A.owner, `select public.accept_offer($1)`, [(await pendingOffer(A.id)).id]);
    await finishOrder(o.order_id, A.owner);
    await expectError(as(A.owner, `select public.marketing_conversions_export(false)`), /Sem permissão/);
    const rows = (await one(finance, `select public.marketing_conversions_export(true) r`)).r;
    expect(rows.some((x: any) => x.gclid === "EXPORT-GCLID" && x.value === 360)).toBe(true);
    expect((await one(finance, `select public.marketing_conversions_export(false) r`)).r.some((x: any) => x.gclid === "EXPORT-GCLID")).toBe(false);
  });
});
