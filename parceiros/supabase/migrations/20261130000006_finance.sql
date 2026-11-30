-- =====================================================================
-- 0006 Financeiro: ledger auditável, recebimentos, repasses, despesas
-- Lançamentos consolidados NUNCA são apagados/alterados: correções são
-- feitas com lançamentos de ajuste (reversal_of).
-- =====================================================================

create table public.financial_transactions (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('venda','recebimento_cliente','repasse_devido','repasse_pago','ajuste','estorno','taxa_pagamento','despesa_marketing','despesa_operacional','tributo')),
  account text not null check (account in ('customer_receivable','store_payable','cash','revenue','expense')),
  order_id uuid references public.orders(id),
  store_id uuid references public.stores(id),
  payment_id uuid,
  payout_id uuid,
  amount_cents bigint not null,
  description text not null,
  reversal_of bigint references public.financial_transactions(id),
  idempotency_key text unique,
  created_by uuid
);
create index fin_tx_store_idx on public.financial_transactions (store_id, created_at desc);
create index fin_tx_order_idx on public.financial_transactions (order_id);
create index fin_tx_created_idx on public.financial_transactions (created_at desc);
create trigger fin_tx_immutable before update or delete on public.financial_transactions for each row execute function app.forbid_mutation();

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id),
  amount_cents int not null check (amount_cents > 0),
  method text not null check (method in ('pix','cartao','dinheiro','link_pagamento','na_entrega','outro')),
  status text not null default 'confirmed' check (status in ('pending','confirmed','refunded')),
  provider text not null default 'manual',
  external_id text,
  proof_path text,
  notes text,
  confirmed_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (provider, external_id)
);
create index payments_order_idx on public.payments (order_id);

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1) unique,
  store_id uuid not null references public.stores(id),
  amount_cents bigint not null check (amount_cents > 0),
  status text not null default 'programado' check (status in ('programado','realizado','cancelado')),
  scheduled_for date,
  paid_at timestamptz,
  proof_path text,
  reference text,
  notes text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index payouts_store_idx on public.payouts (store_id, created_at desc);

-- Cada pedido só pode estar em UM repasse ativo (impede repasse duplicado)
create table public.payout_items (
  payout_id uuid not null references public.payouts(id),
  order_id uuid not null references public.orders(id),
  amount_cents bigint not null,
  active boolean not null default true,
  primary key (payout_id, order_id)
);
create unique index payout_items_order_active on public.payout_items (order_id) where active;

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('trafego_pago','taxas_pagamento','tributos','operacional','pessoal','outros')),
  amount_cents bigint not null check (amount_cents > 0),
  incurred_on date not null,
  campaign text,
  city text,
  description text not null,
  proof_path text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index expenses_date_idx on public.expenses (incurred_on desc);

