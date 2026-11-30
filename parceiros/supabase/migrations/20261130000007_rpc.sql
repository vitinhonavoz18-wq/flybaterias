-- =====================================================================
-- 0007 Funções chamadas pelo aplicativo (RPC). Toda regra é validada aqui.
-- =====================================================================

create or replace function public.server_time() returns timestamptz language sql stable security definer set search_path = '' as $$ select app.now() $$;

create or replace function public.my_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user_id', auth.uid(),
    'staff_role', (select role from public.platform_staff where user_id = auth.uid() and active),
    'stores', coalesce((select jsonb_agg(jsonb_build_object('store_id', m.store_id, 'role', m.role, 'name', s.trade_name, 'status', s.status) order by m.created_at)
                        from public.store_members m join public.stores s on s.id = m.store_id where m.user_id = auth.uid() and m.active), '[]'::jsonb),
    'driver', (select jsonb_build_object('driver_id', d.id, 'store_id', d.store_id) from public.delivery_drivers d where d.user_id = auth.uid() and d.active limit 1)
  )
$$;

-- ---------------------------------------------------------------------
-- Cadastro da loja (onboarding)
-- ---------------------------------------------------------------------
create or replace function public.create_store(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_count int;
begin
  if auth.uid() is null then raise exception 'Faça login para continuar.' using errcode = '42501'; end if;
  select count(*) into v_count from public.stores where owner_id = auth.uid();
  if v_count >= 3 then raise exception 'Limite de lojas por usuário atingido. Fale com a FlyBaterias.'; end if;
  insert into public.stores (owner_id, trade_name, legal_name, cnpj, state_registration, phone, whatsapp, email, cep, street, number, complement, neighborhood, city, state, lat, lng)
  values (auth.uid(), trim(p->>'trade_name'), nullif(trim(p->>'legal_name'),''), nullif(regexp_replace(coalesce(p->>'cnpj',''), '\D', '', 'g'), ''),
    nullif(p->>'state_registration',''), nullif(p->>'phone',''), nullif(p->>'whatsapp',''), nullif(p->>'email',''),
    nullif(regexp_replace(coalesce(p->>'cep',''), '\D', '', 'g'), ''), nullif(p->>'street',''), nullif(p->>'number',''), nullif(p->>'complement',''),
    nullif(p->>'neighborhood',''), nullif(p->>'city',''), nullif(upper(p->>'state'),''), (p->>'lat')::double precision, (p->>'lng')::double precision)
  returning id into v_id;
  insert into public.store_members (store_id, user_id, role) values (v_id, auth.uid(), 'LOJISTA_OWNER');
  perform app.audit('store.create', 'stores', v_id::text);
  return v_id;
end $$;

create or replace function public.submit_store(p_store uuid, p_accept_terms boolean, p_accept_privacy boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.stores; v_missing text[] := '{}';
begin
  if not app.is_store_member(p_store, array['LOJISTA_OWNER']::public.store_role[]) then raise exception 'Somente o proprietário pode enviar o cadastro.' using errcode = '42501'; end if;
  select * into s from public.stores where id = p_store for update;
  if s.status not in ('onboarding','changes_requested') then raise exception 'Cadastro já enviado (status: %).', s.status; end if;
  if not coalesce(p_accept_terms, false) then v_missing := v_missing || 'aceite dos termos de parceria'::text; end if;
  if not coalesce(p_accept_privacy, false) then v_missing := v_missing || 'aceite da política de privacidade'::text; end if;
  if s.cnpj is null then v_missing := v_missing || 'CNPJ'::text; end if;
  if s.legal_name is null then v_missing := v_missing || 'razão social'::text; end if;
  if s.city is null or s.street is null or s.cep is null then v_missing := v_missing || 'endereço completo'::text; end if;
  if s.phone is null and s.whatsapp is null then v_missing := v_missing || 'telefone comercial'::text; end if;
  if not s.open_24h and not exists (select 1 from public.store_operating_hours where store_id = p_store) then v_missing := v_missing || 'horário de funcionamento'::text; end if;
  if not exists (select 1 from public.store_service_areas where store_id = p_store and active) then v_missing := v_missing || 'área de atendimento'::text; end if;
  if not exists (select 1 from public.store_bank_accounts where store_id = p_store) then v_missing := v_missing || 'dados bancários'::text; end if;
  if cardinality(v_missing) > 0 then
    return jsonb_build_object('ok', false, 'missing', to_jsonb(v_missing));
  end if;
  update public.stores set status = 'pending_approval', submitted_at = app.now(), terms_accepted_at = app.now(), privacy_accepted_at = app.now(), status_reason = null where id = p_store;
  perform app.notify_staff(array['ADMIN_OPERACIONAL']::public.platform_role[], 'loja_cadastrada', 'Nova loja aguardando aprovação', s.trade_name, jsonb_build_object('store_id', p_store));
  perform app.audit('store.submit', 'stores', p_store::text);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.review_store(p_store uuid, p_action text, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_status public.store_status; s public.stores; v_title text;
begin
  if not app.is_ops() then raise exception 'Somente administradores.' using errcode = '42501'; end if;
  select * into s from public.stores where id = p_store for update;
  v_status := case p_action
    when 'approve' then 'approved' when 'request_changes' then 'changes_requested' when 'reject' then 'rejected'
    when 'suspend' then 'suspended' when 'block' then 'blocked' when 'reactivate' then 'approved' end;
  if v_status is null then raise exception 'Ação inválida'; end if;
  if p_action <> 'approve' and p_action <> 'reactivate' and coalesce(trim(p_reason), '') = '' then raise exception 'Informe o motivo.'; end if;
  update public.stores set status = v_status, status_reason = p_reason, reviewed_at = app.now(), reviewed_by = auth.uid() where id = p_store;
  v_title := case v_status when 'approved' then 'Loja aprovada! 🎉' when 'changes_requested' then 'Correções solicitadas'
    when 'rejected' then 'Cadastro não aprovado' when 'suspended' then 'Loja suspensa' else 'Loja bloqueada' end;
  perform app.notify_store(p_store, 'loja_' || v_status::text, v_title, coalesce(p_reason, 'Sua loja já pode ficar online e receber pedidos.'), jsonb_build_object('store_id', p_store),
    array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[]);
  perform app.audit('store.review', 'stores', p_store::text, jsonb_build_object('action', p_action, 'reason', p_reason, 'from', s.status));
end $$;

create or replace function public.set_store_online(p_store uuid, p_online boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.stores;
begin
  if not app.is_store_member(p_store, array['LOJISTA_OWNER','LOJISTA_GERENTE','LOJISTA_ATENDENTE']::public.store_role[]) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select * into s from public.stores where id = p_store for update;
  if p_online and s.status <> 'approved' then raise exception 'Sua loja precisa estar aprovada para ficar online.'; end if;
  update public.stores set is_online = p_online where id = p_store;
  perform app.audit(case when p_online then 'store.online' else 'store.offline' end, 'stores', p_store::text);
  return jsonb_build_object('is_online', p_online);
end $$;

-- Situação operacional para o painel (intervalo calculado pelo SERVIDOR)
create or replace function public.store_status_panel(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.stores; v_now timestamptz := app.now(); v_active int;
begin
  if not (app.is_store_member(p_store) or app.is_staff()) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select * into s from public.stores where id = p_store;
  select count(*) into v_active from public.orders where store_id = p_store and status in ('aceito','em_preparacao','em_deslocamento','no_local','em_instalacao');
  return jsonb_build_object(
    'server_now', v_now, 'status', s.status, 'status_reason', s.status_reason, 'is_online', s.is_online,
    'is_open_now', app.store_is_open(p_store, v_now),
    'cooldown_until', case when s.cooldown_until > v_now then s.cooldown_until end,
    'active_orders', v_active, 'max_concurrent_orders', s.max_concurrent_orders,
    'available_for_orders', s.status = 'approved' and s.is_online and not s.admin_block_distribution and app.store_is_open(p_store, v_now)
        and v_active < s.max_concurrent_orders and (s.cooldown_until is null or s.cooldown_until <= v_now),
    'cooldown_minutes', (app.settings()).cooldown_minutes);
end $$;

-- ---------------------------------------------------------------------
-- Ofertas para a loja (dados SEM identificação do cliente até o aceite)
-- ---------------------------------------------------------------------
create or replace function public.my_offers(p_store uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_store_member(p_store) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  -- aproveita a chamada para expirar ofertas vencidas (o agendador também faz isso)
  perform app.tick();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'offer_id', x.id, 'order_number', o.number, 'offered_at', x.offered_at, 'expires_at', x.expires_at, 'server_now', app.now(),
      'vehicle', jsonb_build_object('make', o.vehicle_make, 'model', o.vehicle_model, 'year', o.vehicle_year, 'version', o.vehicle_version, 'engine', o.vehicle_engine, 'start_stop', o.vehicle_start_stop),
      'product', jsonb_build_object('brand', b.name, 'model', bt.model, 'sku', bt.sku, 'ampere_hours', bt.ampere_hours, 'technology', bt.technology),
      'quantity', o.quantity, 'neighborhood', o.neighborhood, 'city', o.city, 'distance_km', x.distance_km,
      'payout_cents', x.payout_cents, 'travel_fee_cents', x.travel_fee_cents, 'service_mode', o.service_mode,
      'requested_deadline', o.requested_deadline, 'priority', o.priority,
      'payment_method', o.payment_method, 'amount_to_collect_cents', o.amount_to_collect_cents, 'manual', x.manual))
    from public.order_offers x
    join public.orders o on o.id = x.order_id
    join public.batteries bt on bt.id = o.battery_id
    join public.brands b on b.id = bt.brand_id
    where x.store_id = p_store and x.status = 'pending'), '[]'::jsonb);
end $$;

create or replace function public.accept_offer(p_offer uuid) returns jsonb language sql security definer set search_path = '' as $$ select app.accept_offer(p_offer) $$;
create or replace function public.reject_offer(p_offer uuid, p_reason text default null) returns jsonb language sql security definer set search_path = '' as $$ select app.reject_offer(p_offer, p_reason) $$;
create or replace function public.advance_order(p_order uuid, p_to public.order_status, p_note text default null, p_code text default null, p_serial text default null, p_used_collected boolean default null)
  returns jsonb language sql security definer set search_path = '' as $$ select app.advance_order(p_order, p_to, p_note, p_code, p_serial, p_used_collected) $$;
create or replace function public.cancel_order(p_order uuid, p_reason text) returns jsonb language sql security definer set search_path = '' as $$ select app.cancel_order(p_order, p_reason) $$;
create or replace function public.manual_assign(p_order uuid, p_store uuid, p_reason text) returns jsonb language sql security definer set search_path = '' as $$ select app.manual_assign(p_order, p_store, p_reason) $$;
create or replace function public.tick() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return app.tick();
end $$;

create or replace function public.redistribute_order(p_order uuid, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  if not app.is_ops() then raise exception 'Somente administradores.' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.status <> 'intervencao_manual' then raise exception 'Só é possível redistribuir pedidos em intervenção manual.'; end if;
  update public.orders set status = 'aguardando_distribuicao', distribution_attempts = 0 where id = p_order;
  insert into public.order_status_history (order_id, from_status, to_status, changed_by, note) values (p_order, o.status, 'aguardando_distribuicao', auth.uid(), coalesce(p_reason, 'Nova rodada de distribuição'));
  return app.distribute_order(p_order);
end $$;

create or replace function public.assign_driver(p_order uuid, p_driver uuid, p_eta timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if not (app.is_store_member(o.store_id) or app.is_ops()) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if p_driver is not null and not exists (select 1 from public.delivery_drivers where id = p_driver and store_id = o.store_id and active) then
    raise exception 'Entregador não pertence a esta loja.';
  end if;
  update public.orders set driver_id = p_driver, eta_at = coalesce(p_eta, eta_at) where id = p_order;
  insert into public.order_status_history (order_id, from_status, to_status, changed_by, note) values (p_order, o.status, o.status, auth.uid(), 'Entregador atribuído');
end $$;

-- Área do entregador: somente pedidos atribuídos a ele, sem dados financeiros
create or replace function public.driver_deliveries(p_history boolean default false) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'order_id', o.id, 'number', o.number, 'status', o.status, 'service_mode', o.service_mode,
    'customer_name', o.customer_name, 'customer_phone', o.customer_phone,
    'address', jsonb_build_object('street', o.street, 'number', o.address_number, 'complement', o.complement, 'neighborhood', o.neighborhood, 'city', o.city, 'state', o.state, 'cep', o.cep, 'reference', o.reference, 'lat', o.lat, 'lng', o.lng),
    'vehicle', jsonb_build_object('make', o.vehicle_make, 'model', o.vehicle_model, 'year', o.vehicle_year, 'version', o.vehicle_version, 'engine', o.vehicle_engine, 'start_stop', o.vehicle_start_stop),
    'product', jsonb_build_object('brand', b.name, 'model', bt.model, 'sku', bt.sku, 'ampere_hours', bt.ampere_hours, 'technology', bt.technology, 'polarity', bt.polarity),
    'quantity', o.quantity, 'notes', o.notes, 'technical_notes', o.technical_notes, 'eta_at', o.eta_at,
    'amount_to_collect_cents', o.amount_to_collect_cents, 'payment_method', case when o.payment_method = 'na_entrega' then o.payment_method end,
    'completed_at', o.completed_at, 'updated_at', o.updated_at) order by o.updated_at desc), '[]'::jsonb)
  from public.orders o
  join public.delivery_drivers d on d.id = o.driver_id and d.user_id = auth.uid() and d.active
  join public.batteries bt on bt.id = o.battery_id
  join public.brands b on b.id = bt.brand_id
  where case when p_history then o.status in ('finalizado','cancelado') and o.updated_at > now() - interval '60 days'
             else o.status in ('aceito','em_preparacao','em_deslocamento','no_local','em_instalacao') end
$$;

-- ---------------------------------------------------------------------
-- Catálogo do parceiro: importação e alteração em massa
-- ---------------------------------------------------------------------
create or replace function public.import_store_products(p_store uuid, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb; v_b uuid; v_ok int := 0; v_err jsonb := '[]'::jsonb; v_line int := 0; v_pay int; v_stock int; v_sp public.store_products;
begin
  if not app.is_store_manager(p_store) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if jsonb_array_length(p_rows) > 2000 then raise exception 'Máximo de 2.000 linhas por importação.'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_line := v_line + 1;
    begin
      select id into v_b from public.batteries where upper(sku) = upper(trim(r->>'sku')) and active;
      if v_b is null then raise exception 'SKU não encontrado no catálogo universal'; end if;
      v_pay := round((replace(r->>'payout', ',', '.'))::numeric * 100);
      v_stock := (r->>'stock')::int;
      if v_pay < 100 then raise exception 'Valor de repasse inválido'; end if;
      if v_stock < 0 then raise exception 'Estoque inválido'; end if;
      select * into v_sp from public.store_products where store_id = p_store and battery_id = v_b for update;
      if found then
        if v_stock < v_sp.reserved_qty then raise exception 'Estoque menor que as reservas ativas'; end if;
        update public.store_products set payout_cents = v_pay, stock_qty = v_stock,
          active = coalesce((r->>'active')::boolean, active) where id = v_sp.id;
      else
        insert into public.store_products (store_id, battery_id, payout_cents, stock_qty, active)
          values (p_store, v_b, v_pay, v_stock, coalesce((r->>'active')::boolean, true));
      end if;
      v_ok := v_ok + 1;
    exception when others then
      v_err := v_err || jsonb_build_object('line', v_line, 'sku', r->>'sku', 'error', sqlerrm);
    end;
  end loop;
  perform app.audit('catalog.import', 'stores', p_store::text, jsonb_build_object('ok', v_ok, 'errors', jsonb_array_length(v_err)));
  return jsonb_build_object('imported', v_ok, 'errors', v_err);
end $$;

-- p_action: 'activate' | 'deactivate' | 'adjust_percent' (p_value em pontos-base, ex. 500 = +5%) | 'set_payout' (centavos)
create or replace function public.bulk_update_products(p_store uuid, p_ids uuid[], p_action text, p_value int default null) returns int
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  if not app.is_store_manager(p_store) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if p_action = 'activate' then update public.store_products set active = true where store_id = p_store and id = any(p_ids);
  elsif p_action = 'deactivate' then update public.store_products set active = false where store_id = p_store and id = any(p_ids);
  elsif p_action = 'adjust_percent' then
    if p_value is null or p_value < -5000 or p_value > 5000 then raise exception 'Percentual inválido'; end if;
    update public.store_products set payout_cents = greatest(100, payout_cents + (payout_cents::bigint * p_value / 10000)::int) where store_id = p_store and id = any(p_ids);
  elsif p_action = 'set_payout' then
    if p_value is null or p_value < 100 then raise exception 'Valor inválido'; end if;
    update public.store_products set payout_cents = p_value where store_id = p_store and id = any(p_ids);
  else raise exception 'Ação inválida'; end if;
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------------------------------------------------------------------
-- Equipe: convites (o convidado cria a conta com o mesmo e-mail e aceita)
-- ---------------------------------------------------------------------
create or replace function public.create_invitation(p_store uuid, p_email text, p_role public.store_role, p_driver uuid default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text;
begin
  if not app.is_store_manager(p_store) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if p_role = 'LOJISTA_OWNER' then raise exception 'Não é possível convidar outro proprietário.'; end if;
  if p_role = 'LOJISTA_GERENTE' and not app.is_store_member(p_store, array['LOJISTA_OWNER']::public.store_role[]) then raise exception 'Somente o proprietário convida gerentes.'; end if;
  update public.store_invitations set status = 'revoked' where store_id = p_store and lower(email) = lower(p_email) and status = 'pending';
  insert into public.store_invitations (store_id, email, role, driver_id, created_by) values (p_store, lower(trim(p_email)), p_role, p_driver, auth.uid()) returning token into v_token;
  perform app.audit('team.invite', 'stores', p_store::text, jsonb_build_object('email', p_email, 'role', p_role));
  return v_token;
end $$;

create or replace function public.accept_invitation(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.store_invitations; v_email text;
begin
  if auth.uid() is null then raise exception 'Faça login' using errcode = '42501'; end if;
  select email into v_email from public.profiles where id = auth.uid();
  select * into i from public.store_invitations where token = p_token for update;
  if not found or i.status <> 'pending' or i.expires_at < app.now() then raise exception 'Convite inválido ou expirado.'; end if;
  if lower(v_email) <> lower(i.email) then raise exception 'Este convite foi enviado para outro e-mail.'; end if;
  insert into public.store_members (store_id, user_id, role) values (i.store_id, auth.uid(), i.role)
    on conflict (store_id, user_id) do update set role = excluded.role, active = true;
  if i.role = 'ENTREGADOR' then
    if i.driver_id is not null then
      update public.delivery_drivers set user_id = auth.uid() where id = i.driver_id and store_id = i.store_id;
    else
      insert into public.delivery_drivers (store_id, user_id, name) select i.store_id, auth.uid(), coalesce(nullif(p.full_name,''), p.email) from public.profiles p where p.id = auth.uid()
        on conflict (store_id, user_id) do nothing;
    end if;
  end if;
  update public.store_invitations set status = 'accepted' where id = i.id;
  perform app.audit('team.join', 'stores', i.store_id::text, jsonb_build_object('role', i.role));
  return jsonb_build_object('store_id', i.store_id, 'role', i.role);
end $$;

-- ---------------------------------------------------------------------
-- Indicadores do lojista (somente dados da própria loja)
-- ---------------------------------------------------------------------
create or replace function public.store_dashboard(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_now timestamptz := app.now(); tz text := (app.settings()).timezone; v_today timestamptz; v_month timestamptz; j jsonb;
begin
  if not (app.is_store_member(p_store) or app.is_staff()) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  v_today := date_trunc('day', v_now at time zone tz) at time zone tz;
  v_month := date_trunc('month', v_now at time zone tz) at time zone tz;
  select jsonb_build_object(
    'orders_today', (select count(*) from public.orders where store_id = p_store and assigned_at >= v_today),
    'in_progress', (select count(*) from public.orders where store_id = p_store and status in ('aceito','em_preparacao','em_deslocamento','no_local','em_instalacao')),
    'completed_month', (select count(*) from public.orders where store_id = p_store and status = 'finalizado' and completed_at >= v_month),
    'completed_total', (select count(*) from public.orders where store_id = p_store and status = 'finalizado'),
    'rejected_month', (select count(*) from public.order_offers where store_id = p_store and status in ('rejected','expired') and offered_at >= v_month),
    'to_receive_cents', (select coalesce(sum(payout_cents + travel_fee_cents),0) from public.orders where store_id = p_store and status = 'finalizado'
                          and payout_status in ('aguardando_validacao','repasse_pendente','repasse_programado')),
    'received_cents', (select coalesce(sum(payout_cents + travel_fee_cents),0) from public.orders where store_id = p_store and payout_status = 'repasse_realizado'),
    'payout_revenue_month_cents', (select coalesce(sum(payout_cents + travel_fee_cents),0) from public.orders where store_id = p_store and status = 'finalizado' and completed_at >= v_month),
    'acceptance_rate', (select case when count(*) = 0 then null else round(count(*) filter (where status = 'accepted')::numeric / count(*), 4) end
                          from public.order_offers where store_id = p_store and status in ('accepted','rejected','expired') and offered_at >= v_now - interval '30 days'),
    'acceptance_rate_prev', (select case when count(*) = 0 then null else round(count(*) filter (where status = 'accepted')::numeric / count(*), 4) end
                          from public.order_offers where store_id = p_store and status in ('accepted','rejected','expired') and offered_at between v_now - interval '60 days' and v_now - interval '30 days'),
    'avg_response_seconds', (select round(avg(extract(epoch from responded_at - offered_at))) from public.order_offers where store_id = p_store and status in ('accepted','rejected') and offered_at >= v_now - interval '30 days'),
    'avg_delivery_minutes', (select round(avg(extract(epoch from completed_at - assigned_at)/60)) from public.orders where store_id = p_store and status = 'finalizado' and completed_at >= v_now - interval '30 days'),
    'products_active', (select count(*) from public.store_products where store_id = p_store and active),
    'products_out_of_stock', (select count(*) from public.store_products where store_id = p_store and active and stock_qty - reserved_qty <= 0),
    'products_low_stock', (select count(*) from public.store_products where store_id = p_store and active and stock_qty - reserved_qty > 0 and stock_qty - reserved_qty <= low_stock_threshold)
  ) into j;
  return j;
end $$;

-- Série temporal para gráficos: p_period = 'day' (últimos 14 dias) | 'week' (12 semanas) | 'month' (12 meses) | 'year' (5 anos)
create or replace function public.store_timeseries(p_store uuid, p_period text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tz text := (app.settings()).timezone; v_now timestamptz := app.now(); v_step interval; v_n int; v_unit text;
begin
  if not (app.is_store_member(p_store) or app.is_staff()) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  v_unit := case p_period when 'week' then 'week' when 'month' then 'month' when 'year' then 'year' else 'day' end;
  v_n := case v_unit when 'day' then 14 when 'week' then 12 when 'month' then 12 else 5 end;
  v_step := ('1 ' || v_unit)::interval;
  return (
    with buckets as (
      select generate_series(date_trunc(v_unit, v_now at time zone tz) - v_step * (v_n - 1), date_trunc(v_unit, v_now at time zone tz), v_step) as b
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'bucket', to_char(b.b, case v_unit when 'day' then 'DD/MM' when 'week' then 'DD/MM' when 'month' then 'MM/YYYY' else 'YYYY' end),
      'orders', (select count(*) from public.orders o where o.store_id = p_store and o.status = 'finalizado' and date_trunc(v_unit, o.completed_at at time zone tz) = b.b),
      'payout_cents', (select coalesce(sum(o.payout_cents + o.travel_fee_cents),0) from public.orders o where o.store_id = p_store and o.status = 'finalizado' and date_trunc(v_unit, o.completed_at at time zone tz) = b.b)
    ) order by b.b), '[]'::jsonb) from buckets b
  );
end $$;

-- ---------------------------------------------------------------------
-- Central comercial (equipe FlyBaterias)
-- ---------------------------------------------------------------------
create or replace function public.check_availability(p_battery uuid, p_qty int, p_lat double precision, p_lng double precision,
  p_cep text, p_neighborhood text, p_city text, p_sale_cents int default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_best int; v_suggested jsonb; v_sale int;
begin
  if not app.is_sales() then raise exception 'Somente equipe comercial.' using errcode = '42501'; end if;
  -- 1) menor custo entre lojas que podem atender (ignorando a margem)
  select min(e.total_cost_cents) into v_best
    from app.evaluate_stores(p_battery, greatest(p_qty,1), p_lat, p_lng, p_cep, p_neighborhood, p_city, 999999999, null) e
    where e.eligible or e.cooldown_only;
  v_suggested := case when v_best is not null then app.price_breakdown(p_battery, p_city, v_best, null) end;
  v_sale := coalesce(p_sale_cents, (v_suggested->>'sale_price_cents')::int);
  -- 2) avaliação completa com o preço de venda (sugerido ou informado)
  return jsonb_build_object(
    'reference_cost_cents', v_best,
    'suggested', v_suggested,
    'with_sale_price', case when v_best is not null and v_sale is not null then app.price_breakdown(p_battery, p_city, v_best, v_sale) end,
    'sale_price_cents', v_sale,
    'stores', coalesce((select jsonb_agg(to_jsonb(e) order by (e.eligible or e.cooldown_only) desc, e.total_cost_cents)
       from app.evaluate_stores(p_battery, greatest(p_qty,1), p_lat, p_lng, p_cep, p_neighborhood, p_city, coalesce(v_sale, 999999999), null) e), '[]'::jsonb));
end $$;

create or replace function public.suggest_price(p_battery uuid, p_city text, p_cost_cents int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_sales() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return app.price_breakdown(p_battery, p_city, p_cost_cents, null);
end $$;

-- Cria pedido confirmado e aciona o motor. p_confirm=false cria só o orçamento.
create or replace function app.create_order_internal(p jsonb, p_source text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_customer uuid; v_order uuid; v_existing uuid; v_sale int; v_pb jsonb; v_city text; v_battery uuid; v_qty int; v_res jsonb;
  v_number bigint; b public.batteries;
begin
  if p->>'idempotency_key' is not null then
    select id into v_existing from public.orders where idempotency_key = p->>'idempotency_key';
    if v_existing is not null then
      return jsonb_build_object('order_id', v_existing, 'number', (select number from public.orders where id = v_existing), 'idempotent', true);
    end if;
  end if;
  v_battery := (p->>'battery_id')::uuid;
  select * into b from public.batteries where id = v_battery and active;
  if not found then raise exception 'Bateria inválida ou inativa.'; end if;
  v_qty := coalesce((p->>'quantity')::int, 1);
  v_sale := (p->>'sale_price_cents')::int;
  if v_sale is null or v_sale <= 0 then raise exception 'Informe o preço de venda confirmado com o consumidor.'; end if;
  v_city := coalesce(nullif(trim(p->>'city'), ''), 'Salvador');
  if coalesce(trim(p->>'customer_name'), '') = '' or coalesce(trim(p->>'customer_phone'), '') = '' then raise exception 'Nome e telefone do cliente são obrigatórios.'; end if;

  v_customer := (p->>'customer_id')::uuid;
  if v_customer is null then
    insert into public.customers (name, phone, email, is_demo, created_by)
      values (trim(p->>'customer_name'), regexp_replace(p->>'customer_phone', '\D', '', 'g'), nullif(p->>'customer_email',''), p_source = 'simulacao', auth.uid())
      returning id into v_customer;
    insert into public.customer_addresses (customer_id, cep, street, number, complement, neighborhood, city, state, reference, lat, lng)
      values (v_customer, nullif(regexp_replace(coalesce(p->>'cep',''), '\D', '', 'g'),''), p->>'street', p->>'address_number', p->>'complement', p->>'neighborhood', v_city,
              coalesce(nullif(p->>'state',''), 'BA'), p->>'reference', (p->>'lat')::double precision, (p->>'lng')::double precision);
  end if;

  insert into public.orders (source, customer_id, lead_id, quote_id, customer_name, customer_phone, cep, street, address_number, complement, neighborhood, city, state, reference, lat, lng,
      vehicle_id, vehicle_make, vehicle_model, vehicle_year, vehicle_version, vehicle_engine, vehicle_start_stop, technical_notes,
      battery_id, quantity, service_mode, requested_deadline, priority, payment_method, amount_to_collect_cents, notes, is_demo, idempotency_key,
      utm_source, utm_medium, utm_campaign, gclid, origin, created_by)
  values (p_source, v_customer, (p->>'lead_id')::uuid, (p->>'quote_id')::uuid, trim(p->>'customer_name'), regexp_replace(p->>'customer_phone', '\D', '', 'g'),
      nullif(regexp_replace(coalesce(p->>'cep',''), '\D', '', 'g'),''), p->>'street', p->>'address_number', p->>'complement', p->>'neighborhood', v_city,
      coalesce(nullif(p->>'state',''), 'BA'), p->>'reference', (p->>'lat')::double precision, (p->>'lng')::double precision,
      (p->>'vehicle_id')::uuid, p->>'vehicle_make', p->>'vehicle_model', (p->>'vehicle_year')::int, p->>'vehicle_version', p->>'vehicle_engine',
      coalesce((p->>'vehicle_start_stop')::boolean, false), p->>'technical_notes',
      v_battery, v_qty, coalesce(p->>'service_mode', 'entrega_instalacao'), p->>'requested_deadline', coalesce(p->>'priority','normal'),
      coalesce(p->>'payment_method','pix'), case when p->>'payment_method' = 'na_entrega' then v_sale end, p->>'notes',
      p_source = 'simulacao', p->>'idempotency_key', p->>'utm_source', p->>'utm_medium', p->>'utm_campaign', p->>'gclid', p->>'origin', auth.uid())
  returning id, number into v_order, v_number;

  v_pb := app.price_breakdown(v_battery, v_city, 0, v_sale);
  insert into public.order_financials (order_id, sale_price_cents, min_margin_cents, pricing_rule_id, snapshot)
    values (v_order, v_sale, (v_pb->>'min_margin_cents')::int, (v_pb->>'rule_id')::uuid,
      jsonb_build_object('confirmed_sale_price_cents', v_sale, 'rule', v_pb->>'rule_name', 'payment_fee_bps', (app.settings()).payment_fee_bps, 'tax_bps', (app.settings()).tax_bps, 'confirmed_at', app.now()));
  insert into public.financial_transactions (kind, account, order_id, amount_cents, description, idempotency_key, created_by)
    values ('venda', 'customer_receivable', v_order, v_sale, 'Venda confirmada #' || v_number, 'sale:' || v_order, auth.uid());
  insert into public.order_status_history (order_id, to_status, changed_by, note) values (v_order, 'aguardando_distribuicao', auth.uid(), 'Venda confirmada');
  if (p->>'lead_id') is not null then update public.leads set stage = 'venda_confirmada' where id = (p->>'lead_id')::uuid; end if;
  if (p->>'quote_id') is not null then update public.quotes set status = 'converted' where id = (p->>'quote_id')::uuid; end if;
  perform app.enqueue('webhook.order_created', jsonb_build_object('order_id', v_order), 'order_created:' || v_order);
  perform app.audit('order.create', 'orders', v_order::text, jsonb_build_object('source', p_source));
  v_res := app.distribute_order(v_order);
  return jsonb_build_object('order_id', v_order, 'number', v_number, 'distribution', v_res);
end $$;

create or replace function public.create_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_sales() then raise exception 'Somente equipe comercial.' using errcode = '42501'; end if;
  return app.create_order_internal(p, 'manual');
end $$;

-- Ferramenta de simulação (somente com simulador habilitado e para administradores)
create or replace function public.simulate_order(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_ops() then raise exception 'Somente administradores.' using errcode = '42501'; end if;
  if not (app.settings()).enable_simulator then raise exception 'Simulador desativado neste ambiente.'; end if;
  return app.create_order_internal(p || jsonb_build_object('customer_name', '[SIMULAÇÃO] ' || coalesce(p->>'customer_name', 'Cliente teste')), 'simulacao');
end $$;

-- ---------------------------------------------------------------------
-- Financeiro (wrappers)
-- ---------------------------------------------------------------------
create or replace function public.validate_payout(p_order uuid) returns void language sql security definer set search_path = '' as $$ select app.validate_payout(p_order) $$;
create or replace function public.create_payout(p_store uuid, p_orders uuid[], p_date date default null, p_notes text default null) returns uuid language sql security definer set search_path = '' as $$ select app.create_payout(p_store, p_orders, p_date, p_notes) $$;
create or replace function public.mark_payout_paid(p_payout uuid, p_reference text, p_proof text default null) returns void language sql security definer set search_path = '' as $$ select app.mark_payout_paid(p_payout, p_reference, p_proof) $$;
create or replace function public.ledger_adjustment(p_store uuid, p_order uuid, p_amount bigint, p_description text, p_reversal_of bigint default null) returns bigint language sql security definer set search_path = '' as $$ select app.ledger_adjustment(p_store, p_order, p_amount, p_description, p_reversal_of) $$;
create or replace function public.record_payment(p_order uuid, p_amount int, p_method text, p_reference text default null, p_proof text default null, p_notes text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_finance() then raise exception 'Somente o financeiro.' using errcode = '42501'; end if;
  return app.record_payment(p_order, p_amount, p_method, 'manual', p_reference, p_proof, p_notes);
end $$;

create or replace function public.admin_overview(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_staff() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return jsonb_build_object(
    'orders_total', (select count(*) from public.orders where created_at between p_from and p_to and not is_demo),
    'orders_by_status', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from public.orders where created_at between p_from and p_to group by status) t),
    'manual_queue', (select count(*) from public.orders where status = 'intervencao_manual'),
    'awaiting_acceptance', (select count(*) from public.orders where status = 'aguardando_aceite'),
    'stores_pending', (select count(*) from public.stores where status = 'pending_approval'),
    'stores_approved', (select count(*) from public.stores where status = 'approved'),
    'stores_online', (select count(*) from public.stores where status = 'approved' and is_online),
    'leads_open', (select count(*) from public.leads where stage not in ('venda_confirmada','venda_perdida')),
    'incidents_open', (select count(*) from public.incidents where status not in ('resolvida','encerrada')),
    'gmv_cents', case when app.is_finance() or app.is_ops() then (select coalesce(sum(f.sale_price_cents),0) from public.order_financials f join public.orders o on o.id = f.order_id
                     where o.created_at between p_from and p_to and o.status <> 'cancelado') end
  );
end $$;

-- Rentabilidade agrupada: p_group = 'order'|'product'|'brand'|'store'|'city'|'campaign'|'day'|'month'
create or replace function public.finance_report(p_from timestamptz, p_to timestamptz, p_group text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tz text := (app.settings()).timezone;
begin
  if not app.is_finance() then raise exception 'Somente o financeiro.' using errcode = '42501'; end if;
  return (
    with base as (
      select o.id, o.number, o.status, o.city, coalesce(o.utm_campaign, o.origin, '(sem campanha)') campaign, o.created_at,
             s.trade_name store, b.name brand, bt.model || ' (' || bt.sku || ')' product,
             f.sale_price_cents sale, coalesce(f.payout_cents,0) + coalesce(f.travel_fee_cents,0) cost,
             coalesce((select sum(p.amount_cents) from public.payments p where p.order_id = o.id and p.status = 'confirmed'),0) received
      from public.orders o
      join public.order_financials f on f.order_id = o.id
      join public.batteries bt on bt.id = o.battery_id
      join public.brands b on b.id = bt.brand_id
      left join public.stores s on s.id = o.store_id
      where o.created_at between p_from and p_to and o.status <> 'cancelado'
    ), g as (
      select case p_group when 'order' then '#' || number::text when 'product' then product when 'brand' then brand when 'store' then coalesce(store,'(sem loja)')
                          when 'city' then city when 'campaign' then campaign when 'month' then to_char(created_at at time zone tz, 'YYYY-MM')
                          else to_char(created_at at time zone tz, 'YYYY-MM-DD') end as key,
             count(*) orders, sum(sale) sale_cents, sum(cost) cost_cents, sum(sale - cost) gross_margin_cents, sum(received) received_cents
      from base group by 1
    )
    select jsonb_build_object(
      'rows', coalesce((select jsonb_agg(to_jsonb(g) order by g.gross_margin_cents desc) from g), '[]'::jsonb),
      'totals', (select jsonb_build_object('orders', count(*), 'sale_cents', coalesce(sum(sale),0), 'cost_cents', coalesce(sum(cost),0),
                   'gross_margin_cents', coalesce(sum(sale-cost),0), 'received_cents', coalesce(sum(received),0)) from base),
      'payouts_paid_cents', (select coalesce(sum(amount_cents),0) from public.payouts where status = 'realizado' and paid_at between p_from and p_to),
      'payable_open_cents', (select coalesce(sum(payout_cents + travel_fee_cents),0) from public.orders where status = 'finalizado' and payout_status in ('aguardando_validacao','repasse_pendente','repasse_programado')),
      'expenses', (select coalesce(jsonb_object_agg(category, total), '{}'::jsonb) from (select category, sum(amount_cents) total from public.expenses
                    where incurred_on between (p_from at time zone tz)::date and (p_to at time zone tz)::date group by category) e),
      'cancelled', (select count(*) from public.orders where status = 'cancelado' and created_at between p_from and p_to),
      'refunds_cents', (select coalesce(sum(-amount_cents),0) from public.financial_transactions where kind = 'estorno' and created_at between p_from and p_to),
      'customers', (select count(distinct customer_id) from public.orders where created_at between p_from and p_to and status <> 'cancelado')
    )
  );
end $$;
