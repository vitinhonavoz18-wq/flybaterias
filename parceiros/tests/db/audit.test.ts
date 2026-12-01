/**
 * Auditoria complementar: financeiro do cancelamento, margem na redistribuição,
 * retorno de prioridade após o intervalo, saúde do sistema e autorização avançada.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { advance, anon, as, catalogFixture, createUser, db, expectError, makeStaff, makeStore, one, orderPayload, resetEngineState, setClock, sys } from "./helpers";

let attendant: string, admin: string, finance: string;
beforeAll(async () => {
  attendant = await makeStaff("ATENDENTE_FLY");
  admin = await makeStaff("ADMIN_OPERACIONAL");
  finance = await makeStaff("FINANCEIRO_FLY");
});
afterAll(async () => { await db.end(); });
beforeEach(async () => { setClock("2026-12-01T17:00:00Z"); await resetEngineState(); });

const createOrder = (battery: string, extra: Record<string, unknown> = {}) =>
  one(attendant, `select public.create_order($1::jsonb) r`, [orderPayload(battery, extra)]).then((x) => x.r);
const pendingOffer = (storeId: string) => one(null, `select * from public.order_offers where store_id = $1 and status = 'pending'`, [storeId]);

describe("Financeiro do cancelamento", () => {
  it("estorna a venda no ledger (idempotente) e abre ocorrência quando o cliente já pagou", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Estorno", payout: 28000, stock: 3, battery });
    const o = await createOrder(battery);
    await as(A.owner, `select public.accept_offer($1)`, [(await pendingOffer(A.id)).id]);
    await as(finance, `select public.record_payment($1, 36000, 'pix', 'E2E-PAG-1')`, [o.order_id]);
    const r = (await one(attendant, `select public.cancel_order($1, 'Cliente desistiu') r`, [o.order_id])).r;
    expect(r.refund_required_cents).toBe(36000);
    const led = await sys(`select kind, amount_cents::int a from public.financial_transactions where order_id = $1 order by id`, [o.order_id]);
    expect(led.map((x) => `${x.kind}:${x.a}`)).toEqual(["venda:36000", "recebimento_cliente:36000", "estorno:-36000"]);
    const inc = await sys(`select kind, status from public.incidents where order_id = $1`, [o.order_id]);
    expect(inc).toEqual([{ kind: "estorno", status: "aberta" }]);
    // saldo a receber do cliente zerado
    const bal = await sys(`select coalesce(sum(amount_cents),0)::int s from public.financial_transactions where order_id = $1 and account = 'customer_receivable'`, [o.order_id]);
    expect(bal[0].s).toBe(0);
  });

  it("pedido sem pagamento: estorna a venda sem abrir ocorrência", async () => {
    const { battery } = await catalogFixture();
    await makeStore({ name: "Sem pagamento", payout: 28000, stock: 3, battery });
    const o = await createOrder(battery);
    const r = (await one(attendant, `select public.cancel_order($1, 'Duplicado') r`, [o.order_id])).r;
    expect(r.refund_required_cents).toBe(0);
    expect((await sys(`select count(*)::int n from public.incidents where order_id = $1`, [o.order_id]))[0].n).toBe(0);
    await expectError(as(attendant, `select public.cancel_order($1, 'de novo')`, [o.order_id]), /já está cancelado/);
  });
});

describe("Motor — cenários adicionais", () => {
  it("redistribuição para loja mais cara recheca a margem: abaixo do mínimo vai para intervenção manual", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Barata", payout: 28000, stock: 2, battery });
    await makeStore({ name: "Cara demais", payout: 34000, stock: 2, battery }); // 360-340 = 20 < 30
    const o = await createOrder(battery);
    await as(A.owner, `select public.reject_offer($1, 'Sem entregador')`, [(await pendingOffer(A.id)).id]);
    const ord = await one(null, `select status from public.orders where id = $1`, [o.order_id]);
    expect(ord.status).toBe("intervencao_manual");
    const ev = await as(admin, `select reasons from public.order_distribution_evaluations where order_id = $1 and attempt_no = 2`, [o.order_id]);
    expect(ev.some((e) => e.reasons.includes("margem_insuficiente"))).toBe(true);
    // preço confirmado com o consumidor permanece intacto
    expect((await one(null, `select sale_price_cents from public.order_financials where order_id = $1`, [o.order_id])).sale_price_cents).toBe(36000);
  });

  it("Loja A recupera a prioridade após o intervalo (A, B, C, D, E)", async () => {
    const { battery } = await catalogFixture();
    const prices = [28000, 29000, 30500, 32000, 33000];
    const S = [];
    for (const [i, p] of prices.entries()) S.push(await makeStore({ name: `Loja ${"ABCDE"[i]}`, payout: p, stock: 5, battery }));
    const o1 = await createOrder(battery, { sale_price_cents: 40000 });
    expect((await pendingOffer(S[0].id)).order_id).toBe(o1.order_id);
    await as(S[0].owner, `select public.accept_offer($1)`, [(await pendingOffer(S[0].id)).id]);
    advance(1);
    const o2 = await createOrder(battery, { sale_price_cents: 40000 });
    expect((await pendingOffer(S[1].id)).order_id).toBe(o2.order_id);
    await as(S[1].owner, `select public.accept_offer($1)`, [(await pendingOffer(S[1].id)).id]);
    advance(20); // A sai do intervalo (aceitou há 21 min), B ainda em intervalo
    const o3 = await createOrder(battery, { sale_price_cents: 40000 });
    expect((await pendingOffer(S[0].id)).order_id).toBe(o3.order_id);
  });

  it("alteração de preço do fornecedor só vale para oportunidades futuras", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Reajuste", payout: 28000, stock: 5, battery });
    const o1 = await createOrder(battery);
    const off1 = await pendingOffer(A.id);
    await as(A.owner, `update public.store_products set payout_cents = 30000 where id = $1`, [A.productId]);
    await as(A.owner, `select public.accept_offer($1)`, [off1.id]);
    expect((await one(null, `select payout_cents from public.orders where id = $1`, [o1.order_id])).payout_cents).toBe(28000);
    advance(21);
    const o2 = await createOrder(battery);
    expect((await pendingOffer(A.id)).payout_cents).toBe(30000);
    expect(o2.order_id).toBeTruthy();
  });

  it("concorrência pesada: 100 lojas e 150 pedidos simultâneos sem duplicidade nem estoque negativo", async () => {
    const { battery } = await catalogFixture();
    const stores = [];
    for (let i = 0; i < 100; i++) stores.push(await makeStore({ name: `Carga ${i}`, payout: 27000 + (i % 17) * 100, stock: 1 + (i % 3), battery }));
    const t0 = Date.now();
    const res = await Promise.allSettled(Array.from({ length: 150 }, () => createOrder(battery)));
    const ms = Date.now() - t0;
    expect(res.filter((r) => r.status === "rejected")).toHaveLength(0);
    const ids = stores.map((s) => s.id);
    const dup = await sys(`select store_id, count(*)::int n from public.order_offers where status = 'pending' and store_id = any($1) group by store_id having count(*) > 1`, [ids]);
    expect(dup).toHaveLength(0);
    const perOrder = await sys(`select order_id from public.order_offers where status = 'pending' group by order_id having count(*) > 1`);
    expect(perOrder).toHaveLength(0);
    const neg = await sys(`select count(*)::int n from public.store_products where reserved_qty > stock_qty or stock_qty < 0`);
    expect(neg[0].n).toBe(0);
    // aceites concorrentes de todas as ofertas abertas
    const offers = await sys(`select o.id, s.owner_id from public.order_offers o join public.stores s on s.id = o.store_id where o.status = 'pending' and o.store_id = any($1)`, [ids]);
    const acc = await Promise.allSettled(offers.flatMap((f) => [as(f.owner_id, `select public.accept_offer($1)`, [f.id]), as(f.owner_id, `select public.accept_offer($1)`, [f.id])]));
    expect(acc.filter((r) => r.status === "rejected")).toHaveLength(0);
    const twice = await sys(`select order_id from public.order_offers where status = 'accepted' group by order_id having count(*) > 1`);
    expect(twice).toHaveLength(0);
    console.log(`Carga: 150 pedidos simultâneos em ${ms} ms; ${offers.length} ofertas aceitas em paralelo (com duplicatas)`);
  }, 120000);
});

describe("Saúde do sistema e autorização avançada", () => {
  it("system_health: somente equipe; detecta pedido parado", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Saúde", payout: 28000, stock: 2, battery, online: false });
    const o = await createOrder(battery);
    await sys(`update public.orders set status = 'aguardando_distribuicao' where id = $1`, [o.order_id]);
    // updated_at é gravado com o horário real pelo gatilho; avançamos o relógio simulado (usado pela função) em 10 min
    setClock(new Date(Date.now() + 10 * 60_000));
    const h = (await one(admin, `select public.system_health() r`)).r;
    expect(h.stuck_distribution).toBeGreaterThanOrEqual(1);
    await expectError(as(A.owner, `select public.system_health()`), /Sem permissão/);
  });

  it("funcionário não se promove, entregador não vê admin, lojista não manipula o motor", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Privilégios", payout: 28000, stock: 2, battery });
    const atend = await createUser("Atendente loja");
    await sys(`insert into public.store_members (store_id, user_id, role) values ($1, $2, 'LOJISTA_ATENDENTE')`, [A.id, atend]);
    // promover a si mesmo
    await as(atend, `update public.store_members set role = 'LOJISTA_OWNER' where user_id = $1`, [atend]);
    expect((await one(null, `select role from public.store_members where user_id = $1`, [atend])).role).toBe("LOJISTA_ATENDENTE");
    await expectError(as(atend, `insert into public.platform_staff (user_id, role) values ($1, 'SUPER_ADMIN')`, [atend]), /row-level security|permission denied/);
    await expectError(as(atend, `select app.grant_platform_role('x', 'SUPER_ADMIN')`), /permission denied/);
    // entregador
    const drv = await createUser("Entregador");
    await sys(`insert into public.store_members (store_id, user_id, role) values ($1, $2, 'ENTREGADOR')`, [A.id, drv]);
    expect(await as(drv, `select * from public.order_financials`)).toHaveLength(0);
    expect(await as(drv, `select * from public.store_products where store_id = $1`, [A.id])).toHaveLength(0);
    await expectError(as(drv, `select public.admin_overview(now() - interval '1 day', now())`), /Sem permissão/);
    // lojista tentando forçar distribuição, alterar intervalo ou criar oferta
    await sys(`update public.stores set cooldown_until = now() + interval '20 minutes' where id = $1`, [A.id]);
    await expectError(as(A.owner, `update public.stores set cooldown_until = null where id = $1`, [A.id]), /protegido/);
    await expectError(as(A.owner, `update public.stores set admin_block_distribution = true where id = $1`, [A.id]), /protegido/);
    await expectError(as(A.owner, `insert into public.order_offers (order_id, store_id, store_product_id, attempt_no, payout_cents, offered_at, expires_at) values (gen_random_uuid(), $1, $2, 1, 1, now(), now())`, [A.id, A.productId]), /permission denied/);
    await as(A.owner, `update public.platform_settings set cooldown_minutes = 0`); // RLS ignora silenciosamente
    expect((await one(null, `select cooldown_minutes from public.platform_settings`)).cooldown_minutes).toBe(20);
    // anônimo
    await expectError(anon(`select * from public.orders`), /permission denied/);
    await expectError(anon(`select public.system_health()`), /permission denied/);
  });
});
