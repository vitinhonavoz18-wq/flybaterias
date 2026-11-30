-- =====================================================================
-- 0004 Comercial: clientes, leads (CRM), orçamentos, pedidos, ofertas, precificação
-- =====================================================================

create type public.order_status as enum (
  'aguardando_distribuicao', -- venda confirmada, motor ainda vai escolher a loja
  'aguardando_aceite',       -- oferta enviada a uma loja (coluna "Novos pedidos")
  'aceito', 'em_preparacao', 'em_deslocamento', 'no_local', 'em_instalacao', 'finalizado',
  'cancelado',
  'intervencao_manual'       -- nenhuma loja elegível: equipe FlyBaterias decide
);
create type public.payout_status as enum (
  'aguardando_conclusao', 'aguardando_validacao', 'repasse_pendente', 'repasse_programado',
  'repasse_realizado', 'em_contestacao', 'estornado'
);
create type public.lead_stage as enum ('novo_contato','em_atendimento','orcamento_enviado','aguardando_resposta','venda_confirmada','venda_perdida');

-- Clientes ----------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null,
  email text,
  document text,
  notes text,
  is_demo boolean not null default false,
  anonymized_at timestamptz,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index customers_phone_idx on public.customers (phone);
create index customers_name_idx on public.customers (lower(name));

create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  cep text, street text, number text, complement text, neighborhood text,
  city text not null, state text not null default 'BA',
  reference text,
  lat double precision, lng double precision,
  created_at timestamptz not null default now()
);
create index customer_addresses_customer_idx on public.customer_addresses (customer_id);

-- Leads / CRM ---------------------------------------------------------------
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid references public.customers(id),
  name text not null,
  phone text,
  stage public.lead_stage not null default 'novo_contato',
  source text not null default 'whatsapp' check (source in ('google_ads','organico','direto','indicacao','whatsapp','site','instagram','outro')),
  vehicle_text text,
  neighborhood text,
  notes text,
  lost_reason text,
  assigned_to uuid references public.profiles(id),
  utm_source text, utm_medium text, utm_campaign text, utm_term text, utm_content text, gclid text,
  external_ref text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index leads_stage_idx on public.leads (stage, updated_at desc);
create trigger leads_touch before update on public.leads for each row execute function app.touch_updated_at();

-- Regras de precificação (margem FlyBaterias) -------------------------------
create table public.pricing_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  scope text not null check (scope in ('global','category','technology','brand','amperage','product')),
  category_id uuid references public.battery_categories(id),
  technology public.battery_technology,
  brand_id uuid references public.brands(id),
  battery_id uuid references public.batteries(id),
  amp_min numeric(6,1), amp_max numeric(6,1),
  city text, -- opcional: restringe a regra a uma cidade
  margin_fixed_cents int not null default 0 check (margin_fixed_cents >= 0),
  margin_percent_bps int not null default 0 check (margin_percent_bps between 0 and 50000),
  min_margin_cents int check (min_margin_cents is null or min_margin_cents >= 0),
  extra_cost_cents int not null default 0 check (extra_cost_cents >= 0), -- custos de aquisição/deslocamento estimados
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (
    (scope = 'global') or (scope = 'category' and category_id is not null) or (scope = 'technology' and technology is not null)
    or (scope = 'brand' and brand_id is not null) or (scope = 'product' and battery_id is not null)
    or (scope = 'amperage' and amp_min is not null and amp_max is not null and amp_max >= amp_min)
  )
);

-- Orçamentos -------------------------------------------------------------
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001) unique,
  lead_id uuid references public.leads(id),
  customer_id uuid references public.customers(id),
  address_id uuid references public.customer_addresses(id),
  vehicle_id uuid references public.vehicles(id),
  vehicle jsonb not null default '{}'::jsonb,
  battery_id uuid not null references public.batteries(id),
  quantity int not null default 1 check (quantity between 1 and 10),
  sale_price_cents int not null check (sale_price_cents > 0),
  reference_cost_cents int,
  status text not null default 'draft' check (status in ('draft','sent','approved','rejected','expired','converted')),
  valid_until timestamptz,
  message text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

