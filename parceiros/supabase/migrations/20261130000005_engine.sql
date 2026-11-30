-- =====================================================================
-- 0005 MOTOR DE DISTRIBUIÇÃO
-- Tudo roda dentro do banco, em transações atômicas com travas de linha.
-- O navegador nunca escolhe a loja, o preço ou a ordem de prioridade.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Utilitários geográficos / horário
-- ---------------------------------------------------------------------
create or replace function app.haversine_km(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select case when lat1 is null or lng1 is null or lat2 is null or lng2 is null then null else
    2 * 6371 * asin(sqrt(
      power(sin(radians(lat2 - lat1) / 2), 2) +
      cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
    )) end
$$;

-- Ponto dentro de polígono (ray casting). polygon = [[lng,lat], ...]
create or replace function app.point_in_polygon(p_lat double precision, p_lng double precision, p_polygon jsonb)
returns boolean language plpgsql immutable as $$
declare n int; i int; j int; xi double precision; yi double precision; xj double precision; yj double precision; inside boolean := false;
begin
  if p_lat is null or p_lng is null or p_polygon is null or jsonb_typeof(p_polygon) <> 'array' then return false; end if;
  n := jsonb_array_length(p_polygon);
  j := n - 1;
  for i in 0..n-1 loop
    xi := (p_polygon->i->>0)::double precision; yi := (p_polygon->i->>1)::double precision;
    xj := (p_polygon->j->>0)::double precision; yj := (p_polygon->j->>1)::double precision;
    if ((yi > p_lat) <> (yj > p_lat)) and (p_lng < (xj - xi) * (p_lat - yi) / nullif(yj - yi, 0) + xi) then
      inside := not inside;
    end if;
    j := i;
  end loop;
  return inside;
end $$;

create or replace function app.norm(t text) returns text language sql immutable as $$
  select lower(trim(translate(coalesce(t,''), 'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇç', 'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCc')))
$$;

-- Loja aberta agora? (horários no fuso da operação)
create or replace function app.store_is_open(p_store uuid, p_at timestamptz) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_24h boolean; v_local timestamp; v_has boolean;
begin
  select s.open_24h into v_24h from public.stores s where s.id = p_store;
  if v_24h then return true; end if;
  v_local := p_at at time zone (app.settings()).timezone;
  select exists (
    select 1 from public.store_operating_hours h
    where h.store_id = p_store and h.weekday = extract(dow from v_local)::int
      and v_local::time >= h.opens_at and v_local::time < h.closes_at
  ) into v_has;
  return v_has;
end $$;

-- Área de atendimento que cobre o endereço (retorna a menor taxa de deslocamento ou null)
create or replace function app.store_coverage_fee(p_store uuid, p_lat double precision, p_lng double precision,
  p_cep text, p_neighborhood text, p_city text) returns int
language sql stable security definer set search_path = '' as $$
  select min(a.travel_fee_cents)::int
  from public.store_service_areas a
  join public.stores s on s.id = a.store_id
  where a.store_id = p_store and a.active and (
    (a.kind = 'city' and app.norm(a.city) = app.norm(p_city)) or
    (a.kind = 'neighborhood' and app.norm(a.neighborhood) = app.norm(p_neighborhood) and app.norm(a.city) = app.norm(p_city)) or
    (a.kind = 'cep_range' and p_cep is not null and regexp_replace(p_cep, '\D', '', 'g') between a.cep_start and a.cep_end) or
    (a.kind = 'radius' and app.haversine_km(s.lat, s.lng, p_lat, p_lng) <= a.radius_km) or
    (a.kind = 'polygon' and app.point_in_polygon(p_lat, p_lng, a.polygon))
  )
$$;

-- ---------------------------------------------------------------------
-- Precificação: regra mais específica vence
-- produto > marca > amperagem > tecnologia > categoria > global (+ bônus se a cidade bater)
-- ---------------------------------------------------------------------
create or replace function app.pick_pricing_rule(p_battery uuid, p_city text) returns public.pricing_rules
language sql stable security definer set search_path = '' as $$
  select r.* from public.pricing_rules r
  join public.batteries b on b.id = p_battery
  where r.active
    and (r.city is null or app.norm(r.city) = app.norm(p_city))
    and (
      r.scope = 'global'
      or (r.scope = 'product' and r.battery_id = b.id)
      or (r.scope = 'brand' and r.brand_id = b.brand_id)
      or (r.scope = 'category' and r.category_id = b.category_id)
      or (r.scope = 'technology' and r.technology = b.technology)
      or (r.scope = 'amperage' and b.ampere_hours between r.amp_min and r.amp_max)
    )
  order by (case r.scope when 'product' then 60 when 'brand' then 50 when 'amperage' then 40 when 'technology' then 30 when 'category' then 20 else 10 end)
           + (case when r.city is not null then 5 else 0 end) desc,
           r.created_at desc
  limit 1
$$;

-- Calcula preço sugerido e margem para um custo (centavos inteiros, sem float)
create or replace function app.price_breakdown(p_battery uuid, p_city text, p_cost_cents int, p_sale_cents int default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r public.pricing_rules; st public.platform_settings := app.settings();
  v_fixed int; v_bps int; v_min int; v_extra int; v_sale int; v_fee int; v_tax int; v_margin int;
begin
  r := app.pick_pricing_rule(p_battery, p_city);
  v_fixed := coalesce(r.margin_fixed_cents, st.default_margin_fixed_cents);
  v_bps := coalesce(r.margin_percent_bps, st.default_margin_percent_bps);
  v_min := coalesce(r.min_margin_cents, st.default_min_margin_cents);
  v_extra := coalesce(r.extra_cost_cents, 0);
  v_sale := coalesce(p_sale_cents, p_cost_cents + v_extra + v_fixed + (p_cost_cents::bigint * v_bps / 10000)::int);
  v_fee := (v_sale::bigint * st.payment_fee_bps / 10000)::int;
  v_tax := (v_sale::bigint * st.tax_bps / 10000)::int;
  v_margin := v_sale - p_cost_cents - v_extra - v_fee - v_tax;
  return jsonb_build_object(
    'rule_id', r.id, 'rule_name', coalesce(r.name, 'Padrão da plataforma'),
    'cost_cents', p_cost_cents, 'extra_cost_cents', v_extra, 'sale_price_cents', v_sale,
    'payment_fee_cents', v_fee, 'tax_cents', v_tax,
    'gross_margin_cents', v_sale - p_cost_cents,
    'contribution_margin_cents', v_margin, 'min_margin_cents', v_min,
    'margin_ok', v_margin >= v_min);
end $$;

-- ---------------------------------------------------------------------
-- Avaliação de elegibilidade de TODAS as lojas que vendem o produto
-- ---------------------------------------------------------------------
create or replace function app.evaluate_stores(
  p_battery uuid, p_qty int, p_lat double precision, p_lng double precision, p_cep text, p_neighborhood text, p_city text,
  p_sale_cents int, p_order uuid default null)
returns table (
  store_id uuid, store_product_id uuid, store_name text, payout_cents int, travel_fee_cents int, total_cost_cents int,
  estimated_margin_cents int, min_margin_cents int, distance_km numeric, eta_minutes int, acceptance_rate numeric,
  last_accepted_at timestamptz, cooldown_until timestamptz, eligible boolean, cooldown_only boolean, reasons text[]
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_now timestamptz := app.now();
  st public.platform_settings := app.settings();
  r record; v_reasons text[]; v_fee int; v_cost int; v_pb jsonb; v_active int; v_dist double precision;
begin
  for r in
    select s.id sid, s.trade_name, s.status, s.is_online, s.admin_block_distribution, s.max_concurrent_orders,
           s.avg_service_minutes, s.cooldown_until cd, s.last_accepted_at la, s.lat slat, s.lng slng,
           sp.id spid, sp.payout_cents pay, sp.stock_qty, sp.reserved_qty, sp.active sp_active
    from public.store_products sp
    join public.stores s on s.id = sp.store_id
    where sp.battery_id = p_battery
  loop
    v_reasons := '{}';
    if r.status <> 'approved' then v_reasons := v_reasons || ('loja_' || r.status::text); end if;
    if r.admin_block_distribution then v_reasons := v_reasons || 'bloqueio_administrativo'::text; end if;
    if not r.is_online then v_reasons := v_reasons || 'offline'::text; end if;
    if not app.store_is_open(r.sid, v_now) then v_reasons := v_reasons || 'fora_do_horario'::text; end if;
    if not r.sp_active then v_reasons := v_reasons || 'produto_inativo'::text; end if;
    if r.stock_qty - r.reserved_qty < p_qty then v_reasons := v_reasons || 'sem_estoque'::text; end if;
    if r.pay is null or r.pay <= 0 then v_reasons := v_reasons || 'preco_invalido'::text; end if;

    v_fee := app.store_coverage_fee(r.sid, p_lat, p_lng, p_cep, p_neighborhood, p_city);
    if v_fee is null then v_reasons := v_reasons || 'fora_da_area'::text; v_fee := 0; end if;

    select count(*) into v_active from public.orders o
      where o.store_id = r.sid and o.status in ('aceito','em_preparacao','em_deslocamento','no_local','em_instalacao');
    if v_active >= r.max_concurrent_orders then v_reasons := v_reasons || 'sem_capacidade'::text; end if;

    if exists (select 1 from public.order_offers x where x.store_id = r.sid and x.status = 'pending' and (p_order is null or x.order_id <> p_order)) then
      v_reasons := v_reasons || 'oferta_em_andamento'::text;
    end if;
    if p_order is not null and exists (select 1 from public.order_offers x where x.store_id = r.sid and x.order_id = p_order and x.status <> 'pending') then
      v_reasons := v_reasons || 'ja_ofertado'::text;
    end if;

    v_cost := r.pay * p_qty + v_fee;
    v_pb := app.price_breakdown(p_battery, p_city, v_cost, p_sale_cents);
    if not (v_pb->>'margin_ok')::boolean then v_reasons := v_reasons || 'margem_insuficiente'::text; end if;

    if r.cd is not null and r.cd > v_now then v_reasons := v_reasons || 'em_intervalo'::text; end if;

    v_dist := app.haversine_km(r.slat, r.slng, p_lat, p_lng);
    store_id := r.sid; store_product_id := r.spid; store_name := r.trade_name;
    payout_cents := r.pay * p_qty; travel_fee_cents := v_fee; total_cost_cents := v_cost;
    estimated_margin_cents := (v_pb->>'contribution_margin_cents')::int; min_margin_cents := (v_pb->>'min_margin_cents')::int;
    distance_km := round(v_dist::numeric, 2);
    -- estimativa simples: tempo médio informado + 3 min/km
    eta_minutes := r.avg_service_minutes + coalesce(ceil(v_dist * 3)::int, 0);
    select case when count(*) filter (where x.status in ('accepted','rejected','expired')) = 0 then 1.0
                else round(count(*) filter (where x.status = 'accepted')::numeric / count(*) filter (where x.status in ('accepted','rejected','expired')), 4) end
      into acceptance_rate
      from public.order_offers x where x.store_id = r.sid and x.offered_at > v_now - interval '30 days';
    last_accepted_at := r.la; cooldown_until := r.cd;
    eligible := cardinality(v_reasons) = 0;
    cooldown_only := v_reasons = array['em_intervalo'];
    reasons := v_reasons;
    return next;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Distribui um pedido: escolhe a próxima loja e cria a oferta (com reserva de estoque)
-- Critérios: menor custo total → menor tempo estimado → melhor desempenho →
--            há mais tempo sem receber pedido → id (desempate determinístico)
-- ---------------------------------------------------------------------
create or replace function app.distribute_order(p_order uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders; f public.order_financials; st public.platform_settings := app.settings();
  v_now timestamptz := app.now(); v_attempt int; c record; v_bypass boolean := false; v_offer uuid; v_rank int := 0;
  v_reserved int; v_selected boolean;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Pedido não encontrado'; end if;
  if o.status <> 'aguardando_distribuicao' then
    return jsonb_build_object('result', 'skipped', 'status', o.status);
  end if;
  if exists (select 1 from public.order_offers where order_id = p_order and status = 'pending') then
    return jsonb_build_object('result', 'skipped', 'reason', 'oferta_pendente');
  end if;
  select * into f from public.order_financials where order_id = p_order;

  v_attempt := o.distribution_attempts + 1;
  if v_attempt > st.max_distribution_attempts then
    update public.orders set status = 'intervencao_manual' where id = p_order;
    insert into public.order_status_history (order_id, from_status, to_status, note) values (p_order, o.status, 'intervencao_manual', 'Limite de tentativas atingido');
    perform app.notify_staff(array['ADMIN_OPERACIONAL','ATENDENTE_FLY']::public.platform_role[], 'intervencao_manual',
      'Pedido #' || o.number || ' precisa de intervenção', 'Limite de tentativas de distribuição atingido.', jsonb_build_object('order_id', p_order));
    return jsonb_build_object('result', 'manual_queue', 'reason', 'limite_tentativas');
  end if;

  for c in
    with ev as (
      select * from app.evaluate_stores(o.battery_id, o.quantity, o.lat, o.lng, o.cep, o.neighborhood, o.city, f.sale_price_cents, p_order)
    ), fl as (
      select coalesce(bool_or(eligible), false) any_el from ev
    )
    select ev.*, (ev.eligible or (not fl.any_el and st.allow_cooldown_bypass and ev.cooldown_only)) as pickable
    from ev, fl
    order by pickable desc, total_cost_cents asc, eta_minutes asc, acceptance_rate desc,
             last_accepted_at asc nulls first, store_id asc
  loop
    v_rank := v_rank + 1;
    v_selected := false;
    if v_offer is null and c.pickable then
      v_bypass := not c.eligible;
      -- Reserva atômica: só reserva se ainda houver saldo (protege contra corrida).
      -- Tudo no mesmo bloco: se a oferta falhar, a reserva é desfeita junto.
      begin
        v_reserved := null;
        update public.store_products sp set reserved_qty = sp.reserved_qty + o.quantity
          where sp.id = c.store_product_id and sp.stock_qty - sp.reserved_qty >= o.quantity and sp.active
          returning sp.reserved_qty into v_reserved;
        if v_reserved is null then
          c.reasons := c.reasons || 'sem_estoque'::text;
        else
          insert into public.order_offers (order_id, store_id, store_product_id, attempt_no, payout_cents, travel_fee_cents,
              estimated_margin_cents, distance_km, cooldown_bypass, offered_at, expires_at)
            values (p_order, c.store_id, c.store_product_id, v_attempt, c.payout_cents, c.travel_fee_cents, c.estimated_margin_cents,
              c.distance_km, v_bypass, v_now, v_now + make_interval(secs => st.offer_timeout_seconds))
            returning id into v_offer;
          insert into public.inventory_reservations (store_product_id, order_id, offer_id, qty) values (c.store_product_id, p_order, v_offer, o.quantity);
          insert into public.inventory_movements (store_product_id, store_id, kind, qty_delta, order_id, reason)
            values (c.store_product_id, c.store_id, 'reserva', 0, p_order, 'Reserva temporária para oferta');
          v_selected := true;
        end if;
      exception when unique_violation then
        v_offer := null;
        c.reasons := c.reasons || 'oferta_em_andamento'::text;
      end;
      if not v_selected then v_bypass := false; end if;
    end if;
    insert into public.order_distribution_evaluations (order_id, attempt_no, store_id, payout_cents, travel_fee_cents, total_cost_cents,
        estimated_margin_cents, distance_km, eligible, reasons, rank, selected)
      values (p_order, v_attempt, c.store_id, c.payout_cents, c.travel_fee_cents, c.total_cost_cents, c.estimated_margin_cents,
        c.distance_km, c.eligible, c.reasons, v_rank, v_selected);
  end loop;

  if v_offer is null then
    update public.orders set status = 'intervencao_manual', distribution_attempts = v_attempt where id = p_order;
    insert into public.order_status_history (order_id, from_status, to_status, note)
      values (p_order, 'aguardando_distribuicao', 'intervencao_manual', 'Nenhuma loja elegível');
    perform app.notify_staff(array['ADMIN_OPERACIONAL','ATENDENTE_FLY']::public.platform_role[], 'intervencao_manual',
      'Pedido #' || o.number || ' sem loja disponível', 'Nenhum parceiro elegível. Encaminhado para intervenção manual.', jsonb_build_object('order_id', p_order));
    perform app.audit('distribution.manual_queue', 'orders', p_order::text, jsonb_build_object('attempt', v_attempt));
    return jsonb_build_object('result', 'manual_queue', 'attempt', v_attempt);
  end if;

  update public.orders set status = 'aguardando_aceite', distribution_attempts = v_attempt, cooldown_bypassed = v_bypass where id = p_order;
  insert into public.order_status_history (order_id, from_status, to_status, note)
    values (p_order, 'aguardando_distribuicao', 'aguardando_aceite', 'Oferta enviada (tentativa ' || v_attempt || ')');
  perform app.notify_store((select store_id from public.order_offers where id = v_offer), 'novo_pedido', 'Novo pedido disponível!',
    'Você tem ' || st.offer_timeout_seconds || ' segundos para aceitar.', jsonb_build_object('offer_id', v_offer));
  perform app.audit('distribution.offer', 'orders', p_order::text, jsonb_build_object('offer_id', v_offer, 'attempt', v_attempt, 'cooldown_bypass', v_bypass));
  return jsonb_build_object('result', 'offered', 'offer_id', v_offer, 'attempt', v_attempt, 'cooldown_bypass', v_bypass);
end $$;

-- Libera a reserva de uma oferta
create or replace function app.release_reservation(p_offer uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.inventory_reservations;
begin
  select * into r from public.inventory_reservations where offer_id = p_offer and status = 'active' for update;
  if not found then return; end if;
  update public.store_products set reserved_qty = reserved_qty - r.qty where id = r.store_product_id;
  update public.inventory_reservations set status = 'released', updated_at = now() where id = r.id;
  insert into public.inventory_movements (store_product_id, store_id, kind, qty_delta, order_id, reason)
    select r.store_product_id, sp.store_id, 'liberacao', 0, r.order_id, p_reason from public.store_products sp where sp.id = r.store_product_id;
end $$;

-- Encerra uma oferta pendente (recusa/expiração) e redistribui
create or replace function app.close_offer_and_redistribute(p_offer uuid, p_status text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.order_offers; o public.orders; v_now timestamptz := app.now();
begin
  select * into x from public.order_offers where id = p_offer for update;
  if not found or x.status <> 'pending' then return jsonb_build_object('result', 'noop'); end if;
  select * into o from public.orders where id = x.order_id for update;
  update public.order_offers set status = p_status, responded_at = v_now, responded_by = auth.uid(), response_reason = p_reason where id = p_offer;
  perform app.release_reservation(p_offer, 'Oferta ' || p_status);
  if o.status = 'aguardando_aceite' then
    update public.orders set status = 'aguardando_distribuicao' where id = o.id;
    insert into public.order_status_history (order_id, from_status, to_status, note)
      values (o.id, 'aguardando_aceite', 'aguardando_distribuicao', 'Oferta ' || p_status || coalesce(': ' || p_reason, ''));
  end if;
  perform app.audit('distribution.offer_' || p_status, 'order_offers', p_offer::text, jsonb_build_object('order_id', x.order_id, 'reason', p_reason));
  if p_status = 'expired' then
    perform app.notify_store(x.store_id, 'pedido_expirado', 'Oferta expirada', 'O prazo para aceitar o pedido terminou e ele foi redirecionado.', jsonb_build_object('offer_id', p_offer));
  end if;
  perform app.notify_staff(array['ADMIN_OPERACIONAL']::public.platform_role[], 'pedido_' || p_status,
    'Pedido #' || o.number || ' ' || case p_status when 'rejected' then 'recusado' when 'expired' then 'expirou' else p_status end,
    'Redistribuindo automaticamente.', jsonb_build_object('order_id', o.id));
  return app.distribute_order(o.id);
end $$;

-- Expira ofertas vencidas e retoma pedidos parados (recuperação automática após falhas)
create or replace function app.tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := app.now(); x record; v_expired int := 0; v_resumed int := 0; v_cd int := 0;
begin
  for x in select id from public.order_offers where status = 'pending' and expires_at <= v_now order by expires_at for update skip locked loop
    perform app.close_offer_and_redistribute(x.id, 'expired', 'Sem resposta no prazo');
    v_expired := v_expired + 1;
  end loop;
  -- pedidos que ficaram sem oferta (ex.: queda do processo no meio da distribuição)
  for x in select o.id from public.orders o
           where o.status = 'aguardando_distribuicao'
             and not exists (select 1 from public.order_offers f where f.order_id = o.id and f.status = 'pending')
           order by o.created_at for update skip locked loop
    perform app.distribute_order(x.id);
    v_resumed := v_resumed + 1;
  end loop;
  -- avisa lojas cujo intervalo terminou
  for x in select s.id from public.stores s where s.cooldown_until is not null and s.cooldown_until <= v_now for update skip locked loop
    update public.stores set cooldown_until = null where id = x.id;
    perform app.notify_store(x.id, 'intervalo_finalizado', 'Sua loja está disponível', 'Sua loja está disponível para receber novos pedidos.');
    v_cd := v_cd + 1;
  end loop;
  return jsonb_build_object('expired', v_expired, 'resumed', v_resumed, 'cooldowns_finished', v_cd, 'at', v_now);
end $$;

-- ---------------------------------------------------------------------
-- Aceite (atômico e idempotente)
-- ---------------------------------------------------------------------
create or replace function app.accept_offer(p_offer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.order_offers; o public.orders; st public.platform_settings := app.settings(); v_now timestamptz := app.now();
begin
  select * into x from public.order_offers where id = p_offer for update;
  if not found then raise exception 'Oferta não encontrada' using errcode = 'P0002'; end if;
  if not app.is_store_member(x.store_id, array['LOJISTA_OWNER','LOJISTA_GERENTE','LOJISTA_ATENDENTE']::public.store_role[]) then
    raise exception 'Sem permissão para esta oferta' using errcode = '42501';
  end if;
  if x.status = 'accepted' then return jsonb_build_object('result', 'already_accepted', 'order_id', x.order_id); end if;
  if x.status <> 'pending' then raise exception 'Esta oferta não está mais disponível (%).', x.status using errcode = 'P0001'; end if;
  if x.expires_at <= v_now then
    perform app.close_offer_and_redistribute(p_offer, 'expired', 'Tentativa de aceite após o prazo');
    raise exception 'O prazo para aceitar este pedido terminou.' using errcode = 'P0001';
  end if;
  select * into o from public.orders where id = x.order_id for update;
  if o.status <> 'aguardando_aceite' or o.store_id is not null then
    raise exception 'Pedido não está mais aguardando aceite.' using errcode = 'P0001';
  end if;

  update public.order_offers set status = 'accepted', responded_at = v_now, responded_by = auth.uid() where id = p_offer;
  -- confirma a reserva: baixa definitiva do estoque
  perform set_config('app.engine_stock', 'on', true);
  update public.store_products set stock_qty = stock_qty - o.quantity, reserved_qty = reserved_qty - o.quantity where id = x.store_product_id;
  perform set_config('app.engine_stock', '', true);
  update public.inventory_reservations set status = 'consumed', updated_at = now() where offer_id = p_offer;
  insert into public.inventory_movements (store_product_id, store_id, kind, qty_delta, stock_after, order_id, reason, created_by)
    select x.store_product_id, x.store_id, 'baixa', -o.quantity, sp.stock_qty, o.id, 'Pedido #' || o.number || ' aceito', auth.uid()
    from public.store_products sp where sp.id = x.store_product_id;

  update public.orders set status = 'aceito', store_id = x.store_id, assigned_at = v_now, payout_cents = x.payout_cents,
    travel_fee_cents = x.travel_fee_cents, payout_status = 'aguardando_conclusao' where id = o.id;
  -- snapshot financeiro imutável
  update public.order_financials set payout_cents = x.payout_cents, travel_fee_cents = x.travel_fee_cents,
    estimated_margin_cents = x.estimated_margin_cents,
    snapshot = snapshot || jsonb_build_object('accepted_offer', x.id, 'accepted_at', v_now, 'store_id', x.store_id),
    locked_at = v_now where order_id = o.id;
  insert into public.order_status_history (order_id, from_status, to_status, changed_by, note)
    values (o.id, 'aguardando_aceite', 'aceito', auth.uid(), 'Pedido aceito pela loja');
  -- intervalo de distribuição (horário do servidor)
  update public.stores set cooldown_until = v_now + make_interval(mins => st.cooldown_minutes), last_accepted_at = v_now where id = x.store_id;

  perform app.notify_staff(array['ADMIN_OPERACIONAL','ATENDENTE_FLY']::public.platform_role[], 'pedido_aceito',
    'Pedido #' || o.number || ' aceito', 'Pedido aceito por um parceiro.', jsonb_build_object('order_id', o.id));
  perform app.enqueue('webhook.order_accepted', jsonb_build_object('order_id', o.id), 'order_accepted:' || o.id);
  perform app.audit('distribution.accept', 'orders', o.id::text, jsonb_build_object('offer_id', p_offer, 'store_id', x.store_id));
  return jsonb_build_object('result', 'accepted', 'order_id', o.id, 'cooldown_until', v_now + make_interval(mins => st.cooldown_minutes));
end $$;

create or replace function app.reject_offer(p_offer uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.order_offers;
begin
  select * into x from public.order_offers where id = p_offer;
  if not found then raise exception 'Oferta não encontrada' using errcode = 'P0002'; end if;
  if not app.is_store_member(x.store_id, array['LOJISTA_OWNER','LOJISTA_GERENTE','LOJISTA_ATENDENTE']::public.store_role[]) then
    raise exception 'Sem permissão para esta oferta' using errcode = '42501';
  end if;
  if x.status <> 'pending' then return jsonb_build_object('result', 'noop', 'status', x.status); end if;
  return app.close_offer_and_redistribute(p_offer, 'rejected', left(coalesce(nullif(trim(p_reason), ''), 'Recusado pela loja'), 300));
end $$;

-- ---------------------------------------------------------------------
-- Transições de status (máquina de estados validada no servidor)
-- ---------------------------------------------------------------------
create or replace function app.allowed_transition(p_from public.order_status, p_to public.order_status, p_mode text) returns boolean
language sql immutable as $$
  select case p_from
    when 'aceito' then p_to in ('em_preparacao')
    when 'em_preparacao' then case when p_mode = 'retirada' then p_to = 'finalizado' else p_to = 'em_deslocamento' end
    when 'em_deslocamento' then p_to in ('no_local')
    when 'no_local' then case when p_mode = 'entrega' then p_to = 'finalizado' else p_to = 'em_instalacao' end
    when 'em_instalacao' then p_to in ('finalizado')
    else false end
$$;

create or replace function app.complete_order_effects(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order;
  update public.orders set payout_status = 'aguardando_validacao', completed_at = coalesce(completed_at, app.now()) where id = p_order;
  insert into public.financial_transactions (kind, account, order_id, store_id, amount_cents, description, idempotency_key)
    values ('repasse_devido', 'store_payable', p_order, o.store_id, o.payout_cents + o.travel_fee_cents,
            'Repasse do pedido #' || o.number, 'payout_due:' || p_order)
    on conflict (idempotency_key) do nothing;
  perform app.enqueue('webhook.order_completed', jsonb_build_object('order_id', p_order), 'order_completed:' || p_order);
end $$;

create or replace function app.advance_order(p_order uuid, p_to public.order_status, p_note text default null, p_code text default null,
  p_serial text default null, p_used_collected boolean default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_driver boolean := false;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Pedido não encontrado' using errcode = 'P0002'; end if;
  select exists (select 1 from public.delivery_drivers d where d.id = o.driver_id and d.user_id = auth.uid() and d.active) into v_driver;
  if not (app.is_store_member(o.store_id) or v_driver or app.is_ops()) then
    raise exception 'Sem permissão para este pedido' using errcode = '42501';
  end if;
  if o.status = p_to then return jsonb_build_object('result', 'noop'); end if;
  if not app.allowed_transition(o.status, p_to, o.service_mode) then
    raise exception 'Mudança de etapa não permitida: % → %', o.status, p_to using errcode = 'P0001';
  end if;
  if p_to = 'finalizado' then
    if p_code is not null and p_code <> o.delivery_code then
      raise exception 'Código de entrega incorreto.' using errcode = 'P0001';
    end if;
    update public.orders set delivery_confirmed_at = app.now(), delivery_confirmed_by_code = (p_code is not null),
      battery_serial = coalesce(p_serial, battery_serial), used_battery_collected = coalesce(p_used_collected, used_battery_collected)
      where id = p_order;
  end if;
  update public.orders set status = p_to where id = p_order;
  insert into public.order_status_history (order_id, from_status, to_status, changed_by, note) values (p_order, o.status, p_to, auth.uid(), p_note);
  if p_to = 'finalizado' then perform app.complete_order_effects(p_order); end if;
  return jsonb_build_object('result', 'ok', 'status', p_to);
end $$;

-- Cancelamento: libera reserva / devolve estoque e estorna lançamentos
create or replace function app.cancel_order(p_order uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; x public.order_offers; r public.inventory_reservations;
begin
  if not app.is_staff(array['ADMIN_OPERACIONAL','ATENDENTE_FLY']::public.platform_role[]) then
    raise exception 'Somente a equipe FlyBaterias pode cancelar pedidos.' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Informe o motivo do cancelamento.'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.status in ('cancelado','finalizado') then raise exception 'Pedido já está %', o.status; end if;
  for x in select * from public.order_offers where order_id = p_order and status = 'pending' for update loop
    update public.order_offers set status = 'cancelled', responded_at = app.now(), response_reason = 'Pedido cancelado' where id = x.id;
    perform app.release_reservation(x.id, 'Pedido cancelado');
  end loop;
  select * into r from public.inventory_reservations where order_id = p_order and status = 'consumed' for update;
  if found then
    perform set_config('app.engine_stock', 'on', true);
    update public.store_products set stock_qty = stock_qty + r.qty where id = r.store_product_id;
    perform set_config('app.engine_stock', '', true);
    update public.inventory_reservations set status = 'returned', updated_at = now() where id = r.id;
    insert into public.inventory_movements (store_product_id, store_id, kind, qty_delta, order_id, reason, created_by)
      select r.store_product_id, sp.store_id, 'devolucao', r.qty, p_order, 'Pedido cancelado', auth.uid() from public.store_products sp where sp.id = r.store_product_id;
  end if;
  update public.orders set status = 'cancelado', cancelled_at = app.now(), cancel_reason = p_reason,
    payout_status = case when payout_status in ('aguardando_conclusao') then 'estornado'::public.payout_status else payout_status end
    where id = p_order;
  insert into public.order_status_history (order_id, from_status, to_status, changed_by, note) values (p_order, o.status, 'cancelado', auth.uid(), p_reason);
  if o.store_id is not null then
    perform app.notify_store(o.store_id, 'pedido_cancelado', 'Pedido #' || o.number || ' cancelado', p_reason, jsonb_build_object('order_id', p_order));
  end if;
  perform app.audit('order.cancel', 'orders', p_order::text, jsonb_build_object('reason', p_reason, 'from', o.status));
  return jsonb_build_object('result', 'cancelled');
end $$;

-- Atribuição manual pelo administrador (com motivo), respeitando estoque
create or replace function app.manual_assign(p_order uuid, p_store uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; sp public.store_products; st public.platform_settings := app.settings(); v_now timestamptz := app.now();
  v_offer uuid; v_fee int; f public.order_financials; s public.stores;
begin
  if not app.is_ops() then raise exception 'Somente administradores.' using errcode = '42501'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Informe o motivo da atribuição manual.'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.status not in ('intervencao_manual','aguardando_distribuicao') then raise exception 'Pedido não está disponível para atribuição (%)', o.status; end if;
  select * into s from public.stores where id = p_store;
  if s.status <> 'approved' or s.admin_block_distribution then raise exception 'Loja não aprovada ou bloqueada.'; end if;
  select * into sp from public.store_products where store_id = p_store and battery_id = o.battery_id and active for update;
  if not found then raise exception 'A loja não possui este produto ativo no catálogo.'; end if;
  if sp.stock_qty - sp.reserved_qty < o.quantity then raise exception 'A loja não possui estoque suficiente.'; end if;
  if exists (select 1 from public.order_offers where store_id = p_store and status = 'pending') then raise exception 'A loja já possui uma oferta aguardando resposta.'; end if;
  if exists (select 1 from public.order_offers where order_id = p_order and store_id = p_store) then
    raise exception 'Esta loja já recebeu este pedido anteriormente.';
  end if;
  v_fee := coalesce(app.store_coverage_fee(p_store, o.lat, o.lng, o.cep, o.neighborhood, o.city), 0);
  select * into f from public.order_financials where order_id = p_order;
  update public.store_products set reserved_qty = reserved_qty + o.quantity where id = sp.id;
  insert into public.order_offers (order_id, store_id, store_product_id, attempt_no, payout_cents, travel_fee_cents, estimated_margin_cents,
      manual, offered_at, expires_at, response_reason)
    values (p_order, p_store, sp.id, o.distribution_attempts + 1, sp.payout_cents * o.quantity, v_fee,
      f.sale_price_cents - sp.payout_cents * o.quantity - v_fee, true, v_now, v_now + make_interval(secs => st.offer_timeout_seconds), p_reason)
    returning id into v_offer;
  insert into public.inventory_reservations (store_product_id, order_id, offer_id, qty) values (sp.id, p_order, v_offer, o.quantity);
  update public.orders set status = 'aguardando_aceite', distribution_attempts = distribution_attempts + 1 where id = p_order;
  insert into public.order_status_history (order_id, from_status, to_status, changed_by, note) values (p_order, o.status, 'aguardando_aceite', auth.uid(), 'Atribuição manual: ' || p_reason);
  perform app.notify_store(p_store, 'novo_pedido', 'Novo pedido disponível!', 'Pedido direcionado pela FlyBaterias.', jsonb_build_object('offer_id', v_offer));
  perform app.audit('distribution.manual_assign', 'orders', p_order::text, jsonb_build_object('store_id', p_store, 'reason', p_reason));
  return jsonb_build_object('result', 'offered', 'offer_id', v_offer);
end $$;
