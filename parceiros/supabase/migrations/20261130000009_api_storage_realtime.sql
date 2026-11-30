-- =====================================================================
-- 0009 API pública (site comercial), Storage privado, Realtime, agendador, LGPD
-- =====================================================================

-- ---------------------------------------------------------------------
-- Clientes da API (ex.: site flybaterias.conectfly.com.br, n8n)
-- A chave é mostrada UMA vez; guardamos apenas o hash SHA-256.
-- ---------------------------------------------------------------------
create table public.api_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  key_prefix text not null,
  key_hash text not null unique,
  scopes text[] not null default array['catalog:read','availability:check','leads:write','quotes:write'],
  rate_limit_per_minute int not null default 60 check (rate_limit_per_minute between 1 and 10000),
  active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create table public.api_rate_limits (
  client_id uuid not null references public.api_clients(id) on delete cascade,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (client_id, window_start)
);
create table public.api_idempotency (
  client_id uuid not null references public.api_clients(id) on delete cascade,
  key text not null,
  action text not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (client_id, key)
);
alter table public.api_clients enable row level security;
alter table public.api_rate_limits enable row level security;
alter table public.api_idempotency enable row level security;
revoke all on public.api_clients, public.api_rate_limits, public.api_idempotency from anon, authenticated;
grant select on public.api_clients to authenticated;
create policy api_clients_admin on public.api_clients for select to authenticated using (app.is_super_admin());

create or replace function public.create_api_client(p_name text, p_scopes text[], p_rate int default 60) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_key text; v_id uuid;
begin
  if not app.is_super_admin() then raise exception 'Somente Super Admin.' using errcode = '42501'; end if;
  v_key := 'fbp_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.api_clients (name, key_prefix, key_hash, scopes, rate_limit_per_minute, created_by)
    values (p_name, left(v_key, 10), encode(extensions.digest(v_key, 'sha256'), 'hex'), p_scopes, p_rate, auth.uid()) returning id into v_id;
  perform app.audit('api.client_create', 'api_clients', v_id::text, jsonb_build_object('name', p_name, 'scopes', p_scopes));
  return jsonb_build_object('id', v_id, 'api_key', v_key, 'warning', 'Guarde esta chave agora. Ela não será exibida novamente.');
end $$;

