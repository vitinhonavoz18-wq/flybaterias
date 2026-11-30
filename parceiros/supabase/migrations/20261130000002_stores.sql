-- =====================================================================
-- 0002 Lojas parceiras (tenants), membros, horários, áreas, banco, documentos
-- =====================================================================

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  status public.store_status not null default 'onboarding',
  status_reason text,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id),
  -- empresa
  trade_name text not null check (length(trim(trade_name)) between 2 and 120),
  legal_name text,
  cnpj text unique check (cnpj is null or cnpj ~ '^[0-9]{14}$'),
  state_registration text,
  phone text,
  whatsapp text,
  email text,
  cep text check (cep is null or cep ~ '^[0-9]{8}$'),
  street text, number text, complement text, neighborhood text,
  city text, state text check (state is null or state ~ '^[A-Z]{2}$'),
  lat double precision check (lat is null or lat between -90 and 90),
  lng double precision check (lng is null or lng between -180 and 180),
  logo_path text,
  -- operação
  is_online boolean not null default false,
  open_24h boolean not null default false,
  has_own_delivery boolean not null default true,
  does_installation boolean not null default true,
  collects_used_battery boolean not null default true,
  drivers_count int not null default 1 check (drivers_count between 0 and 500),
  max_concurrent_orders int not null default 3 check (max_concurrent_orders between 1 and 500),
  avg_service_minutes int not null default 60 check (avg_service_minutes between 5 and 1440),
  -- distribuição (controlado SOMENTE pelo servidor)
  cooldown_until timestamptz,
  last_accepted_at timestamptz,
  admin_block_distribution boolean not null default false,
  terms_accepted_at timestamptz,
  privacy_accepted_at timestamptz,
  submitted_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index stores_status_idx on public.stores (status);
create index stores_city_idx on public.stores (lower(city));
create trigger stores_touch before update on public.stores for each row execute function app.touch_updated_at();

create table public.store_members (
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.store_role not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (store_id, user_id)
);
create index store_members_user_idx on public.store_members (user_id) where active;

-- Permissões de loja ---------------------------------------------------
create or replace function app.store_role(p_store uuid) returns public.store_role
language sql stable security definer set search_path = '' as $$
  select m.role from public.store_members m where m.store_id = p_store and m.user_id = auth.uid() and m.active
$$;

-- p_roles nulo = qualquer papel EXCETO entregador (entregador só usa as funções próprias).
create or replace function app.is_store_member(p_store uuid, p_roles public.store_role[] default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.store_members m
    where m.store_id = p_store and m.user_id = auth.uid() and m.active
      and (case when p_roles is null then m.role <> 'ENTREGADOR' else m.role = any(p_roles) end)
  )
$$;