-- Pedidos ---------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001) unique,
  status public.order_status not null default 'aguardando_distribuicao',
  source text not null default 'manual' check (source in ('manual','api','simulacao')),
  customer_id uuid references public.customers(id),
  lead_id uuid references public.leads(id),
  quote_id uuid references public.quotes(id),
  -- snapshot do cliente (liberado à loja SOMENTE após aceitar)
  customer_name text not null,
  customer_phone text not null,
  -- endereço
  cep text, street text, address_number text, complement text, neighborhood text,
  city text not null, state text not null default 'BA', reference text,
  lat double precision, lng double precision,
  -- veículo
  vehicle_id uuid references public.vehicles(id),
  vehicle_make text, vehicle_model text, vehicle_year int, vehicle_version text, vehicle_engine text,
  vehicle_start_stop boolean not null default false,
  technical_notes text,
  -- produto
  battery_id uuid not null references public.batteries(id),
  quantity int not null default 1 check (quantity between 1 and 10),
  service_mode text not null default 'entrega_instalacao' check (service_mode in ('entrega_instalacao','entrega','retirada')),
  requested_deadline text,
  priority text not null default 'normal' check (priority in ('normal','alta','urgente')),
  payment_method text not null default 'pix' check (payment_method in ('pix','cartao','dinheiro','link_pagamento','na_entrega')),
  amount_to_collect_cents int, -- só preenchido quando a loja cobra na entrega
  notes text,
  -- atribuição
  store_id uuid references public.stores(id),
  assigned_at timestamptz,
  payout_cents int,          -- valor acordado de repasse (snapshot)
  travel_fee_cents int not null default 0,
  payout_status public.payout_status not null default 'aguardando_conclusao',
  distribution_attempts int not null default 0,
  cooldown_bypassed boolean not null default false,
  -- execução
  driver_id uuid references public.delivery_drivers(id),
  eta_at timestamptz,
  delivery_code text not null default lpad((floor(random()*10000))::int::text, 4, '0'),
  delivery_confirmed_at timestamptz,
  delivery_confirmed_by_code boolean not null default false,
  battery_serial text,
  used_battery_collected boolean,
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancel_reason text,
  is_demo boolean not null default false,
  idempotency_key text unique,
  utm_source text, utm_medium text, utm_campaign text, gclid text, origin text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_status_idx on public.orders (status, created_at desc);
create index orders_store_idx on public.orders (store_id, status, created_at desc);
create index orders_driver_idx on public.orders (driver_id) where driver_id is not null;
create index orders_created_idx on public.orders (created_at desc);
create trigger orders_touch before update on public.orders for each row execute function app.touch_updated_at();

-- Dados financeiros EXCLUSIVOS da FlyBaterias (o lojista nunca enxerga esta tabela)
create table public.order_financials (
  order_id uuid primary key references public.orders(id) on delete cascade,
  sale_price_cents int not null check (sale_price_cents > 0),
  payout_cents int,
  travel_fee_cents int,
  payment_fee_cents int,
  tax_cents int,
  estimated_margin_cents int,
  min_margin_cents int not null,
  pricing_rule_id uuid references public.pricing_rules(id),
  snapshot jsonb not null default '{}'::jsonb,
  locked_at timestamptz,     -- após a aceitação o snapshot é imutável
  created_at timestamptz not null default now()
);
create or replace function app.order_financials_guard() returns trigger language plpgsql as $$
begin
  if old.locked_at is not null and (new.sale_price_cents <> old.sale_price_cents or new.payout_cents is distinct from old.payout_cents
     or new.snapshot <> old.snapshot or new.locked_at is distinct from old.locked_at) then
    raise exception 'Valores do pedido já confirmados não podem ser alterados. Use um lançamento de ajuste.' using errcode = 'P0001';
  end if;
  if new.sale_price_cents <> old.sale_price_cents then
    raise exception 'O preço confirmado com o consumidor não pode ser alterado.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger order_financials_guard_trg before update on public.order_financials for each row execute function app.order_financials_guard();
