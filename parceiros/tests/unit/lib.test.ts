import { describe, expect, it, afterAll } from "vitest";
import pg from "pg";
import { money, parseMoney, centsToInput, maskCnpj, maskPhone, countdown } from "@/lib/format";
import { isValidCnpj, isValidCpf, api } from "@/lib/validation";
import { nextSteps, type OrderStatus } from "@/lib/labels";

describe("dinheiro em centavos (sem ponto flutuante)", () => {
  it("converte entradas brasileiras para centavos inteiros", () => {
    expect(parseMoney("280,00")).toBe(28000);
    expect(parseMoney("R$ 1.280,50")).toBe(128050);
    expect(parseMoney("0,1")).toBe(10);
    expect(parseMoney("280.5")).toBe(28050);
    expect(parseMoney("abc")).toBeNull();
    expect(parseMoney("1,234")).toBeNull();
    // 0.1 + 0.2 em float daria 0.30000000000000004 — aqui é exato
    expect(parseMoney("0,10")! + parseMoney("0,20")!).toBe(30);
  });
  it("formata para exibição", () => {
    expect(money(28000).replace(/\s/g, " ")).toBe("R$ 280,00");
    expect(money(null)).toBe("—");
    expect(centsToInput(28050)).toBe("280,50");
  });
});

describe("validações de documentos", () => {
  it("CNPJ", () => {
    expect(isValidCnpj("11.222.333/0001-81")).toBe(true);
    expect(isValidCnpj("11.222.333/0001-82")).toBe(false);
    expect(isValidCnpj("00000000000000")).toBe(false);
    expect(maskCnpj("11222333000181")).toBe("11.222.333/0001-81");
  });
  it("CPF", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("529.982.247-24")).toBe(false);
    expect(isValidCpf("111.111.111-11")).toBe(false);
  });
  it("telefone e contagem regressiva", () => {
    expect(maskPhone("71999998888")).toBe("(71) 99999-8888");
    expect(countdown(18 * 60_000 + 42_000)).toBe("18min 42s");
    expect(countdown(5000)).toBe("5s");
  });
});

describe("contratos da API pública", () => {
  it("rejeita pedido sem campos obrigatórios e aceita payload válido", () => {
    expect(api.order.safeParse({ battery_id: "x" }).success).toBe(false);
    expect(api.order.safeParse({ idempotency_key: "abc12345", battery_id: "6f1c3b2e-1d2a-4b5c-9d8e-7f6a5b4c3d2e", sale_price_cents: 36000,
      customer_name: "Ana", customer_phone: "71999998888", neighborhood: "Pituba", city: "Salvador" }).success).toBe(true);
    expect(api.order.safeParse({ idempotency_key: "abc12345", battery_id: "6f1c3b2e-1d2a-4b5c-9d8e-7f6a5b4c3d2e", sale_price_cents: 360.5,
      customer_name: "Ana", customer_phone: "71999998888", neighborhood: "Pituba", city: "Salvador" }).success).toBe(false);
  });
});

describe("máquina de estados do pedido: interface = servidor", () => {
  const db = new pg.Pool({ host: "localhost", user: "postgres", password: process.env.PGPASSWORD ?? "postgres", database: "flyb_test" });
  afterAll(() => db.end());
  it("os botões da interface oferecem exatamente as transições aceitas pelo banco", async () => {
    const statuses: OrderStatus[] = ["aguardando_distribuicao", "aguardando_aceite", "aceito", "em_preparacao", "em_deslocamento", "no_local", "em_instalacao", "finalizado", "cancelado", "intervencao_manual"];
    for (const mode of ["entrega_instalacao", "entrega", "retirada"]) {
      for (const from of statuses) {
        const { rows } = await db.query(`select array_agg(t::text order by t) a from unnest(enum_range(null::public.order_status)) t where app.allowed_transition($1::public.order_status, t, $2)`, [from, mode]);
        expect([...nextSteps(from, mode)].sort(), `${from} (${mode})`).toEqual((rows[0].a ?? []).sort());
      }
    }
  });
});