create or replace function app.is_store_manager(p_store uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_store_member(p_store, array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[])
$$;

create or replace function app.my_store_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.store_id from public.store_members m where m.user_id = auth.uid() and m.active and m.role <> 'ENTREGADOR'
$$;

-- Proteção de campos: lojista não altera status, intervalo, bloqueios etc. ----
create or replace function app.stores_guard() returns trigger
language plpgsql as $$
begin
  -- SEM "security definer": current_user é quem executou o comando.
  -- Funções internas da plataforma rodam como dono do banco e podem alterar tudo.
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if app.is_staff(array['ADMIN_OPERACIONAL']::public.platform_role[]) then return new; end if;
  if new.status is distinct from old.status or new.status_reason is distinct from old.status_reason
     or new.reviewed_at is distinct from old.reviewed_at or new.reviewed_by is distinct from old.reviewed_by
     or new.cooldown_until is distinct from old.cooldown_until or new.last_accepted_at is distinct from old.last_accepted_at
     or new.admin_block_distribution is distinct from old.admin_block_distribution
     or new.is_demo is distinct from old.is_demo or new.owner_id is distinct from old.owner_id
     or new.submitted_at is distinct from old.submitted_at
     or new.terms_accepted_at is distinct from old.terms_accepted_at then
    raise exception 'Campo protegido: somente a FlyBaterias pode alterar este dado.' using errcode = '42501';
  end if;
  if new.is_online and not old.is_online and old.status <> 'approved' then
    raise exception 'Sua loja precisa estar aprovada para ficar online.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger stores_guard_trg before update on public.stores for each row execute function app.stores_guard();

-- Lojas suspensas/bloqueadas são retiradas do ar automaticamente.
create or replace function app.stores_force_offline() returns trigger language plpgsql as $$
begin
  if new.status <> 'approved' then new.is_online := false; end if;
  return new;
end $$;
create trigger stores_force_offline_trg before insert or update on public.stores for each row execute function app.stores_force_offline();

-- Horários de funcionamento (horário local da operação) ------------------
create table public.store_operating_hours (
  id bigint generated always as identity primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = domingo
  opens_at time not null,
  closes_at time not null,
  check (closes_at > opens_at)
);
create index store_hours_idx on public.store_operating_hours (store_id, weekday);

-- Áreas de atendimento ----------------------------------------------------
create table public.store_service_areas (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  kind text not null check (kind in ('city','neighborhood','cep_range','radius','polygon')),
  city text,
  state text,
  neighborhood text,
  cep_start text check (cep_start is null or cep_start ~ '^[0-9]{8}$'),
  cep_end text check (cep_end is null or cep_end ~ '^[0-9]{8}$'),
  radius_km numeric(6,2) check (radius_km is null or radius_km > 0),
  polygon jsonb, -- [[lng,lat], ...]
  travel_fee_cents int not null default 0 check (travel_fee_cents between 0 and 100000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (
    (kind = 'city' and city is not null) or
    (kind = 'neighborhood' and neighborhood is not null and city is not null) or
    (kind = 'cep_range' and cep_start is not null and cep_end is not null and cep_end >= cep_start) or
    (kind = 'radius' and radius_km is not null) or
    (kind = 'polygon' and jsonb_typeof(polygon) = 'array' and jsonb_array_length(polygon) >= 3)
  )
);
create index store_areas_store_idx on public.store_service_areas (store_id) where active;

-- Dados bancários (acesso restrito: dono da loja + financeiro FlyBaterias)
create table public.store_bank_accounts (
  store_id uuid primary key references public.stores(id) on delete cascade,
  holder_name text not null,
  holder_document text not null check (holder_document ~ '^[0-9]{11}$|^[0-9]{14}$'),
  bank_code text,
  bank_name text not null,
  agency text not null,
  account text not null,
  account_type text not null default 'corrente' check (account_type in ('corrente','poupanca','pagamento')),
  pix_key text,
  pix_key_type text check (pix_key_type is null or pix_key_type in ('cpf','cnpj','email','telefone','aleatoria')),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
create trigger bank_touch before update on public.store_bank_accounts for each row execute function app.touch_updated_at();

create or replace function app.bank_audit() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app.audit('bank.' || lower(tg_op), 'store_bank_accounts', new.store_id::text, '{}'::jsonb);
  return new;
end $$;
create trigger bank_audit_trg after insert or update on public.store_bank_accounts for each row execute function app.bank_audit();

-- Documentos (arquivos ficam no Storage privado "store-documents")
create table public.store_documents (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  kind text not null check (kind in ('cnpj','contrato_social','documento_responsavel','comprovante_endereco','alvara','outro')),
  storage_path text not null,
  file_name text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  notes text,
  uploaded_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);
create index store_documents_store_idx on public.store_documents (store_id);

-- Entregadores (podem ou não ter login próprio)
create table public.delivery_drivers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid references public.profiles(id),
  name text not null,
  phone text,
  vehicle text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (store_id, user_id)
);

-- Convites de equipe (sem precisar de chave administrativa no servidor)
create table public.store_invitations (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  email text not null,
  role public.store_role not null check (role <> 'LOJISTA_OWNER'),
  driver_id uuid references public.delivery_drivers(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  status text not null default 'pending' check (status in ('pending','accepted','revoked')),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days'
);

create or replace function app.notify_store(p_store uuid, p_kind text, p_title text, p_body text, p_data jsonb default '{}'::jsonb,
  p_roles public.store_role[] default array['LOJISTA_OWNER','LOJISTA_GERENTE','LOJISTA_ATENDENTE']::public.store_role[]) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, store_id, kind, title, body, data)
  select m.user_id, p_store, p_kind, p_title, p_body, coalesce(p_data, '{}'::jsonb)
  from public.store_members m where m.store_id = p_store and m.active and m.role = any(p_roles);
$$;
