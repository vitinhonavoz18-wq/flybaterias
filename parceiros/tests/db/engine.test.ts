/**
 * Testes de integração do banco: motor de distribuição, estoque, financeiro e segurança.
 * Executar: npm run test:db  (recria o banco local "flyb_test" e roda tudo)
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { advance, anon, as, catalogFixture, createUser, db, emailOf, expectError, makeStaff, makeStore, one, orderPayload, resetEngineState, setClock, sys } from "./helpers";

let attendant: string, admin: string, finance: string, superAdmin: string;

beforeAll(async () => {
  attendant = await makeStaff("ATENDENTE_FLY");
  admin = await makeStaff("ADMIN_OPERACIONAL");
  finance = await makeStaff("FINANCEIRO_FLY");
  superAdmin = await makeStaff("SUPER_ADMIN");
});
afterAll(async () => { await db.end(); });
beforeEach(async () => {
  setClock("2026-12-01T17:00:00Z");
  await resetEngineState();
});

const createOrder = (battery: string, extra: Record<string, unknown> = {}) =>
  one(attendant, `select public.create_order($1::jsonb) r`, [orderPayload(battery, extra)]).then((x) => x.r);
const pendingOffer = (storeId: string) => one(null, `select * from public.order_offers where store_id = $1 and status = 'pending'`, [storeId]);
const orderRow = (id: string) => one(null, `select * from public.orders where id = $1`, [id]);

describe("Cadastro e aprovação de lojas", () => {
  it("1/2. lojista cadastra, envia para análise e só fica online após aprovação", async () => {
    const owner = await createUser("Novo Lojista");
    const storeId = (await one(owner, `select public.create_store($1::jsonb) id`, [JSON.stringify({ trade_name: "Baterias Nova", legal_name: "Nova LTDA",
      cnpj: String(Date.now()).padStart(14, "7").slice(-14), phone: "71900000000", cep: "40010-000", street: "Av. Sete", number: "10", neighborhood: "Centro", city: "Salvador", state: "BA" })])).id;
    const s0 = await one(owner, `select status from public.stores where id = $1`, [storeId]);
    expect(s0.status).toBe("onboarding");

    // envio incompleto: aponta pendências
    const r1 = (await one(owner, `select public.submit_store($1, true, true) r`, [storeId])).r;
    expect(r1.ok).toBe(false);
    expect(r1.missing).toContain("área de atendimento");

    await as(owner, `insert into public.store_service_areas (store_id, kind, city) values ($1, 'city', 'Salvador')`, [storeId]);
    await as(owner, `update public.stores set open_24h = true where id = $1`, [storeId]);
    await as(owner, `insert into public.store_bank_accounts (store_id, holder_name, holder_document, bank_name, agency, account, pix_key, pix_key_type)
      values ($1, 'Nova LTDA', '11222333000181', 'Banco X', '0001', '12345-6', '11222333000181', 'cnpj')`, [storeId]);
    const r2 = (await one(owner, `select public.submit_store($1, true, true) r`, [storeId])).r;
    expect(r2.ok).toBe(true);
    expect((await one(owner, `select status from public.stores where id = $1`, [storeId])).status).toBe("pending_approval");

    // lojista não pode se autoaprovar nem ficar online
    await expectError(as(owner, `update public.stores set status = 'approved' where id = $1`, [storeId]), /protegido/);
    await expectError(as(owner, `select public.set_store_online($1, true)`, [storeId]), /aprovada/);
    // atendente não aprova (somente admin)
    await expectError(as(attendant, `select public.review_store($1, 'approve')`, [storeId]), /administradores/);
    await as(admin, `select public.review_store($1, 'approve')`, [storeId]);
    await as(owner, `select public.set_store_online($1, true)`, [storeId]);
    const s = await one(owner, `select status, is_online from public.stores where id = $1`, [storeId]);
    expect(s).toEqual({ status: "approved", is_online: true });
    // notificação de aprovação
    const n = await as(owner, `select kind from public.notifications where user_id = $1`, [owner]);
    expect(n.map((x) => x.kind)).toContain("loja_approved");

    // suspensão tira a loja do ar
    await as(admin, `select public.review_store($1, 'suspend', 'Documentação vencida')`, [storeId]);
    expect((await one(null, `select is_online from public.stores where id = $1`, [storeId])).is_online).toBe(false);
  });
});

describe("Catálogo", () => {
  it("4. somente admin cadastra no catálogo universal", async () => {
    const owner = await createUser("Lojista Curioso");
    await expectError(as(owner, `insert into public.brands (name, slug) values ('Hack', 'hack')`), /row-level security/);
    const r = await as(admin, `insert into public.brands (name, slug) values ($1, $1) returning id`, [`Marca Admin ${Date.now()}`]);
    expect(r).toHaveLength(1);
  });

  it("5/6. lojista adiciona bateria, altera preço/estoque e o histórico é gravado", async () => {
    const { battery } = await catalogFixture();
    const s = await makeStore({ name: "Loja Catálogo", payout: 28000, stock: 12, battery });
    await as(s.owner, `update public.store_products set payout_cents = 29000, stock_qty = 10 where id = $1`, [s.productId]);
    const hist = await as(s.owner, `select old_payout_cents, new_payout_cents from public.product_price_history where store_product_id = $1 order by id`, [s.productId]);
    expect(hist).toEqual([{ old_payout_cents: null, new_payout_cents: 28000 }, { old_payout_cents: 28000, new_payout_cents: 29000 }]);
    const mov = await as(s.owner, `select kind, qty_delta from public.inventory_movements where store_product_id = $1 order by id`, [s.productId]);
    expect(mov.map((m) => m.kind)).toEqual(["entrada", "ajuste"]);
    // estoque negativo é impossível
    await expectError(as(s.owner, `update public.store_products set stock_qty = -1 where id = $1`, [s.productId]), /check constraint/);
    // lojista não manipula reservas
    await expectError(as(s.owner, `update public.store_products set reserved_qty = 3 where id = $1`, [s.productId]), /protegido/);
  });

  it("importação em massa por SKU com relatório de erros", async () => {
    const { battery, sku } = await catalogFixture();
    const s = await makeStore({ name: "Loja Import", payout: 20000, stock: 1, battery });
    const r = (await one(s.owner, `select public.import_store_products($1, $2::jsonb) r`, [s.id, JSON.stringify([
      { sku, payout: "250,50", stock: 7 }, { sku: "NAO-EXISTE", payout: "100", stock: 1 }])])).r;
    expect(r.imported).toBe(1);
    expect(r.errors).toHaveLength(1);
    expect((await one(s.owner, `select payout_cents, stock_qty from public.store_products where id = $1`, [s.productId]))).toEqual({ payout_cents: 25050, stock_qty: 7 });
  });
});

describe("Motor de distribuição", () => {
  it("7/8/9/10/11. menor custo vence, aceite inicia intervalo de 20 min e o próximo pedido vai para a segunda loja", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Loja A", payout: 28000, stock: 5, battery });
    const B = await makeStore({ name: "Loja B", payout: 29000, stock: 5, battery });
    const C = await makeStore({ name: "Loja C", payout: 30500, stock: 5, battery });
    const D = await makeStore({ name: "Loja D", payout: 32000, stock: 5, battery });

    // 14h00 — pedido 1 vai para A (menor preço)
    const o1 = await createOrder(battery);
    expect(o1.distribution.result).toBe("offered");
    const offA = await pendingOffer(A.id);
    expect(offA.order_id).toBe(o1.order_id);
    // estoque reservado durante a oferta
    expect((await one(null, `select reserved_qty from public.store_products where id = $1`, [A.productId])).reserved_qty).toBe(1);
    // concorrentes não recebem o mesmo pedido ao mesmo tempo
    expect(await pendingOffer(B.id)).toBeUndefined();

    const acc = (await one(A.owner, `select public.accept_offer($1) r`, [offA.id])).r;
    expect(acc.result).toBe("accepted");
    const st = await one(null, `select stock_qty, reserved_qty from public.store_products where id = $1`, [A.productId]);
    expect(st).toEqual({ stock_qty: 4, reserved_qty: 0 });
    const a = await one(null, `select cooldown_until from public.stores where id = $1`, [A.id]);
    expect(new Date(a.cooldown_until).toISOString()).toBe("2026-12-01T17:20:00.000Z");
    const ord = await orderRow(o1.order_id);
    expect(ord.status).toBe("aceito");
    expect(ord.store_id).toBe(A.id);
    expect(ord.payout_cents).toBe(28000);

    // 14h05 — pedido 2 vai para B (A em intervalo)
    advance(5);
    const o2 = await createOrder(battery);
    const offB = await pendingOffer(B.id);
    expect(offB.order_id).toBe(o2.order_id);
    await as(B.owner, `select public.accept_offer($1)`, [offB.id]);
    // 14h10 — C ; 14h15 — D
    advance(5);
    const o3 = await createOrder(battery);
    const offC = await pendingOffer(C.id);
    expect(offC.order_id).toBe(o3.order_id);
    await as(C.owner, `select public.accept_offer($1)`, [offC.id]);
    advance(5);
    const o4 = await createOrder(battery);
    const offD = await pendingOffer(D.id);
    expect(offD.order_id).toBe(o4.order_id);
    await as(D.owner, `select public.accept_offer($1)`, [offD.id]);

    // 14h21 — A volta a ter prioridade
    advance(6);
    const o5 = await createOrder(battery);
    expect((await pendingOffer(A.id)).order_id).toBe(o5.order_id);

    // o monitor registra os motivos (somente admin)
    const ev = await as(admin, `select store_id, eligible, reasons, selected from public.order_distribution_evaluations where order_id = $1 order by rank`, [o2.order_id]);
    const evA = ev.find((e) => e.store_id === A.id)!;
    expect(evA.reasons).toContain("em_intervalo");
    expect(ev.find((e) => e.selected)!.store_id).toBe(B.id);
    // lojista não enxerga o monitor
    expect(await as(B.owner, `select * from public.order_distribution_evaluations where order_id = $1`, [o2.order_id])).toHaveLength(0);
  });

  it("12/13. oferta expira após 60s e o pedido é redistribuído automaticamente", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Loja Lenta", payout: 28000, stock: 2, battery });
    const B = await makeStore({ name: "Loja Rápida", payout: 29000, stock: 2, battery });
    const o = await createOrder(battery);
    const offA = await pendingOffer(A.id);
    advance(0, 59);
    expect((await sys(`select app.tick() r`))[0].r.expired).toBe(0);
    advance(0, 2);
    const t = (await sys(`select app.tick() r`))[0].r;
    expect(t.expired).toBe(1);
    expect((await one(null, `select status from public.order_offers where id = $1`, [offA.id])).status).toBe("expired");
    expect((await one(null, `select reserved_qty from public.store_products where id = $1`, [A.productId])).reserved_qty).toBe(0);
    const offB = await pendingOffer(B.id);
    expect(offB.order_id).toBe(o.order_id);
    // aceitar oferta expirada é recusado
    await expectError(as(A.owner, `select public.accept_offer($1)`, [offA.id]), /não está mais disponível/);
  });

  it("recusa registra motivo e envia para o próximo; sem lojas → intervenção manual", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Loja Recusa", payout: 28000, stock: 2, battery });
    const o = await createOrder(battery);
    const off = await pendingOffer(A.id);
    const r = (await one(A.owner, `select public.reject_offer($1, 'Sem entregador') r`, [off.id])).r;
    expect(r.result).toBe("manual_queue");
    expect((await orderRow(o.order_id)).status).toBe("intervencao_manual");
    expect((await one(null, `select response_reason from public.order_offers where id = $1`, [off.id])).response_reason).toBe("Sem entregador");
    const notif = await as(admin, `select kind from public.notifications where user_id = $1 and kind = 'intervencao_manual'`, [admin]);
    expect(notif.length).toBeGreaterThan(0);
  });

  it("14/15/16/17. sem estoque, fora da área, offline e margem insuficiente são desclassificados", async () => {
    const { battery } = await catalogFixture();
    const semEstoque = await makeStore({ name: "Sem Estoque", payout: 20000, stock: 0, battery });
    const foraArea = await makeStore({ name: "Fora da Área", payout: 21000, stock: 3, battery, area: { kind: "neighborhood", city: "Salvador", neighborhood: "Itapuã" } });
    const offline = await makeStore({ name: "Offline", payout: 22000, stock: 3, battery, online: false });
    const caro = await makeStore({ name: "Margem Baixa", payout: 34000, stock: 3, battery }); // 360 - 340 = 20 < 30
    const ok = await makeStore({ name: "Elegível", payout: 30000, stock: 3, battery });
    const o = await createOrder(battery);
    expect((await pendingOffer(ok.id)).order_id).toBe(o.order_id);
    const ev = await as(admin, `select store_id, reasons from public.order_distribution_evaluations where order_id = $1`, [o.order_id]);
    const reasons = (id: string) => ev.find((e) => e.store_id === id)!.reasons as string[];
    expect(reasons(semEstoque.id)).toContain("sem_estoque");
    expect(reasons(foraArea.id)).toContain("fora_da_area");
    expect(reasons(offline.id)).toContain("offline");
    expect(reasons(caro.id)).toContain("margem_insuficiente");
    expect(reasons(ok.id)).toEqual([]);
  });

  it("área por raio e por faixa de CEP + taxa de deslocamento entra no custo", async () => {
    const { battery } = await catalogFixture();
    // loja barata, mas com taxa alta de deslocamento → perde para a outra
    const longe = await makeStore({ name: "Raio", payout: 27000, stock: 2, battery, area: { kind: "radius", radius_km: 10 }, travelFee: 2500, lat: -12.97, lng: -38.5 });
    const cep = await makeStore({ name: "CEP", payout: 28000, stock: 2, battery, area: { kind: "cep_range", cep_start: "41800000", cep_end: "41899999" } });
    const o = await createOrder(battery);
    expect((await pendingOffer(cep.id)).order_id).toBe(o.order_id);
    const ev = await as(admin, `select store_id, total_cost_cents from public.order_distribution_evaluations where order_id = $1`, [o.order_id]);
    expect(ev.find((e) => e.store_id === longe.id)!.total_cost_cents).toBe(29500);
  });

  it("horário de funcionamento é respeitado no fuso de Salvador", async () => {
    const { battery } = await catalogFixture();
    const s = await makeStore({ name: "Comercial", payout: 28000, stock: 2, battery, open24h: false });
    // terça (2): 08h–18h
    await sys(`insert into public.store_operating_hours (store_id, weekday, opens_at, closes_at) values ($1, 2, '08:00', '18:00')`, [s.id]);
    setClock("2026-12-01T22:30:00Z"); // 19h30 em Salvador
    const o = await createOrder(battery);
    expect((await orderRow(o.order_id)).status).toBe("intervencao_manual");
    setClock("2026-12-01T13:00:00Z"); // 10h em Salvador
    const o2 = await createOrder(battery);
    expect((await pendingOffer(s.id)).order_id).toBe(o2.order_id);
  });

  it("18. todos em intervalo: exceção configurável atende o cliente sem esperar", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Única", payout: 28000, stock: 5, battery });
    const o1 = await createOrder(battery);
    await as(A.owner, `select public.accept_offer($1)`, [(await pendingOffer(A.id)).id]);
    advance(2);
    const o2 = await createOrder(battery);
    const off = await pendingOffer(A.id);
    expect(off.order_id).toBe(o2.order_id);
    expect(off.cooldown_bypass).toBe(true);
    expect(o1.order_id).not.toBe(o2.order_id);
    // com a exceção desligada → intervenção manual
    await as(A.owner, `select public.reject_offer($1, 'teste')`, [off.id]);
    await sys(`update public.platform_settings set allow_cooldown_bypass = false`);
    const o3 = await createOrder(battery);
    expect((await orderRow(o3.order_id)).status).toBe("intervencao_manual");
  });

  it("exceção do intervalo NÃO ignora estoque", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Estoque 1", payout: 28000, stock: 1, battery });
    await createOrder(battery);
    await as(A.owner, `select public.accept_offer($1)`, [(await pendingOffer(A.id)).id]);
    const o2 = await createOrder(battery);
    expect((await orderRow(o2.order_id)).status).toBe("intervencao_manual");
  });

  it("19. pedidos simultâneos nunca recebem a mesma loja nem estouram o estoque", async () => {
    const { battery } = await catalogFixture();
    const stores = await Promise.all([1, 2, 3].map((i) => makeStore({ name: `Paralela ${i}`, payout: 28000 + i * 100, stock: 1, battery })));
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => createOrder(battery)));
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const pend = await sys(`select store_id, count(*)::int n from public.order_offers where status = 'pending' and store_id = any($1) group by store_id`, [stores.map((s) => s.id)]);
    expect(pend.every((p) => p.n === 1)).toBe(true);
    const sp = await sys(`select stock_qty, reserved_qty from public.store_products where id = any($1)`, [stores.map((s) => s.productId)]);
    expect(sp.every((x) => x.reserved_qty <= x.stock_qty)).toBe(true);
  });

  it("20. dupla tentativa de aceite: um único aceite, segunda chamada é idempotente", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Dupla", payout: 28000, stock: 3, battery });
    const gerente = await createUser("Gerente Dupla");
    await sys(`insert into public.store_members (store_id, user_id, role) values ($1, $2, 'LOJISTA_GERENTE')`, [A.id, gerente]);
    const o = await createOrder(battery);
    const off = await pendingOffer(A.id);
    const [r1, r2] = await Promise.all([
      one(A.owner, `select public.accept_offer($1) r`, [off.id]),
      one(gerente, `select public.accept_offer($1) r`, [off.id]),
    ]);
    expect([r1.r.result, r2.r.result].sort()).toEqual(["accepted", "already_accepted"]);
    expect((await one(null, `select stock_qty from public.store_products where id = $1`, [A.productId])).stock_qty).toBe(2);
    expect((await sys(`select count(*)::int n from public.order_offers where order_id = $1 and status = 'accepted'`, [o.order_id]))[0].n).toBe(1);
  });

  it("21. cancelamento devolve estoque; durante oferta libera a reserva", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Cancela", payout: 28000, stock: 3, battery });
    const o1 = await createOrder(battery);
    await as(attendant, `select public.cancel_order($1, 'Cliente desistiu')`, [o1.order_id]);
    expect((await one(null, `select stock_qty, reserved_qty from public.store_products where id = $1`, [A.productId]))).toEqual({ stock_qty: 3, reserved_qty: 0 });
    advance(1);
    const o2 = await createOrder(battery);
    await as(A.owner, `select public.accept_offer($1)`, [(await pendingOffer(A.id)).id]);
    expect((await one(null, `select stock_qty from public.store_products where id = $1`, [A.productId])).stock_qty).toBe(2);
    await expectError(as(A.owner, `select public.cancel_order($1, 'x')`, [o2.order_id]), /equipe FlyBaterias/);
    await as(attendant, `select public.cancel_order($1, 'Veículo incompatível')`, [o2.order_id]);
    expect((await one(null, `select stock_qty from public.store_products where id = $1`, [A.productId])).stock_qty).toBe(3);
  });

  it("26. recuperação: pedido parado sem oferta é retomado pelo processador", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Recupera", payout: 28000, stock: 3, battery, online: false });
    const o = await createOrder(battery); // ninguém online → intervenção manual
    // simula falha: pedido voltou para a fila sem oferta
    await sys(`update public.orders set status = 'aguardando_distribuicao' where id = $1`, [o.order_id]);
    await sys(`update public.stores set is_online = true where id = $1`, [A.id]);
    const t = (await sys(`select app.tick() r`))[0].r;
    expect(t.resumed).toBeGreaterThanOrEqual(1);
    expect((await pendingOffer(A.id)).order_id).toBe(o.order_id);
  });

  it("intervalo finalizado gera notificação para a loja", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Aviso", payout: 28000, stock: 3, battery });
    await createOrder(battery);
    await as(A.owner, `select public.accept_offer($1)`, [(await pendingOffer(A.id)).id]);
    const p1 = (await one(A.owner, `select public.store_status_panel($1) r`, [A.id])).r;
    expect(p1.cooldown_until).toBeTruthy();
    advance(20, 1);
    await sys(`select app.tick()`);
    const p2 = (await one(A.owner, `select public.store_status_panel($1) r`, [A.id])).r;
    expect(p2.cooldown_until).toBeNull();
    const n = await as(A.owner, `select kind from public.notifications where user_id = $1 and kind = 'intervalo_finalizado'`, [A.owner]);
    expect(n).toHaveLength(1);
  });
});

describe("Execução, financeiro e repasses", () => {
  it("22/23/24. fluxo completo: etapas, conclusão, repasse sem duplicidade", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Fluxo", payout: 28000, stock: 3, battery, travelFee: 1000 });
    const o = await createOrder(battery);
    await as(A.owner, `select public.accept_offer($1)`, [(await pendingOffer(A.id)).id]);
    // transição inválida é bloqueada pelo servidor
    await expectError(as(A.owner, `select public.advance_order($1, 'finalizado')`, [o.order_id]), /não permitida/);
    // entregador
    const driverUser = await createUser("Entregador Zé");
    const driver = (await one(A.owner, `insert into public.delivery_drivers (store_id, name, user_id) values ($1, 'Zé', $2) returning id`, [A.id, driverUser])).id;
    await as(A.owner, `select public.assign_driver($1, $2)`, [o.order_id, driver]);
    for (const step of ["em_preparacao", "em_deslocamento", "no_local", "em_instalacao"]) {
      await as(step === "em_preparacao" ? A.owner : driverUser, `select public.advance_order($1, $2::public.order_status)`, [o.order_id, step]);
    }
    // entregador vê o pedido, mas não vê valores
    const dd = (await one(driverUser, `select public.driver_deliveries() r`)).r;
    expect(dd).toHaveLength(1);
    expect(JSON.stringify(dd)).not.toMatch(/payout|sale_price/);
    const code = (await orderRow(o.order_id)).delivery_code;
    await expectError(as(driverUser, `select public.advance_order($1, 'finalizado', null, '0000x')`, [o.order_id]), /incorreto/);
    await as(driverUser, `select public.advance_order($1, 'finalizado', null, $2, 'SN123', true)`, [o.order_id, code]);
    const done = await orderRow(o.order_id);
    expect(done.status).toBe("finalizado");
    expect(done.payout_status).toBe("aguardando_validacao");
    // lançamento de repasse devido (uma única vez)
    const due = await sys(`select amount_cents from public.financial_transactions where order_id = $1 and kind = 'repasse_devido'`, [o.order_id]);
    expect(due.map((d) => Number(d.amount_cents))).toEqual([29000]);

    await expectError(as(A.owner, `select public.validate_payout($1)`, [o.order_id]), /financeiro/);
    await as(finance, `select public.validate_payout($1)`, [o.order_id]);
    const payout = (await one(finance, `select public.create_payout($1, $2::uuid[]) id`, [A.id, [o.order_id]])).id;
    // repasse duplicado é impossível
    await expectError(as(finance, `select public.create_payout($1, $2::uuid[])`, [A.id, [o.order_id]]), /repasse pendente/);
    await expectError(as(finance, `select public.mark_payout_paid($1, '')`, [payout]), /comprovante/);
    await as(finance, `select public.mark_payout_paid($1, 'PIX E2E123')`, [payout]);
    await as(finance, `select public.mark_payout_paid($1, 'PIX E2E123')`, [payout]); // idempotente
    expect((await orderRow(o.order_id)).payout_status).toBe("repasse_realizado");
    const paid = await sys(`select count(*)::int n from public.financial_transactions where payout_id = $1`, [payout]);
    expect(paid[0].n).toBe(1);
    // ledger imutável
    await expectError(sys(`delete from public.financial_transactions where payout_id = $1`, [payout]), /imutável/);
    // lojista vê o próprio extrato
    const ext = await as(A.owner, `select kind from public.financial_transactions where store_id = $1`, [A.id]);
    expect(ext.map((e) => e.kind).sort()).toEqual(["repasse_devido", "repasse_pago"]);
    // dashboard do lojista com dados reais
    const dash = (await one(A.owner, `select public.store_dashboard($1) r`, [A.id])).r;
    expect(Number(dash.received_cents)).toBe(29000);
  });

  it("snapshot financeiro é imutável após o aceite e o preço confirmado não muda", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Snapshot", payout: 28000, stock: 3, battery });
    const o = await createOrder(battery);
    await as(A.owner, `select public.accept_offer($1)`, [(await pendingOffer(A.id)).id]);
    await as(A.owner, `update public.store_products set payout_cents = 50000 where id = $1`, [A.productId]);
    expect((await orderRow(o.order_id)).payout_cents).toBe(28000);
    await expectError(sys(`update public.order_financials set sale_price_cents = 1 where order_id = $1`, [o.order_id]), /não podem ser alterados|não pode ser alterado/);
  });

  it("evento de pagamento repetido não duplica a transação", async () => {
    const { battery } = await catalogFixture();
    await makeStore({ name: "Pagamento", payout: 28000, stock: 3, battery });
    const o = await createOrder(battery);
    const key = (await one(superAdmin, `select public.create_api_client('Gateway teste', array['payments:write']) r`)).r.api_key;
    const payload = JSON.stringify({ order_id: o.order_id, amount_cents: 36000, external_id: `pay_${Date.now()}`, provider: "gw" });
    const other = await createOrder(battery);
    const reuse = JSON.stringify({ order_id: other.order_id, amount_cents: 36000, external_id: JSON.parse(payload).external_id, provider: "gw" });
    const p1 = await anon(`select public.api_v1($1, 'payments.webhook', $2::jsonb) r`, [key, payload]);
    const p2 = await anon(`select public.api_v1($1, 'payments.webhook', $2::jsonb) r`, [key, payload]);
    expect(p1[0].r.payment_id).toBe(p2[0].r.payment_id);
    expect((await sys(`select count(*)::int n from public.payments where order_id = $1`, [o.order_id]))[0].n).toBe(1);
    await expectError(anon(`select public.api_v1($1, 'payments.webhook', $2::jsonb)`, [key, reuse]), /outro pedido/);
  });
});

describe("Segurança e isolamento multi-tenant", () => {
  it("25. loja não enxerga pedidos, preços, estoque, banco ou ofertas de outra loja", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Tenant A", payout: 28000, stock: 3, battery });
    const B = await makeStore({ name: "Tenant B", payout: 29000, stock: 3, battery });
    await sys(`insert into public.store_bank_accounts (store_id, holder_name, holder_document, bank_name, agency, account) values ($1, 'A', '12345678901', 'X', '1', '2')`, [A.id]);
    const o = await createOrder(battery);
    // antes do aceite: A vê a oferta mas NÃO o pedido (dados do cliente protegidos)
    expect(await as(A.owner, `select * from public.orders where id = $1`, [o.order_id])).toHaveLength(0);
    const offers = (await one(A.owner, `select public.my_offers($1) r`, [A.id])).r;
    expect(offers).toHaveLength(1);
    // Regra atual (pedido do proprietário): a oferta mostra venda/comissão/líquido, mas nunca dados pessoais do cliente antes do aceite
    expect(JSON.stringify(offers)).not.toMatch(/Cliente Teste|71988887777|customer_name|customer_phone|street/);
    await as(A.owner, `select public.accept_offer($1)`, [offers[0].offer_id]);
    expect((await as(A.owner, `select customer_name from public.orders where id = $1`, [o.order_id]))[0].customer_name).toBe("Cliente Teste");

    // B não vê nada de A
    expect(await as(B.owner, `select * from public.orders where id = $1`, [o.order_id])).toHaveLength(0);
    expect(await as(B.owner, `select * from public.store_products where store_id = $1`, [A.id])).toHaveLength(0);
    expect(await as(B.owner, `select * from public.store_bank_accounts where store_id = $1`, [A.id])).toHaveLength(0);
    expect(await as(B.owner, `select * from public.order_offers where store_id = $1`, [A.id])).toHaveLength(0);
    expect(await as(B.owner, `select * from public.order_financials`)).toHaveLength(0);
    await expectError(as(B.owner, `select public.my_offers($1)`, [A.id]), /Sem permissão/);
    await expectError(as(B.owner, `select public.store_dashboard($1)`, [A.id]), /Sem permissão/);
    // B não altera dados de A (atualização silenciosamente ignorada pelo RLS)
    await as(B.owner, `update public.store_products set payout_cents = 1000 where id = $1`, [A.productId]);
    expect((await one(null, `select payout_cents from public.store_products where id = $1`, [A.productId])).payout_cents).toBe(28000);
    // lojista não vê margem nem preço final
    expect(await as(A.owner, `select * from public.order_financials where order_id = $1`, [o.order_id])).toHaveLength(0);
    // funções internas não são acessíveis
    await expectError(as(A.owner, `select app.distribute_order($1)`, [o.order_id]), /permission denied/);
    await expectError(as(A.owner, `insert into public.platform_staff (user_id, role) values ($1, 'SUPER_ADMIN')`, [A.owner]), /row-level security|permission denied/);
    // gerente não vê dados bancários (só proprietário)
    const gerente = await createUser("Gerente sem banco");
    await sys(`insert into public.store_members (store_id, user_id, role) values ($1, $2, 'LOJISTA_GERENTE')`, [A.id, gerente]);
    expect(await as(gerente, `select * from public.store_bank_accounts where store_id = $1`, [A.id])).toHaveLength(0);
  });

  it("anônimo não lê tabelas e a API pública não revela lojas, repasses ou estoque", async () => {
    const { battery } = await catalogFixture();
    await makeStore({ name: "Secreta", payout: 28000, stock: 9, battery });
    await expectError(anon(`select * from public.stores`), /permission denied/);
    await expectError(anon(`select public.my_access()`), /permission denied/);
    const key = (await one(superAdmin, `select public.create_api_client('Site', array['availability:check','leads:write']) r`)).r.api_key;
    const r = (await anon(`select public.api_v1($1, 'availability.check', $2::jsonb) r`, [key, JSON.stringify({ battery_id: battery, city: "Salvador", neighborhood: "Pituba" })]))[0].r;
    expect(r.available).toBe(true);
    expect(r.price_cents).toBe(36000); // 280 + margem padrão 80
    expect(JSON.stringify(r)).not.toMatch(/Secreta|28000|stock|store/i);
    await expectError(anon(`select public.api_v1('chave-errada', 'availability.check', '{}'::jsonb)`), /unauthorized/);
    await expectError(anon(`select public.api_v1($1, 'orders.create', '{}'::jsonb)`, [key]), /forbidden_scope/);
  });

  it("limite de requisições da API (rate limit)", async () => {
    const key = (await one(superAdmin, `select public.create_api_client('Rate', array['leads:write'], 3) r`)).r.api_key;
    for (let i = 0; i < 3; i++) await anon(`select public.api_v1($1, 'leads.create', $2::jsonb)`, [key, JSON.stringify({ name: `Lead ${i}` })]);
    await expectError(anon(`select public.api_v1($1, 'leads.create', $2::jsonb)`, [key, JSON.stringify({ name: "Lead 4" })]), /rate_limited/);
  });

  it("convite de equipe só pode ser aceito pelo e-mail convidado", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Equipe", payout: 28000, stock: 3, battery });
    const invited = await createUser("Atendente Convidada");
    const intruder = await createUser("Intruso");
    const token = (await one(A.owner, `select public.create_invitation($1, $2, 'LOJISTA_ATENDENTE') t`, [A.id, await emailOf(invited)])).t;
    await expectError(as(intruder, `select public.accept_invitation($1)`, [token]), /outro e-mail/);
    await as(invited, `select public.accept_invitation($1)`, [token]);
    const acc = (await one(invited, `select public.my_access() r`)).r;
    expect(acc.stores[0].role).toBe("LOJISTA_ATENDENTE");
    // atendente não altera preços
    await as(invited, `update public.store_products set payout_cents = 1 where id = $1`, [A.productId]);
    expect((await one(null, `select payout_cents from public.store_products where id = $1`, [A.productId])).payout_cents).toBe(28000);
  });
});

describe("Precificação", () => {
  it("regra mais específica vence e o preço sugerido usa centavos inteiros", async () => {
    const { battery, brand } = await catalogFixture();
    await sys(`insert into public.pricing_rules (name, scope, margin_fixed_cents) values ('Global teste', 'global', 8000)`);
    await sys(`insert into public.pricing_rules (name, scope, brand_id, margin_fixed_cents, margin_percent_bps, min_margin_cents) values ('Marca', 'brand', $1, 5000, 1000, 4000)`, [brand]);
    const r = (await one(attendant, `select public.suggest_price($1, 'Salvador', 28000) r`, [battery])).r;
    expect(r.rule_name).toBe("Marca");
    expect(r.sale_price_cents).toBe(28000 + 5000 + 2800);
    expect(r.min_margin_cents).toBe(4000);
    await sys(`update public.pricing_rules set active = false`);
  });
});