-- ---------------------------------------------------------------------
-- Operações financeiras
-- ---------------------------------------------------------------------
-- Valida o pedido concluído → repasse fica "pendente" (pronto para pagar)
create or replace function app.validate_payout(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_finance() then raise exception 'Somente o financeiro.' using errcode = '42501'; end if;
  update public.orders set payout_status = 'repasse_pendente'
    where id = p_order and status = 'finalizado' and payout_status = 'aguardando_validacao';
  if not found then raise exception 'Pedido não está aguardando validação.'; end if;
  perform app.audit('finance.validate', 'orders', p_order::text);
end $$;

-- Programa um repasse para vários pedidos da mesma loja
create or replace function app.create_payout(p_store uuid, p_orders uuid[], p_date date, p_notes text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_total bigint; v_count int;
begin
  if not app.is_finance() then raise exception 'Somente o financeiro.' using errcode = '42501'; end if;
  perform 1 from public.orders where id = any(p_orders) for update;
  select count(*), sum(payout_cents + travel_fee_cents) into v_count, v_total from public.orders
    where id = any(p_orders) and store_id = p_store and payout_status = 'repasse_pendente';
  if v_count is null or v_count = 0 or v_count <> cardinality(p_orders) then
    raise exception 'Todos os pedidos precisam ser da mesma loja e estar com repasse pendente.';
  end if;
  insert into public.payouts (store_id, amount_cents, scheduled_for, notes, created_by) values (p_store, v_total, p_date, p_notes, auth.uid()) returning id into v_id;
  insert into public.payout_items (payout_id, order_id, amount_cents)
    select v_id, o.id, o.payout_cents + o.travel_fee_cents from public.orders o where o.id = any(p_orders);
  update public.orders set payout_status = 'repasse_programado' where id = any(p_orders);
  perform app.notify_store(p_store, 'repasse_programado', 'Repasse programado', 'Um repasse foi programado para sua loja.', jsonb_build_object('payout_id', v_id),
    array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[]);
  perform app.audit('finance.payout_create', 'payouts', v_id::text, jsonb_build_object('orders', p_orders, 'total', v_total));
  return v_id;
end $$;

-- Marca repasse como realizado (exige comprovante ou referência — nunca simulado)
create or replace function app.mark_payout_paid(p_payout uuid, p_reference text, p_proof text) returns void
language plpgsql security definer set search_path = '' as $$
declare p public.payouts;
begin
  if not app.is_finance() then raise exception 'Somente o financeiro.' using errcode = '42501'; end if;
  if coalesce(trim(p_reference), '') = '' and coalesce(trim(p_proof), '') = '' then
    raise exception 'Informe a referência da transferência ou anexe o comprovante.';
  end if;
  select * into p from public.payouts where id = p_payout for update;
  if p.status = 'realizado' then return; end if; -- idempotente
  if p.status <> 'programado' then raise exception 'Repasse cancelado.'; end if;
  update public.payouts set status = 'realizado', paid_at = app.now(), reference = p_reference, proof_path = p_proof where id = p_payout;
  update public.orders set payout_status = 'repasse_realizado' where id in (select order_id from public.payout_items where payout_id = p_payout and active);
  insert into public.financial_transactions (kind, account, store_id, payout_id, amount_cents, description, idempotency_key, created_by)
    values ('repasse_pago', 'store_payable', p.store_id, p_payout, -p.amount_cents, 'Repasse #' || p.number || ' realizado', 'payout_paid:' || p_payout, auth.uid());
  perform app.notify_store(p.store_id, 'repasse_realizado', 'Repasse realizado', 'O repasse #' || p.number || ' foi pago.', jsonb_build_object('payout_id', p_payout),
    array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[]);
  perform app.audit('finance.payout_paid', 'payouts', p_payout::text, jsonb_build_object('reference', p_reference));
end $$;

-- Registra recebimento do consumidor (manual ou via webhook — idempotente por external_id)
create or replace function app.record_payment(p_order uuid, p_amount int, p_method text, p_provider text, p_external_id text, p_proof text, p_notes text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; o public.orders;
begin
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'Pedido não encontrado'; end if;
  if p_external_id is not null then
    select id into v_id from public.payments where provider = p_provider and external_id = p_external_id;
    if v_id is not null then
      if (select order_id from public.payments where id = v_id) <> p_order then
        raise exception 'Este ID de pagamento já foi registrado em outro pedido.';
      end if;
      return v_id; -- evento repetido não duplica
    end if;
  end if;
  insert into public.payments (order_id, amount_cents, method, provider, external_id, proof_path, notes, confirmed_at, created_by)
    values (p_order, p_amount, p_method, p_provider, p_external_id, p_proof, p_notes, app.now(), auth.uid()) returning id into v_id;
  insert into public.financial_transactions (kind, account, order_id, payment_id, amount_cents, description, idempotency_key, created_by)
    values ('recebimento_cliente', 'cash', p_order, v_id, p_amount, 'Recebimento do pedido #' || o.number, 'payment:' || v_id, auth.uid());
  perform app.audit('finance.payment', 'payments', v_id::text, jsonb_build_object('order_id', p_order, 'amount', p_amount));
  return v_id;
end $$;

-- Lançamento de ajuste rastreável
create or replace function app.ledger_adjustment(p_store uuid, p_order uuid, p_amount bigint, p_description text, p_reversal_of bigint) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if not app.is_finance() then raise exception 'Somente o financeiro.' using errcode = '42501'; end if;
  if coalesce(trim(p_description), '') = '' then raise exception 'Descreva o motivo do ajuste.'; end if;
  insert into public.financial_transactions (kind, account, order_id, store_id, amount_cents, description, reversal_of, created_by)
    values ('ajuste', case when p_store is not null then 'store_payable' else 'revenue' end, p_order, p_store, p_amount, p_description, p_reversal_of, auth.uid())
    returning id into v_id;
  perform app.audit('finance.adjustment', 'financial_transactions', v_id::text, jsonb_build_object('amount', p_amount));
  return v_id;
end $$;
