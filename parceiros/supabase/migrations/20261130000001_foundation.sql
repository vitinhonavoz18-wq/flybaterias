-- =====================================================================
-- FLYBATERIAS PARCEIROS — 0001 Fundação
-- Tipos, perfis, papéis da plataforma, configurações, auditoria e relógio.
-- Convenções:
--   * Dinheiro sempre em CENTAVOS inteiros (bigint/int), nunca float.
--   * Horários em UTC (timestamptz). A interface converte para America/Bahia.
--   * Schema "app" guarda funções internas (não expostas pela API do Supabase).
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role;

create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Tipos (enums)
-- ---------------------------------------------------------------------
create type public.platform_role as enum ('SUPER_ADMIN', 'ADMIN_OPERACIONAL', 'ATENDENTE_FLY', 'FINANCEIRO_FLY');
create type public.store_role as enum ('LOJISTA_OWNER', 'LOJISTA_GERENTE', 'LOJISTA_ATENDENTE', 'ENTREGADOR');
create type public.store_status as enum ('onboarding', 'pending_approval', 'changes_requested', 'approved', 'rejected', 'suspended', 'blocked');

-- ---------------------------------------------------------------------
-- Perfis (1 por usuário do Supabase Auth)
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  phone text,
  cpf text,
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Equipe interna da FlyBaterias. Permissões administrativas vêm SOMENTE daqui
-- (nunca de metadados editáveis pelo próprio usuário).
create table public.platform_staff (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  role public.platform_role not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id)
);

-- ---------------------------------------------------------------------
-- Configurações globais (linha única)
-- ---------------------------------------------------------------------
create table public.platform_settings (
  id boolean primary key default true check (id),
  cooldown_minutes int not null default 20 check (cooldown_minutes between 0 and 720),
  offer_timeout_seconds int not null default 60 check (offer_timeout_seconds between 15 and 900),
  offer_warning_seconds int not null default 15,
  allow_cooldown_bypass boolean not null default true,
  max_distribution_attempts int not null default 10 check (max_distribution_attempts between 1 and 100),
  default_min_margin_cents int not null default 3000 check (default_min_margin_cents >= 0),
  default_margin_fixed_cents int not null default 8000 check (default_margin_fixed_cents >= 0),
  default_margin_percent_bps int not null default 0 check (default_margin_percent_bps >= 0),
  payment_fee_bps int not null default 0 check (payment_fee_bps between 0 and 5000),
  tax_bps int not null default 0 check (tax_bps between 0 and 5000),
  timezone text not null default 'America/Bahia',
  enable_simulator boolean not null default false,
  allow_fake_clock boolean not null default false,
  quote_validity_hours int not null default 24,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);
insert into public.platform_settings default values;

-- ---------------------------------------------------------------------
-- Relógio do servidor. Em testes automatizados (allow_fake_clock = true)
-- é possível "avançar o tempo" com: set app.fake_now = '2026-01-01T14:21:00Z'.
-- Em produção a opção fica desligada e vale sempre o relógio do banco.
-- ---------------------------------------------------------------------
create or replace function app.now() returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare v text;
begin
  v := current_setting('app.fake_now', true);
  if v is not null and v <> '' then
    if (select s.allow_fake_clock from public.platform_settings s where s.id) then
      return v::timestamptz;
    end if;
  end if;
  return now();
end $$;

create or replace function app.settings() returns public.platform_settings
language sql stable security definer set search_path = '' as $$
  select * from public.platform_settings where id
$$;

-- ---------------------------------------------------------------------
-- Funções de permissão (usadas nas políticas RLS)
-- ---------------------------------------------------------------------
create or replace function app.is_staff(p_roles public.platform_role[] default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.platform_staff s
    where s.user_id = auth.uid() and s.active
      and (p_roles is null or s.role = any(p_roles) or s.role = 'SUPER_ADMIN')
  )
$$;

create or replace function app.is_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_staff s where s.user_id = auth.uid() and s.active and s.role = 'SUPER_ADMIN')
$$;