create trigger order_financials_nodelete before delete on public.order_financials for each row when (old.locked_at is not null) execute function app.forbid_mutation();

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  changed_by uuid,
  note text,
  created_at timestamptz not null default now()
);
create index order_status_history_idx on public.order_status_history (order_id, created_at);

-- Ofertas = tentativas de distribuição (uma por loja por pedido)
create table public.order_offers (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  store_id uuid not null references public.stores(id),
  store_product_id uuid not null references public.store_products(id),
  attempt_no int not null,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','expired','cancelled')),
  payout_cents int not null,
  travel_fee_cents int not null default 0,
  estimated_margin_cents int,
  distance_km numeric(7,2),
  cooldown_bypass boolean not null default false,
  manual boolean not null default false,
  offered_at timestamptz not null,
  expires_at timestamptz not null,
  responded_at timestamptz,
  responded_by uuid,
  response_reason text,
  unique (order_id, store_id)
);
-- Nunca duas ofertas ativas para o mesmo pedido (distribuição sequencial)
create unique index order_offers_one_pending_per_order on public.order_offers (order_id) where status = 'pending';
-- Nunca duas ofertas ativas para a mesma loja ao mesmo tempo
create unique index order_offers_one_pending_per_store on public.order_offers (store_id) where status = 'pending';
-- Um pedido só pode ter UMA oferta aceita
create unique index order_offers_one_accepted on public.order_offers (order_id) where status = 'accepted';
create index order_offers_expiry_idx on public.order_offers (expires_at) where status = 'pending';
create index order_offers_store_idx on public.order_offers (store_id, offered_at desc);

-- Registro de cada avaliação do motor (monitor da distribuição, somente admins)
create table public.order_distribution_evaluations (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  attempt_no int not null,
  store_id uuid not null references public.stores(id),
  payout_cents int,
  travel_fee_cents int,
  total_cost_cents int,
  estimated_margin_cents int,
  distance_km numeric(7,2),
  eligible boolean not null,
  reasons text[] not null default '{}',
  rank int,
  selected boolean not null default false,
  created_at timestamptz not null default now()
);
create index order_eval_idx on public.order_distribution_evaluations (order_id, attempt_no, rank);

create table public.inventory_reservations (
  id uuid primary key default gen_random_uuid(),
  store_product_id uuid not null references public.store_products(id),
  order_id uuid not null references public.orders(id) on delete cascade,
  offer_id uuid not null unique references public.order_offers(id) on delete cascade,
  qty int not null check (qty > 0),
  status text not null default 'active' check (status in ('active','consumed','released','returned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index inventory_reservation_one_active on public.inventory_reservations (order_id) where status in ('active','consumed');

create table public.order_photos (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  store_id uuid not null references public.stores(id),
  storage_path text not null,
  kind text not null default 'instalacao' check (kind in ('instalacao','bateria_usada','entrega','outro')),
  uploaded_by uuid,
  created_at timestamptz not null default now()
);

-- Pós-venda / ocorrências -----------------------------------------------------
create table public.incidents (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 101) unique,
  order_id uuid references public.orders(id),
  store_id uuid references public.stores(id),
  customer_id uuid references public.customers(id),
  kind text not null check (kind in ('garantia','produto_incompativel','defeito','problema_instalacao','atraso','reclamacao','cancelamento','devolucao','estorno')),
  status text not null default 'aberta' check (status in ('aberta','em_analise','aguardando_parceiro','resolvida','encerrada')),
  description text not null,
  battery_serial text,
  due_at timestamptz,
  assigned_to uuid references public.profiles(id),
  resolution text,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index incidents_status_idx on public.incidents (status, created_at desc);
create trigger incidents_touch before update on public.incidents for each row execute function app.touch_updated_at();

create table public.incident_events (
  id bigint generated always as identity primary key,
  incident_id uuid not null references public.incidents(id) on delete cascade,
  author_id uuid,
  note text not null,
  attachment_path text,
  created_at timestamptz not null default now()
);
