/**
 * Ranking de competitividade: anonimização, equivalência de produtos, simulação,
 * reclassificação em tempo real, conquistas, popup com venda/comissão e visão do admin.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { as, catalogFixture, createUser, db, expectError, makeStaff, makeStore, one, orderPayload, resetEngineState, setClock, sys } from "./helpers";

let attendant: string, admin: string;
beforeAll(async () => { attendant = await makeStaff("ATENDENTE_FLY"); admin = await makeStaff("ADMIN_OPERACIONAL"); });
afterAll(async () => { await db.end(); });
beforeEach(async () => {
  setClock(new Date());
  await resetEngineState();
  await sys(`update public.store_products set active = false`); // cada cenário com seu próprio mercado
});

const rankOf = async (owner: string, store: string, sp: string) => {
  const r = (await one(owner, `select public.store_competitiveness($1) r`, [store])).r;
  return { full: r, item: r.items.find((i: any) => i.store_product_id === sp) };
};

describe("Ranking anonimizado por produto", () => {
  it("posição correta, faixa só com 5+ parceiros e nenhum dado identificável de concorrentes", async () => {
    const { battery } = await catalogFixture();
    const prices = [27100, 27900, 28300, 29400, 30700, 31900];
    const S = [];
    for (const [i, p] of prices.entries()) S.push(await makeStore({ name: `Concorrente Secreto ${i}`, payout: p, stock: 3, battery }));
    const C = S[2];
    const { full, item } = await rankOf(C.owner, C.id, C.productId!);
    expect(item.ranking).toMatchObject({ eligible: true, rank: 3, total: 6, tier: "competitivo" });
    expect(item.ranking.band).toEqual({ min_cents: 27000, max_cents: 28000 });
    expect(item.podium.map((p: any) => p.label)).toEqual(["Parceiro anônimo", "Parceiro anônimo", "Sua loja", "Parceiro anônimo", "Parceiro anônimo"]);
    const txt = JSON.stringify(full);
    for (const [i, p] of prices.entries()) if (i !== 2) expect(txt).not.toContain(String(p));
    expect(txt).not.toMatch(/Concorrente Secreto [013-5]/);
    for (const s of S) if (s.id !== C.id) expect(txt).not.toContain(s.id);
  });

  it("com poucos parceiros não mostra faixa de preço", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Poucos A", payout: 28000, stock: 3, battery });
    await makeStore({ name: "Poucos B", payout: 30000, stock: 3, battery });
    const { item } = await rankOf(A.owner, A.id, A.productId!);
    expect(item.ranking).toMatchObject({ rank: 1, total: 2, tier: "lider", band: null });
  });

  it("só compara produtos equivalentes: mesma bateria, condições, região e com estoque", async () => {
    const { battery } = await catalogFixture();
    const other = (await catalogFixture()).battery;
    const A = await makeStore({ name: "Base", payout: 30000, stock: 3, battery });
    await makeStore({ name: "Outra bateria", payout: 20000, stock: 3, battery: other });
    const noStock = await makeStore({ name: "Sem estoque", payout: 20000, stock: 0, battery });
    const noInstall = await makeStore({ name: "Sem instalação", payout: 20000, stock: 3, battery });
    await sys(`update public.store_products set includes_installation = false where id = $1`, [noInstall.productId]);
    await makeStore({ name: "Outra cidade", payout: 20000, stock: 3, battery, area: { kind: "city", city: "Feira de Santana" } });
    const { item } = await rankOf(A.owner, A.id, A.productId!);
    expect(item.ranking).toMatchObject({ rank: 1, total: 1, tier: "unico" });
    // a própria loja sem estoque sai do ranking (não recebe ofertas desse produto)
    const own = await rankOf(noStock.owner, noStock.id, noStock.productId!);
    expect(own.item.ranking).toEqual({ eligible: false, reason: "sem_estoque" });
  });

  it("alteração de preço reclassifica na hora; simulação não altera nada e é limitada", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Sobe", payout: 27000, stock: 3, battery });
    const B = await makeStore({ name: "Desce", payout: 29000, stock: 3, battery });
    expect((await rankOf(B.owner, B.id, B.productId!)).item.ranking.rank).toBe(2);
    const sim = (await one(B.owner, `select public.simulate_price($1, 26000) r`, [B.productId])).r;
    expect(sim).toMatchObject({ rank: 1, total: 2 });
    expect((await one(null, `select payout_cents from public.store_products where id = $1`, [B.productId])).payout_cents).toBe(29000);
    await as(B.owner, `update public.store_products set payout_cents = 26000 where id = $1`, [B.productId]);
    expect((await rankOf(B.owner, B.id, B.productId!)).item.ranking.rank).toBe(1);
    expect((await rankOf(A.owner, A.id, A.productId!)).item.ranking.rank).toBe(2);
    // histórico de preço para auditoria
    const hist = await sys(`select old_payout_cents o, new_payout_cents n from public.product_price_history where store_product_id = $1 order by id`, [B.productId]);
    expect(hist.at(-1)).toEqual({ o: 29000, n: 26000 }); // preço anterior e novo registrados
    await expectError(as(A.owner, `select public.simulate_price($1, 1000)`, [B.productId]), /Sem permissão/);
    await sys(`insert into public.price_simulations (store_id, store_product_id) select $1, $2 from generate_series(1, 40)`, [B.id, B.productId]);
    await expectError(as(B.owner, `select public.simulate_price($1, 25000)`, [B.productId]), /Limite diário/);
  });

  it("isolamento: outra loja não consulta o ranking alheio; admin vê ranking identificado", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Admin Vê A", payout: 28000, stock: 3, battery });
    const B = await makeStore({ name: "Admin Vê B", payout: 29000, stock: 3, battery });
    await expectError(as(B.owner, `select public.store_competitiveness($1)`, [A.id]), /Sem permissão/);
    await expectError(as(B.owner, `select public.admin_competitiveness($1)`, [battery]), /Sem permissão/);
    const adm = (await one(admin, `select public.admin_competitiveness($1) r`, [battery])).r;
    expect(adm[0].offers.map((o: any) => o.store)).toEqual(["Admin Vê A", "Admin Vê B"]);
    expect(await as(B.owner, `select * from public.store_rank_snapshots where store_id = $1`, [A.id])).toHaveLength(0);
  });

  it("foto horária registra posição e avisa a loja uma vez quando a posição muda", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Foto A", payout: 27000, stock: 3, battery });
    const B = await makeStore({ name: "Foto B", payout: 29000, stock: 3, battery });
    await one(null, `select app.rank_snapshot()`);
    await as(B.owner, `update public.store_products set payout_cents = 26000 where id = $1`, [B.productId]);
    await one(null, `select app.rank_snapshot()`);
    const n = async (s: string) => (await sys(`select count(*)::int n from public.notifications where store_id = $1 and kind = 'ranking'`, [s]))[0].n;
    expect(await n(A.id)).toBe(1);
    expect(await n(B.id)).toBe(1);
  });

  it("conquistas só com dados reais", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Conquista A", payout: 27000, stock: 3, battery });
    await makeStore({ name: "Conquista B", payout: 29000, stock: 3, battery });
    const ach = (await rankOf(A.owner, A.id, A.productId!)).full.achievements;
    expect(ach.find((a: any) => a.key === "lider").earned).toBe(true);
    expect(ach.find((a: any) => a.key === "rapido").earned).toBe(false); // sem aceites suficientes
  });
});

describe("Popup de novo pedido", () => {
  it("mostra venda, comissão e líquido, sem dados pessoais do cliente antes do aceite", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Popup", payout: 28000, stock: 3, battery, travelFee: 1500 });
    await one(attendant, `select public.create_order($1::jsonb) r`, [orderPayload(battery, { notes: "Cliente prefere após 14h" })]);
    const offers = (await one(A.owner, `select public.my_offers($1) r`, [A.id])).r;
    expect(offers).toHaveLength(1);
    expect(offers[0]).toMatchObject({ sale_price_cents: 36000, net_cents: 29500, commission_cents: 6500, notes: "Cliente prefere após 14h" });
    const txt = JSON.stringify(offers);
    expect(txt).not.toMatch(/Cliente Teste|71988887777|41810000/);
    const other = await createUser("Intruso popup");
    await expectError(as(other, `select public.my_offers($1)`, [A.id]), /Sem permissão/);
  });

  it("resumo de vendas da loja: bruto, comissão e líquido corretos; outra loja não acessa", async () => {
    const { battery } = await catalogFixture();
    const A = await makeStore({ name: "Vendas", payout: 28000, stock: 3, battery });
    const o = (await one(attendant, `select public.create_order($1::jsonb) r`, [orderPayload(battery)])).r;
    const offer = await one(null, `select id from public.order_offers where order_id = $1 and status = 'pending'`, [o.order_id]);
    await as(A.owner, `select public.accept_offer($1)`, [offer.id]);
    const code = (await one(null, `select delivery_code from public.orders where id = $1`, [o.order_id])).delivery_code;
    for (const st of ["em_preparacao", "em_deslocamento", "no_local", "em_instalacao"]) await as(A.owner, `select public.advance_order($1, $2::public.order_status)`, [o.order_id, st]);
    await as(A.owner, `select public.advance_order($1, 'finalizado', null, $2, null, true)`, [o.order_id, code]);
    const v = (await one(A.owner, `select public.store_sales_summary($1, 30) r`, [A.id])).r;
    expect(v).toMatchObject({ received: 1, accepted: 1, finished: 1, gross_cents: 36000, net_cents: 28000, commission_cents: 8000, avg_ticket_cents: 36000 });
    const B = await makeStore({ name: "Vendas B", payout: 28000, stock: 3, battery });
    await expectError(as(B.owner, `select public.store_sales_summary($1, 30)`, [A.id]), /Sem permissão/);
  });
});
