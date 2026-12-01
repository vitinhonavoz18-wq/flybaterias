-- =====================================================================
-- 0012 Central de automações: eventos (outbox), entregas ao n8n com ticket
-- de uso único, configurações dinâmicas, registro de automações, alertas.
-- Somente aditiva. Regras críticas (motor, estoque, financeiro) NÃO mudam.
-- =====================================================================

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Configurações dinâmicas (com histórico e validação)
-- ---------------------------------------------------------------------
create table public.automation_settings (
  key text primary key,
  value jsonb not null,
  description text not null default '',
  updated_by uuid references public.profiles(id),
  updated_at timestamptz not null default now()
);
create table public.automation_settings_history (
  id bigint generated always as identity primary key,
  key text not null,
  old_value jsonb,
  new_value jsonb not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);

insert into public.automation_settings (key, value, description) values
 ('n8n', '{"enabled": false, "webhook_url": "https://conectfly-n8n.lnuwza.easypanel.host/webhook/flyb-core-dispatcher", "batch_size": 50, "lease_seconds": 300}', 'Entrega de eventos ao n8n (FB-CORE-001)'),
 ('retry', '{"max_attempts": 6, "base_seconds": 30, "max_seconds": 3600}', 'Novas tentativas com intervalo progressivo'),
 ('delays', '{"enabled": true, "accept_minutes": 3, "preparing_minutes": 25, "transit_minutes": 60, "on_site_minutes": 20, "installing_minutes": 45}', 'Limites de atraso por etapa (nível 1 = loja; 1,5× = gestor; 2× = FlyBaterias)'),
 ('reports', '{"daily_enabled": true, "daily_hour": 8, "weekly_enabled": true, "weekly_dow": 1, "monthly_enabled": true, "timezone": "America/Bahia"}', 'Relatórios automáticos'),
 ('partners', '{"inactive_offline_days": 3, "stale_catalog_days": 15, "high_reject_rate": 0.5, "reminder_interval_hours": 24, "cooldown_end_notice": false}', 'Acompanhamento dos parceiros'),
 ('followup', '{"enabled": false, "steps_minutes": [15, 120, 1440], "start_hour": 8, "end_hour": 20}', 'Follow-up de orçamentos (exige canal externo e consentimento)'),
 ('postsale', '{"enabled": false, "after_hours": 48}', 'Pós-venda (exige canal externo e consentimento)'),
 ('channels', '{"whatsapp": {"enabled": false, "provider": null}, "email": {"enabled": false}, "admin_emails": []}', 'Canais externos de notificação'),
 ('payouts', '{"periodicity": "semanal", "weekday": 1}', 'Preparação de lotes de repasse (somente proposta; pagamento é manual)'),
 ('ai', '{"enabled": true, "daily_limit_per_store": 20, "daily_limit_admin": 60, "max_answer_tokens": 450}', 'Assistentes de IA (limites de consumo)'),
 ('marketing', '{"conversion_name": "Venda FlyBaterias", "currency": "BRL"}', 'Conversões offline (Google Ads)');

create or replace function app.setting(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select value from public.automation_settings where key = p_key), '{}'::jsonb)
$$;

create or replace function app.validate_setting(p_key text, v jsonb) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(v) <> 'object' then raise exception 'Configuração deve ser um objeto JSON.'; end if;
  if p_key = 'n8n' then
    if coalesce(v->>'webhook_url', '') !~ '^https://[a-z0-9.-]+(/[A-Za-z0-9._/-]*)?$' then raise exception 'webhook_url deve ser HTTPS.'; end if;
    if coalesce((v->>'batch_size')::int, 0) not between 1 and 200 then raise exception 'batch_size entre 1 e 200.'; end if;
    if coalesce((v->>'lease_seconds')::int, 0) not between 60 and 1800 then raise exception 'lease_seconds entre 60 e 1800.'; end if;
  elsif p_key = 'retry' then
    if coalesce((v->>'max_attempts')::int, 0) not between 1 and 20 then raise exception 'max_attempts entre 1 e 20.'; end if;
    if coalesce((v->>'base_seconds')::int, 0) not between 5 and 3600 then raise exception 'base_seconds entre 5 e 3600.'; end if;
  elsif p_key = 'delays' then
    if exists (select 1 from jsonb_each(v) e where e.key like '%_minutes' and coalesce((e.value)::text::int, 0) not between 1 and 1440) then
      raise exception 'Limites de atraso entre 1 e 1440 minutos.'; end if;
  elsif p_key = 'reports' then
    if coalesce((v->>'daily_hour')::int, -1) not between 0 and 23 then raise exception 'daily_hour entre 0 e 23.'; end if;
  elsif p_key = 'ai' then
    if coalesce((v->>'daily_limit_per_store')::int, -1) not between 0 and 500 then raise exception 'Limite diário por loja entre 0 e 500.'; end if;
    if coalesce((v->>'daily_limit_admin')::int, -1) not between 0 and 2000 then raise exception 'Limite diário admin entre 0 e 2000.'; end if;
  elsif p_key = 'payouts' then
    if coalesce(v->>'periodicity', '') not in ('diaria','semanal','quinzenal','mensal') then raise exception 'Periodicidade inválida.'; end if;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Registro das automações (exibido na Central de Automações)
