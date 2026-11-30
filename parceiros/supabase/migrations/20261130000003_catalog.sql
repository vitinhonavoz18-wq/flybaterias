-- =====================================================================
-- 0003 Catálogo universal (administrado pela FlyBaterias) e catálogo do parceiro
-- =====================================================================

create type public.battery_technology as enum ('convencional', 'efb', 'agm', 'gel', 'litio');
create type public.battery_polarity as enum ('direita', 'esquerda', 'universal');

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  logo_path text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.battery_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  sort int not null default 0,
  active boolean not null default true
);

create table public.batteries (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid not null references public.brands(id),
  category_id uuid not null references public.battery_categories(id),
  model text not null,
  manufacturer_code text,
  sku text not null unique,
  ampere_hours numeric(6,1) not null check (ampere_hours > 0),
  voltage numeric(4,1) not null default 12 check (voltage > 0),
  cca int check (cca is null or cca > 0),
  technology public.battery_technology not null default 'convencional',
  polarity public.battery_polarity,
  length_mm int, width_mm int, height_mm int,
  terminal_type text,
  warranty_months int check (warranty_months is null or warranty_months between 0 and 120),
  description text,
  images text[] not null default '{}',
  active boolean not null default true,
  -- dados técnicos precisam de revisão humana antes de uso comercial
  review_status text not null default 'draft' check (review_status in ('draft','reviewed')),
  data_source text,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    to_tsvector('simple', coalesce(model,'') || ' ' || coalesce(sku,'') || ' ' || coalesce(manufacturer_code,'') || ' ' || coalesce(ampere_hours::text,'') || 'ah')
  ) stored
);
create index batteries_search_idx on public.batteries using gin (search);
create index batteries_brand_idx on public.batteries (brand_id);
create index batteries_amp_idx on public.batteries (ampere_hours);
create trigger batteries_touch before update on public.batteries for each row execute function app.touch_updated_at();

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  make text not null,
  model text not null,
  year_start int not null check (year_start between 1950 and 2100),
  year_end int check (year_end is null or year_end >= year_start),
  version text,
  engine text,
  fuel text,
  start_stop boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);
create index vehicles_make_model_idx on public.vehicles (lower(make), lower(model));

-- Aplicações veiculares: qual bateria serve em qual veículo (exige fonte e revisão)
create table public.vehicle_battery_applications (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  battery_id uuid not null references public.batteries(id) on delete cascade,
  is_primary boolean not null default true,
  source text not null,
  verified boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  unique (vehicle_id, battery_id)
);
create index vba_battery_idx on public.vehicle_battery_applications (battery_id);

-- ---------------------------------------------------------------------
-- Catálogo do parceiro: preço de REPASSE (quanto a loja quer receber) e estoque
-- ---------------------------------------------------------------------
create table public.store_products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  battery_id uuid not null references public.batteries(id),
  payout_cents int not null check (payout_cents between 100 and 10000000),
  stock_qty int not null default 0 check (stock_qty >= 0),
  reserved_qty int not null default 0 check (reserved_qty >= 0),
  active boolean not null default true,
  includes_delivery boolean not null default true,
  includes_installation boolean not null default true,
  collects_used_battery boolean not null default true,
  restrictions text,
  low_stock_threshold int not null default 2 check (low_stock_threshold >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (store_id, battery_id),
  check (reserved_qty <= stock_qty)
);
create index store_products_battery_idx on public.store_products (battery_id) where active;
create trigger store_products_touch before update on public.store_products for each row execute function app.touch_updated_at();

create table public.product_price_history (
  id bigint generated always as identity primary key,
  store_product_id uuid not null references public.store_products(id) on delete cascade,
  store_id uuid not null,
  old_payout_cents int,
  new_payout_cents int not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
create index price_history_sp_idx on public.product_price_history (store_product_id, changed_at desc);

create table public.inventory_movements (
  id bigint generated always as identity primary key,
  store_product_id uuid not null references public.store_products(id) on delete cascade,
  store_id uuid not null,
  kind text not null check (kind in ('ajuste','entrada','reserva','liberacao','baixa','devolucao','importacao')),
  qty_delta int not null,
  stock_after int,
  order_id uuid,
  reason text,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index inventory_movements_sp_idx on public.inventory_movements (store_product_id, created_at desc);

-- Lojista NÃO pode mexer em reserved_qty (controlado pelo motor) e o histórico é automático.
create or replace function app.store_products_guard() returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated','anon') then
    if tg_op = 'INSERT' then
      new.reserved_qty := 0;
    elsif new.reserved_qty is distinct from old.reserved_qty or new.store_id is distinct from old.store_id or new.battery_id is distinct from old.battery_id then
      raise exception 'Campo protegido do catálogo.' using errcode = '42501';
    elsif new.stock_qty >= 0 and new.stock_qty < old.reserved_qty then
      raise exception 'Existem % unidade(s) reservada(s) para pedidos em andamento. O estoque não pode ficar abaixo disso.', old.reserved_qty using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger store_products_guard_trg before insert or update on public.store_products for each row execute function app.store_products_guard();

create or replace function app.store_products_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.product_price_history (store_product_id, store_id, old_payout_cents, new_payout_cents, changed_by)
      values (new.id, new.store_id, null, new.payout_cents, auth.uid());
    if new.stock_qty <> 0 then
      insert into public.inventory_movements (store_product_id, store_id, kind, qty_delta, stock_after, created_by, reason)
        values (new.id, new.store_id, 'entrada', new.stock_qty, new.stock_qty, auth.uid(), 'Cadastro inicial');
    end if;
  else
    if new.payout_cents <> old.payout_cents then
      insert into public.product_price_history (store_product_id, store_id, old_payout_cents, new_payout_cents, changed_by)
        values (new.id, new.store_id, old.payout_cents, new.payout_cents, auth.uid());
    end if;
    -- Ajustes manuais de estoque (movimentações do motor são registradas pelo próprio motor)
    if new.stock_qty <> old.stock_qty and coalesce(current_setting('app.engine_stock', true), '') <> 'on' then
      insert into public.inventory_movements (store_product_id, store_id, kind, qty_delta, stock_after, created_by, reason)
        values (new.id, new.store_id, 'ajuste', new.stock_qty - old.stock_qty, new.stock_qty, auth.uid(), 'Ajuste manual');
    end if;
    -- Alerta de estoque baixo
    if new.stock_qty - new.reserved_qty <= new.low_stock_threshold and old.stock_qty - old.reserved_qty > old.low_stock_threshold then
      perform app.notify_store(new.store_id, 'estoque_baixo', 'Estoque baixo',
        'Um produto do seu catálogo está com estoque baixo.', jsonb_build_object('store_product_id', new.id),
        array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[]);
    end if;
  end if;
  return new;
end $$;
create trigger store_products_history_trg after insert or update on public.store_products for each row execute function app.store_products_history();