create or replace function public.revoke_api_client(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_super_admin() then raise exception 'Somente Super Admin.' using errcode = '42501'; end if;
  update public.api_clients set active = false where id = p_id;
  perform app.audit('api.client_revoke', 'api_clients', p_id::text);
end $$;

create or replace function app.api_auth(p_key text, p_scope text) returns public.api_clients
language plpgsql security definer set search_path = '' as $$
declare c public.api_clients; v_window timestamptz := date_trunc('minute', now()); v_hits int;
begin
  select * into c from public.api_clients where key_hash = encode(extensions.digest(coalesce(p_key,''), 'sha256'), 'hex') and active;
  if not found then raise exception 'unauthorized' using errcode = '28000'; end if;
  if not (p_scope = any(c.scopes)) then raise exception 'forbidden_scope' using errcode = '42501'; end if;
  insert into public.api_rate_limits (client_id, window_start, hits) values (c.id, v_window, 1)
    on conflict (client_id, window_start) do update set hits = public.api_rate_limits.hits + 1 returning hits into v_hits;
  if v_hits > c.rate_limit_per_minute then raise exception 'rate_limited' using errcode = '54000'; end if;
  update public.api_clients set last_used_at = now() where id = c.id and (last_used_at is null or last_used_at < now() - interval '1 minute');
  return c;
end $$;

-- Ponto único de entrada da API v1. NUNCA revela lojas, repasses, estoques individuais ou margens.
create or replace function public.api_v1(p_key text, p_action text, p_payload jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.api_clients; v_scope text; v_res jsonb; v_idem text := p_payload->>'idempotency_key'; v_prev jsonb;
  v_best int; v_eta int; v_pb jsonb; v_id uuid; o public.orders;
begin
  v_scope := case p_action
    when 'vehicles.list' then 'catalog:read' when 'batteries.list' then 'catalog:read'
    when 'availability.check' then 'availability:check' when 'leads.create' then 'leads:write'
    when 'quotes.create' then 'quotes:write' when 'orders.create' then 'orders:write' when 'orders.get' then 'orders:read'
    when 'payments.webhook' then 'payments:write' when 'system.tick' then 'system:tick' end;
  if v_scope is null then raise exception 'unknown_action' using errcode = '22023'; end if;
  c := app.api_auth(p_key, v_scope);

  if v_idem is not null then
    select response into v_prev from public.api_idempotency where client_id = c.id and key = v_idem;
    if v_prev is not null then return v_prev || jsonb_build_object('idempotent_replay', true); end if;
  end if;

  if p_action = 'vehicles.list' then
    v_res := jsonb_build_object('data', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'make', v.make, 'model', v.model, 'year_start', v.year_start,
        'year_end', v.year_end, 'version', v.version, 'engine', v.engine, 'start_stop', v.start_stop) order by v.make, v.model, v.year_start)
      from (select * from public.vehicles v
            where not v.is_demo and (p_payload->>'make' is null or app.norm(v.make) = app.norm(p_payload->>'make'))
              and (p_payload->>'model' is null or app.norm(v.model) like '%' || app.norm(p_payload->>'model') || '%')
              and (p_payload->>'year' is null or (p_payload->>'year')::int between v.year_start and coalesce(v.year_end, 2100))
            limit 200) v), '[]'::jsonb));

  elsif p_action = 'batteries.list' then
    v_res := jsonb_build_object('data', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'brand', br.name, 'model', b.model, 'sku', b.sku,
        'ampere_hours', b.ampere_hours, 'voltage', b.voltage, 'cca', b.cca, 'technology', b.technology, 'polarity', b.polarity,
        'warranty_months', b.warranty_months, 'category', cat.slug, 'images', b.images) order by br.name, b.ampere_hours)
      from public.batteries b join public.brands br on br.id = b.brand_id join public.battery_categories cat on cat.id = b.category_id
      where b.active and b.review_status = 'reviewed' and not b.is_demo
        and (p_payload->>'vehicle_id' is null or exists (select 1 from public.vehicle_battery_applications a where a.battery_id = b.id and a.vehicle_id = (p_payload->>'vehicle_id')::uuid and a.verified))
        and (p_payload->>'technology' is null or b.technology::text = p_payload->>'technology')), '[]'::jsonb));

  elsif p_action = 'availability.check' then
    select min(e.total_cost_cents), min(e.eta_minutes) into v_best, v_eta
      from app.evaluate_stores((p_payload->>'battery_id')::uuid, coalesce((p_payload->>'quantity')::int,1), (p_payload->>'lat')::double precision,
        (p_payload->>'lng')::double precision, p_payload->>'cep', p_payload->>'neighborhood', coalesce(p_payload->>'city','Salvador'), 999999999, null) e
      where e.eligible or e.cooldown_only;
    if v_best is not null then v_pb := app.price_breakdown((p_payload->>'battery_id')::uuid, coalesce(p_payload->>'city','Salvador'), v_best, null); end if;
    v_res := jsonb_build_object('available', v_best is not null,
      'price_cents', (v_pb->>'sale_price_cents')::int,
      'estimated_minutes', v_eta,
      'message', case when v_best is null then 'Consulte nossa equipe pelo WhatsApp.' else 'Disponível para sua região.' end);

  elsif p_action = 'leads.create' then
    if coalesce(trim(p_payload->>'name'),'') = '' then raise exception 'invalid_payload: name' using errcode = '22023'; end if;
    insert into public.leads (name, phone, source, vehicle_text, neighborhood, notes, utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid, external_ref)
      values (left(p_payload->>'name', 120), left(p_payload->>'phone', 32), coalesce(p_payload->>'source','site'), left(p_payload->>'vehicle', 200),
        left(p_payload->>'neighborhood', 120), left(p_payload->>'notes', 1000), p_payload->>'utm_source', p_payload->>'utm_medium', p_payload->>'utm_campaign',
        p_payload->>'utm_term', p_payload->>'utm_content', p_payload->>'gclid', p_payload->>'external_ref')
      returning id into v_id;
    perform app.notify_staff(array['ATENDENTE_FLY','ADMIN_OPERACIONAL']::public.platform_role[], 'novo_lead', 'Novo lead pelo site', left(p_payload->>'name', 120), jsonb_build_object('lead_id', v_id));
    v_res := jsonb_build_object('lead_id', v_id);

  elsif p_action = 'quotes.create' then
    select min(e.total_cost_cents) into v_best from app.evaluate_stores((p_payload->>'battery_id')::uuid, 1, (p_payload->>'lat')::double precision,
        (p_payload->>'lng')::double precision, p_payload->>'cep', p_payload->>'neighborhood', coalesce(p_payload->>'city','Salvador'), 999999999, null) e
      where e.eligible or e.cooldown_only;
    if v_best is null then
      v_res := jsonb_build_object('available', false, 'message', 'Sem disponibilidade automática. Nossa equipe vai atender pelo WhatsApp.');
    else
      v_pb := app.price_breakdown((p_payload->>'battery_id')::uuid, coalesce(p_payload->>'city','Salvador'), v_best, null);
      insert into public.quotes (lead_id, battery_id, sale_price_cents, reference_cost_cents, status, valid_until, vehicle)
        values ((p_payload->>'lead_id')::uuid, (p_payload->>'battery_id')::uuid, (v_pb->>'sale_price_cents')::int, v_best, 'sent',
                now() + make_interval(hours => (app.settings()).quote_validity_hours), coalesce(p_payload->'vehicle', '{}'::jsonb))
        returning id into v_id;
      v_res := jsonb_build_object('available', true, 'quote_id', v_id, 'price_cents', (v_pb->>'sale_price_cents')::int,
        'valid_until', now() + make_interval(hours => (app.settings()).quote_validity_hours));
    end if;

  elsif p_action = 'orders.create' then
    if v_idem is null then raise exception 'idempotency_key_required' using errcode = '22023'; end if;
    v_res := app.create_order_internal(p_payload || jsonb_build_object('idempotency_key', 'api:' || c.id || ':' || v_idem), 'api');
    v_res := jsonb_build_object('order_id', v_res->>'order_id', 'number', (v_res->>'number')::bigint, 'status', 'recebido');

  elsif p_action = 'orders.get' then
    select * into o from public.orders where id = (p_payload->>'order_id')::uuid and source = 'api';
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    v_res := jsonb_build_object('order_id', o.id, 'number', o.number,
      'status', case when o.status in ('aguardando_distribuicao','aguardando_aceite','intervencao_manual') then 'em_processamento' else o.status::text end,
      'eta_at', o.eta_at, 'updated_at', o.updated_at);

  elsif p_action = 'system.tick' then
    v_res := app.tick();

  elsif p_action = 'payments.webhook' then
    v_id := app.record_payment((p_payload->>'order_id')::uuid, (p_payload->>'amount_cents')::int, coalesce(p_payload->>'method','pix'),
      coalesce(p_payload->>'provider','gateway'), p_payload->>'external_id', null, 'Webhook de pagamento');
    v_res := jsonb_build_object('payment_id', v_id, 'status', 'confirmed');
  end if;

  if v_idem is not null then
    insert into public.api_idempotency (client_id, key, action, response) values (c.id, v_idem, p_action, v_res) on conflict do nothing;
  end if;
  return v_res;