-- Atalhos de grupos de papéis
create or replace function app.is_ops() returns boolean language sql stable security definer set search_path = '' as $$
  select app.is_staff(array['ADMIN_OPERACIONAL']::public.platform_role[]) $$;
create or replace function app.is_sales() returns boolean language sql stable security definer set search_path = '' as $$
  select app.is_staff(array['ADMIN_OPERACIONAL','ATENDENTE_FLY']::public.platform_role[]) $$;
create or replace function app.is_finance() returns boolean language sql stable security definer set search_path = '' as $$
  select app.is_staff(array['FINANCEIRO_FLY']::public.platform_role[]) $$;

-- ---------------------------------------------------------------------
-- Auditoria (imutável)
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs (entity, entity_id);
create index audit_logs_created_idx on public.audit_logs (created_at desc);

create or replace function app.audit(p_action text, p_entity text, p_entity_id text, p_data jsonb default '{}'::jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_logs (actor_id, action, entity, entity_id, data) values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_data, '{}'::jsonb));
$$;

create or replace function app.forbid_mutation() returns trigger language plpgsql as $$
begin
  raise exception 'Registro imutável: % não permite %', tg_table_name, tg_op using errcode = 'P0001';
end $$;
create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function app.forbid_mutation();

-- updated_at automático
create or replace function app.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger profiles_touch before update on public.profiles for each row execute function app.touch_updated_at();

-- ---------------------------------------------------------------------
-- Criação automática do perfil quando alguém se cadastra
-- ---------------------------------------------------------------------
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name, phone, cpf)
  values (new.id, new.email,
          left(coalesce(new.raw_user_meta_data->>'full_name', ''), 160),
          left(coalesce(new.raw_user_meta_data->>'phone', ''), 32),
          nullif(left(regexp_replace(coalesce(new.raw_user_meta_data->>'cpf', ''), '\D', '', 'g'), 11), ''))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function app.handle_new_user();

-- Concede papel interno (executar no SQL Editor do Supabase pelo dono do projeto).
create or replace function app.grant_platform_role(p_email text, p_role public.platform_role) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from public.profiles where lower(email) = lower(p_email);
  if v_id is null then raise exception 'Usuário % não encontrado. Ele precisa criar a conta primeiro.', p_email; end if;
  insert into public.platform_staff (user_id, role) values (v_id, p_role)
  on conflict (user_id) do update set role = excluded.role, active = true;
  perform app.audit('staff.grant', 'platform_staff', v_id::text, jsonb_build_object('role', p_role));
end $$;
revoke all on function app.grant_platform_role(text, public.platform_role) from public, authenticated;

-- ---------------------------------------------------------------------
-- Notificações (uma linha por usuário destinatário)
-- ---------------------------------------------------------------------
create table public.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  store_id uuid,
  kind text not null,
  title text not null,
  body text not null default '',
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create or replace function app.notify_staff(p_roles public.platform_role[], p_kind text, p_title text, p_body text, p_data jsonb default '{}'::jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, kind, title, body, data)
  select s.user_id, p_kind, p_title, p_body, coalesce(p_data, '{}'::jsonb)
  from public.platform_staff s
  where s.active and (s.role = any(p_roles) or s.role = 'SUPER_ADMIN');
$$;

-- Fila persistente de tarefas / outbox para integrações (n8n, WhatsApp, webhooks).
create table public.background_jobs (
  id bigint generated always as identity primary key,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued','running','done','failed','dead')),
  run_at timestamptz not null default now(),
  attempts int not null default 0,
  max_attempts int not null default 8,
  last_error text,
  locked_at timestamptz,
  dedupe_key text unique,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index background_jobs_ready_idx on public.background_jobs (run_at) where status = 'queued';

create or replace function app.enqueue(p_kind text, p_payload jsonb, p_dedupe text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.background_jobs (kind, payload, dedupe_key) values (p_kind, p_payload, p_dedupe)
  on conflict (dedupe_key) do nothing;
$$;