-- ---------------------------------------------------------------------
create table public.automation_workflows (
  code text primary key,
  name text not null,
  category text not null,
  description text not null,
  trigger_desc text not null,
  engine text not null check (engine in ('postgres','n8n','app','postgres+n8n')),
  criticality text not null check (criticality in ('critica','alta','media','baixa')),
  status text not null default 'ativo' check (status in ('ativo','pausado','bloqueado','aguardando_canal')),
  blocked_reason text,
  n8n_workflow_id text,
  schedule text,
  last_run_at timestamptz,
  last_status text,
  last_error text,
  runs_total bigint not null default 0,
  runs_failed bigint not null default 0,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Eventos (Transactional Outbox)
-- ---------------------------------------------------------------------
create table public.automation_events (
  id bigint generated always as identity primary key,
  event_type text not null,
  event_version int not null default 1,
  correlation_id uuid not null default gen_random_uuid(),
  aggregate_id text,
  store_id uuid,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','delivering','processed','skipped','failed','dead')),
  attempts int not null default 0,
  max_attempts int not null default 6,
  next_attempt_at timestamptz not null default now(),
  delivery_id uuid,
  processed_at timestamptz,
  last_error text,
  idempotency_key text unique,
  created_at timestamptz not null default now()
);
create index automation_events_ready_idx on public.automation_events (next_attempt_at, id) where status = 'pending';
create index automation_events_type_idx on public.automation_events (event_type, created_at desc);
create index automation_events_store_idx on public.automation_events (store_id, created_at desc);

create table public.automation_deliveries (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null,
  event_ids bigint[] not null,
  status text not null default 'sent' check (status in ('sent','opened','completed','expired')),
  http_request_id bigint,
  lease_until timestamptz not null,
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  completed_at timestamptz
);

create table public.automation_runs (
  id bigint generated always as identity primary key,
  workflow_code text not null,
  event_id bigint,
  delivery_id uuid,
  correlation_id uuid,
  status text not null check (status in ('success','error','skipped')),
  duration_ms int,
  detail text,
  execution_ref text,
  created_at timestamptz not null default now()
);
create index automation_runs_wf_idx on public.automation_runs (workflow_code, created_at desc);

-- Fila de intervenção (alertas operacionais deduplicados e falhas definitivas)
create table public.automation_alerts (
  id bigint generated always as identity primary key,
  dedupe_key text unique not null,
  kind text not null,
  severity text not null default 'media' check (severity in ('critica','alta','media','baixa')),
  store_id uuid,
  order_id uuid,
  title text not null,
  body text not null default '',
  data jsonb not null default '{}'::jsonb,
  status text not null default 'aberto' check (status in ('aberto','resolvido')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid
);
create index automation_alerts_open_idx on public.automation_alerts (created_at desc) where status = 'aberto';

-- Erros reportados pelo n8n (endpoint público com limite de taxa; dados sanitizados)
create table public.automation_n8n_errors (
  id bigint generated always as identity primary key,
  workflow text, node text, message text, execution_id text,
  created_at timestamptz not null default now()
);

-- Assistentes de IA: tickets de uso único (sem segredo fixo no n8n)
create table public.assistant_tickets (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null,
  kind text not null check (kind in ('lojista','admin')),
  user_id uuid not null references public.profiles(id) on delete cascade,
  store_id uuid,
  question text not null,
  answer text,
  status text not null default 'aberto' check (status in ('aberto','respondido','erro','expirado')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index assistant_tickets_quota_idx on public.assistant_tickets (user_id, created_at);

-- Consentimento de contato e atribuição de marketing
alter table public.customers add column if not exists whatsapp_optin boolean not null default false;
alter table public.customers add column if not exists marketing_optin boolean not null default false;
alter table public.customers add column if not exists opted_out_at timestamptz;
alter table public.leads add column if not exists gbraid text;
alter table public.leads add column if not exists wbraid text;
alter table public.leads add column if not exists landing_page text;

create table public.marketing_conversions (
  id bigint generated always as identity primary key,
  order_id uuid not null unique references public.orders(id),
  gclid text, gbraid text, wbraid text,
  conversion_name text not null,
  conversion_time timestamptz not null,
  value_cents int not null,
  currency text not null default 'BRL',
  status text not null default 'pendente' check (status in ('pendente','exportada','cancelada')),
  exported_at timestamptz,
  created_at timestamptz not null default now()
);

-- RLS: tudo fechado; leitura só pela equipe (via RPCs security definer)
alter table public.automation_settings enable row level security;
alter table public.automation_settings_history enable row level security;
alter table public.automation_workflows enable row level security;
alter table public.automation_events enable row level security;
alter table public.automation_deliveries enable row level security;
alter table public.automation_runs enable row level security;
alter table public.automation_alerts enable row level security;
alter table public.automation_n8n_errors enable row level security;
alter table public.assistant_tickets enable row level security;
alter table public.marketing_conversions enable row level security;
create policy automation_settings_staff on public.automation_settings for select to authenticated using (app.is_staff());
create policy automation_workflows_staff on public.automation_workflows for select to authenticated using (app.is_staff());
create policy automation_alerts_staff on public.automation_alerts for select to authenticated using (app.is_staff());
create policy automation_runs_staff on public.automation_runs for select to authenticated using (app.is_staff());
create policy automation_events_staff on public.automation_events for select to authenticated using (app.is_staff(array['ADMIN_OPERACIONAL']::public.platform_role[]));
create policy assistant_tickets_own on public.assistant_tickets for select to authenticated using (user_id = auth.uid());
create policy marketing_conversions_staff on public.marketing_conversions for select to authenticated using (app.is_staff(array['FINANCEIRO_FLY','ATENDENTE_FLY']::public.platform_role[]));
revoke insert, update, delete on public.automation_settings, public.automation_settings_history, public.automation_workflows, public.automation_events,
  public.automation_deliveries, public.automation_runs, public.automation_alerts, public.automation_n8n_errors, public.assistant_tickets,
  public.marketing_conversions from anon, authenticated;
revoke all on public.automation_deliveries, public.automation_n8n_errors, public.automation_settings_history from anon, authenticated;
revoke select on public.automation_settings, public.automation_workflows, public.automation_events, public.automation_runs, public.automation_alerts,
  public.assistant_tickets, public.marketing_conversions from anon;

-- ---------------------------------------------------------------------
-- Emissão de eventos e alertas
-- ---------------------------------------------------------------------
create or replace function app.emit(p_type text, p_aggregate text, p_store uuid, p_payload jsonb, p_idem text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.automation_events (event_type, aggregate_id, store_id, payload, idempotency_key, max_attempts)
  values (p_type, p_aggregate, p_store, coalesce(p_payload, '{}'::jsonb), p_idem, coalesce((app.setting('retry')->>'max_attempts')::int, 6))
  on conflict (idempotency_key) do nothing;
exception when others then
  -- Nunca bloquear a operação de negócio por causa da automação
  raise warning 'automation emit failed: % %', p_type, sqlerrm;
end $$;

create or replace function app.raise_alert(p_key text, p_kind text, p_severity text, p_title text, p_body text,
  p_store uuid default null, p_order uuid default null, p_data jsonb default '{}'::jsonb, p_notify boolean default true) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  insert into public.automation_alerts (dedupe_key, kind, severity, title, body, store_id, order_id, data)
  values (p_key, p_kind, p_severity, p_title, p_body, p_store, p_order, coalesce(p_data, '{}'::jsonb))
  on conflict (dedupe_key) do nothing returning id into v_id;
  if v_id is null then return false; end if;
  if p_notify then
    perform app.notify_staff(case when p_kind like 'fin%' then array['FINANCEIRO_FLY']::public.platform_role[] else array['ADMIN_OPERACIONAL']::public.platform_role[] end,
      'automacao_' || p_kind, p_title, p_body, jsonb_build_object('alert_id', v_id, 'order_id', p_order, 'store_id', p_store));
  end if;
  return true;
end $$;

create or replace function app.mark_run(p_code text, p_status text, p_detail text default null, p_event bigint default null, p_delivery uuid default null, p_ms int default null, p_ref text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.automation_runs (workflow_code, status, detail, event_id, delivery_id, duration_ms, execution_ref)
  values (p_code, p_status, left(p_detail, 500), p_event, p_delivery, p_ms, left(p_ref, 120));
  update public.automation_workflows set last_run_at = now(), last_status = p_status,
    last_error = case when p_status = 'error' then left(p_detail, 500) else last_error end,
    runs_total = runs_total + 1, runs_failed = runs_failed + (p_status = 'error')::int, updated_at = now()
  where code = p_code;
end $$;

-- ---------------------------------------------------------------------
-- Gatilhos de eventos de negócio (mesma transação da alteração)
-- ---------------------------------------------------------------------
create or replace function app.trg_order_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_type text; v_battery text;
begin
  select coalesce(br.name || ' ', '') || b.model into v_battery from public.batteries b left join public.brands br on br.id = b.brand_id where b.id = new.battery_id;
  if tg_op = 'INSERT' then
    perform app.emit('order.created', new.id::text, null, jsonb_build_object('order_id', new.id, 'number', new.number, 'battery', v_battery,
      'city', new.city, 'neighborhood', new.neighborhood, 'source', new.source, 'is_demo', new.is_demo), 'order.created:' || new.id);
    return new;
  end if;
  if new.status is not distinct from old.status then return new; end if;
  v_type := case new.status::text
    when 'aceito' then 'order.accepted' when 'em_preparacao' then 'order.preparing' when 'em_deslocamento' then 'order.in_transit'
    when 'no_local' then 'order.arrived' when 'em_instalacao' then 'order.installing' when 'finalizado' then 'order.completed'
    when 'cancelado' then 'order.cancelled' when 'intervencao_manual' then 'order.no_supplier' else null end;
  if v_type is not null then
    perform app.emit(v_type, new.id::text, new.store_id, jsonb_build_object('order_id', new.id, 'number', new.number, 'battery', v_battery,
      'city', new.city, 'neighborhood', new.neighborhood, 'from', old.status, 'to', new.status, 'service_mode', new.service_mode,
      'eta_at', new.eta_at, 'cancel_reason', new.cancel_reason, 'is_demo', new.is_demo),
      v_type || ':' || new.id || ':' || new.distribution_attempts);
  end if;
  if new.status = 'intervencao_manual' then
    perform app.raise_alert('no_supplier:' || new.id || ':' || new.distribution_attempts, 'pedido_sem_fornecedor', 'alta',
      'Pedido #' || new.number || ' sem fornecedor elegível',
      'Nenhuma loja elegível. Veja os motivos no monitor de distribuição e atenda manualmente.', null, new.id, '{}'::jsonb, false);
  end if;
  if new.status = 'finalizado' then
    -- Conversão de marketing (somente venda concluída, com identificador de clique)
    insert into public.marketing_conversions (order_id, gclid, gbraid, wbraid, conversion_name, conversion_time, value_cents, currency)
    select new.id, coalesce(new.gclid, l.gclid), l.gbraid, l.wbraid,
           coalesce(app.setting('marketing')->>'conversion_name', 'Venda FlyBaterias'), coalesce(new.completed_at, now()),
           f.sale_price_cents, coalesce(app.setting('marketing')->>'currency', 'BRL')
    from public.order_financials f left join public.leads l on l.id = new.lead_id
    where f.order_id = new.id and coalesce(new.gclid, l.gclid, l.gbraid, l.wbraid) is not null and not new.is_demo
    on conflict (order_id) do nothing;
  elsif new.status = 'cancelado' then
    update public.marketing_conversions set status = 'cancelada' where order_id = new.id and status = 'pendente';
  end if;
  return new;
exception when others then
  raise warning 'trg_order_events: %', sqlerrm; return new;
end $$;
create trigger orders_automation_events after insert or update of status on public.orders
  for each row execute function app.trg_order_events();

create or replace function app.trg_offer_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_battery text;
begin
  select * into o from public.orders where id = new.order_id;
  select coalesce(br.name || ' ', '') || b.model || ' ' || b.ampere_hours || 'Ah' into v_battery
    from public.batteries b left join public.brands br on br.id = b.brand_id where b.id = o.battery_id;
  if tg_op = 'INSERT' then
    -- Sem dados do consumidor: a loja só recebe nome/telefone/endereço depois de aceitar.
    perform app.emit('order.offer_created', new.order_id::text, new.store_id, jsonb_build_object('offer_id', new.id, 'order_number', o.number,
      'battery', v_battery, 'city', o.city, 'neighborhood', o.neighborhood, 'payout_cents', new.payout_cents + coalesce(new.travel_fee_cents, 0),
      'expires_at', new.expires_at, 'attempt', new.attempt_no, 'is_demo', o.is_demo), 'offer.created:' || new.id);
  elsif new.status is distinct from old.status and new.status in ('rejected','expired') then
    perform app.emit('order.offer_' || new.status, new.order_id::text, new.store_id, jsonb_build_object('offer_id', new.id, 'order_number', o.number,
      'reason', new.response_reason, 'attempt', new.attempt_no, 'is_demo', o.is_demo), 'offer.' || new.status || ':' || new.id);
  end if;
  return new;
exception when others then raise warning 'trg_offer_events: %', sqlerrm; return new;
end $$;
create trigger order_offers_automation_events after insert or update of status on public.order_offers
  for each row execute function app.trg_offer_events();

create or replace function app.trg_store_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_type text;
begin
  if new.status is distinct from old.status then
    v_type := case new.status::text when 'pending_approval' then 'partner.registered' when 'approved' then 'partner.approved'
      when 'rejected' then 'partner.rejected' when 'suspended' then 'partner.suspended' when 'blocked' then 'partner.suspended'
      when 'changes_requested' then 'partner.changes_requested' else null end;
    if v_type is not null then
      perform app.emit(v_type, new.id::text, new.id, jsonb_build_object('store_id', new.id, 'trade_name', new.trade_name, 'city', new.city,
        'reason', new.status_reason, 'is_demo', new.is_demo), v_type || ':' || new.id || ':' || extract(epoch from now())::bigint);
    end if;
    if new.status = 'pending_approval' then
      perform app.raise_alert('partner_review:' || new.id || ':' || coalesce(new.submitted_at, now())::date, 'parceiro_em_analise', 'media',
        'Cadastro para analisar: ' || new.trade_name, 'Nova loja enviou o cadastro completo.', new.id, null, '{}'::jsonb, false);
    end if;
  end if;
  if new.is_online is distinct from old.is_online then
    perform app.emit(case when new.is_online then 'partner.online' else 'partner.offline' end, new.id::text, new.id,
      jsonb_build_object('store_id', new.id, 'is_demo', new.is_demo), null);
  end if;
  return new;
exception when others then raise warning 'trg_store_events: %', sqlerrm; return new;
end $$;
create trigger stores_automation_events after update of status, is_online on public.stores
  for each row execute function app.trg_store_events();

create or replace function app.trg_stock_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_new int := new.stock_qty - new.reserved_qty; v_old int := old.stock_qty - old.reserved_qty; v_battery text; v_store text;
begin
  if not new.active then return new; end if;
  select coalesce(br.name || ' ', '') || b.model, b.sku into v_battery, v_store from public.batteries b left join public.brands br on br.id = b.brand_id where b.id = new.battery_id;
  if v_new <= 0 and v_old > 0 then
    perform app.emit('inventory.out_of_stock', new.id::text, new.store_id, jsonb_build_object('store_product_id', new.id, 'battery', v_battery, 'sku', v_store, 'available', v_new), null);
    perform app.notify_store(new.store_id, 'estoque_zerado', 'Sem estoque: ' || v_battery,
      'Este produto não receberá novas ofertas até você atualizar o estoque.', jsonb_build_object('store_product_id', new.id, 'link', '/painel/catalogo/estoque'),
      array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[]);
  elsif v_new > 0 and v_new <= new.low_stock_threshold and v_old > new.low_stock_threshold then
    perform app.emit('inventory.low', new.id::text, new.store_id, jsonb_build_object('store_product_id', new.id, 'battery', v_battery, 'sku', v_store, 'available', v_new, 'threshold', new.low_stock_threshold), null);
    -- (o aviso interno de estoque baixo já existe em app.store_products_history)
  end if;
  if new.payout_cents is distinct from old.payout_cents then
    perform app.emit('product.price_updated', new.id::text, new.store_id, jsonb_build_object('store_product_id', new.id, 'sku', v_store, 'old_cents', old.payout_cents, 'new_cents', new.payout_cents), null);
  end if;
  return new;
exception when others then raise warning 'trg_stock_events: %', sqlerrm; return new;
end $$;
create trigger store_products_automation_events after update of stock_qty, reserved_qty, payout_cents on public.store_products
  for each row execute function app.trg_stock_events();

create or replace function app.trg_misc_events() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'leads' and tg_op = 'INSERT' then
    perform app.emit('lead.created', new.id::text, null, jsonb_build_object('lead_id', new.id, 'source', new.source, 'has_gclid', (to_jsonb(new)->>'gclid') is not null, 'is_demo', new.is_demo), 'lead.created:' || new.id);
  elsif tg_table_name = 'quotes' and tg_op = 'INSERT' then
    perform app.emit('quote.created', new.id::text, null, jsonb_build_object('quote_id', new.id, 'number', new.number, 'valid_until', new.valid_until, 'lead_id', new.lead_id), 'quote.created:' || new.id);
  elsif tg_table_name = 'payments' and (tg_op = 'INSERT' or new.status is distinct from old.status) and new.status in ('confirmed','failed') then
    perform app.emit('payment.' || new.status, new.order_id::text, null, jsonb_build_object('payment_id', new.id, 'order_id', new.order_id, 'amount_cents', new.amount_cents, 'method', new.method), 'payment.' || new.status || ':' || new.id);
  elsif tg_table_name = 'payouts' and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    perform app.emit(case when new.status = 'realizado' then 'payout.completed' else 'payout.created' end, new.id::text, new.store_id,
      jsonb_build_object('payout_id', new.id, 'number', new.number, 'amount_cents', new.amount_cents, 'scheduled_for', new.scheduled_for, 'status', new.status),
      'payout.' || new.status || ':' || new.id);
  elsif tg_table_name = 'incidents' and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    perform app.emit(case when new.kind = 'garantia' then 'warranty.' else 'incident.' end || case when tg_op = 'INSERT' then 'requested' else new.status end,
      new.id::text, new.store_id, jsonb_build_object('incident_id', new.id, 'number', new.number, 'kind', new.kind, 'status', new.status, 'order_id', new.order_id),
      'incident.' || new.id || ':' || new.status);
  end if;
  return new;
exception when others then raise warning 'trg_misc_events: %', sqlerrm; return new;
end $$;
create trigger leads_automation_events after insert on public.leads for each row execute function app.trg_misc_events();
create trigger quotes_automation_events after insert on public.quotes for each row execute function app.trg_misc_events();
create trigger payments_automation_events after insert or update of status on public.payments for each row execute function app.trg_misc_events();
create trigger payouts_automation_events after insert or update of status on public.payouts for each row execute function app.trg_misc_events();
create trigger incidents_automation_events after insert or update of status on public.incidents for each row execute function app.trg_misc_events();

revoke execute on function app.setting(text), app.validate_setting(text, jsonb), app.emit(text, text, uuid, jsonb, text),
  app.raise_alert(text, text, text, text, text, uuid, uuid, jsonb, boolean), app.mark_run(text, text, text, bigint, uuid, int, text),
  app.trg_order_events(), app.trg_offer_events(), app.trg_store_events(), app.trg_stock_events(), app.trg_misc_events() from public, anon, authenticated;