end $$;

-- ---------------------------------------------------------------------
-- LGPD: anonimização de dados pessoais antigos de consumidores
-- ---------------------------------------------------------------------
create or replace function public.anonymize_customer(p_customer uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_super_admin() then raise exception 'Somente Super Admin.' using errcode = '42501'; end if;
  update public.customers set name = 'Titular anonimizado', phone = '00000000000', email = null, document = null, notes = null, anonymized_at = now() where id = p_customer;
  update public.customer_addresses set street = null, number = null, complement = null, reference = null, lat = null, lng = null where customer_id = p_customer;
  update public.orders set customer_name = 'Titular anonimizado', customer_phone = '00000000000', street = null, address_number = null,
    complement = null, reference = null, lat = null, lng = null where customer_id = p_customer and status in ('finalizado','cancelado');
  perform app.audit('lgpd.anonymize', 'customers', p_customer::text, jsonb_build_object('reason', p_reason));
end $$;

create or replace function app.retention_job(p_days int default 1825) returns int
language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  update public.orders set customer_name = 'Titular anonimizado', customer_phone = '00000000000', street = null, address_number = null,
    complement = null, reference = null, lat = null, lng = null
  where status in ('finalizado','cancelado') and updated_at < now() - make_interval(days => p_days) and customer_name <> 'Titular anonimizado';
  get diagnostics v = row_count;
  delete from public.api_rate_limits where window_start < now() - interval '1 day';
  delete from public.notifications where created_at < now() - interval '180 days' and read_at is not null;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Storage privado (documentos, comprovantes, fotos). Caminho: <store_id>/<arquivo>
-- ---------------------------------------------------------------------
do $$ begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
      ('store-documents', 'store-documents', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp']),
      ('order-photos', 'order-photos', false, 8388608, array['image/jpeg','image/png','image/webp']),
      ('finance-proofs', 'finance-proofs', false, 10485760, array['application/pdf','image/jpeg','image/png','image/webp']),
      ('store-logos', 'store-logos', true, 2097152, array['image/jpeg','image/png','image/webp'])
    on conflict (id) do nothing;

    execute $p$create policy "docs: loja envia" on storage.objects for insert to authenticated
      with check (bucket_id = 'store-documents' and app.is_store_manager(((storage.foldername(name))[1])::uuid))$p$;
    execute $p$create policy "docs: loja e admin leem" on storage.objects for select to authenticated
      using (bucket_id = 'store-documents' and (app.is_store_manager(((storage.foldername(name))[1])::uuid) or app.is_ops()))$p$;
    execute $p$create policy "fotos: loja/entregador enviam" on storage.objects for insert to authenticated
      with check (bucket_id = 'order-photos' and (app.is_store_member(((storage.foldername(name))[1])::uuid)
        or exists (select 1 from public.delivery_drivers d where d.store_id = ((storage.foldername(name))[1])::uuid and d.user_id = auth.uid() and d.active)))$p$;
    execute $p$create policy "fotos: leitura" on storage.objects for select to authenticated
      using (bucket_id = 'order-photos' and (app.is_store_member(((storage.foldername(name))[1])::uuid) or app.is_staff()
        or exists (select 1 from public.delivery_drivers d where d.store_id = ((storage.foldername(name))[1])::uuid and d.user_id = auth.uid() and d.active)))$p$;
    execute $p$create policy "financeiro: comprovantes" on storage.objects for all to authenticated
      using (bucket_id = 'finance-proofs' and app.is_finance()) with check (bucket_id = 'finance-proofs' and app.is_finance())$p$;
    execute $p$create policy "logos: loja envia" on storage.objects for insert to authenticated
      with check (bucket_id = 'store-logos' and app.is_store_manager(((storage.foldername(name))[1])::uuid))$p$;
    execute $p$create policy "logos: leitura" on storage.objects for select to public using (bucket_id = 'store-logos')$p$;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Realtime: tabelas que atualizam o painel ao vivo (respeitando RLS)
-- ---------------------------------------------------------------------
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders, public.order_offers, public.notifications, public.stores;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Agendador: expira ofertas e retoma pedidos a cada 5 segundos (pg_cron ≥ 1.5).
-- Se pg_cron não existir, o processamento também acontece a cada chamada do painel.
-- ---------------------------------------------------------------------
do $$ begin
  begin
    create extension if not exists pg_cron;
  exception when others then raise notice 'pg_cron indisponível: %', sqlerrm;
  end;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('flyb-distribution-tick', '5 seconds', 'select app.tick()');
    perform cron.schedule('flyb-retention', '17 3 * * *', 'select app.retention_job()');
  end if;
exception when others then raise notice 'Agendamento não criado: %', sqlerrm;
end $$;

-- Permissões finais: nada novo fica executável para anônimos, exceto a API v1
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.is_staff(public.platform_role[]), app.is_super_admin(), app.is_ops(), app.is_sales(), app.is_finance(),
  app.is_store_member(uuid, public.store_role[]), app.is_store_manager(uuid), app.my_store_ids(), app.store_role(uuid),
  app.now(), app.settings() to authenticated;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.server_time(), public.api_v1(text, text, jsonb) to anon;
