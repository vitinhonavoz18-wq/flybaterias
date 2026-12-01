-- =====================================================================
-- 0015 Ranking de competitividade (anonimizado), simulação de preço,
-- conquistas, dados de venda/comissão no popup e visão identificada (admin).
-- Somente aditiva: regras do motor (menor custo total + desempates) não mudam.
-- =====================================================================

-- Histórico de posições (evolução e alertas de mudança)
create table public.store_rank_snapshots (
  id bigint generated always as identity primary key,
  store_product_id uuid not null references public.store_products(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  rank int not null,
  total int not null,
  captured_at timestamptz not null default now()
);
create index store_rank_snapshots_sp_idx on public.store_rank_snapshots (store_product_id, captured_at desc);
alter table public.store_rank_snapshots enable row level security;
create policy rank_snapshots_member on public.store_rank_snapshots for select to authenticated using (app.is_store_member(store_id) or app.is_staff());
revoke insert, update, delete on public.store_rank_snapshots from anon, authenticated;
revoke all on public.store_rank_snapshots from anon;

-- Limite de simulações (evita descobrir o preço exato de concorrentes por tentativa e erro)
create table public.price_simulations (
  id bigint generated always as identity primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  store_product_id uuid not null,
  created_by uuid,
  created_at timestamptz not null default now()
);
create index price_simulations_store_idx on public.price_simulations (store_id, created_at desc);
alter table public.price_simulations enable row level security;
revoke all on public.price_simulations from anon, authenticated;

create index if not exists store_products_battery_active_idx on public.store_products (battery_id) where active;

-- Preço final efetivo de cada oferta de produto: repasse + menor taxa de deslocamento da loja
-- (o que o cliente efetivamente "custa" para a plataforma; mesmo critério do motor).
create or replace function app.competitive_pool(p_battery uuid) returns table (
  store_product_id uuid, store_id uuid, effective_cents int, is_demo boolean, installs boolean, collects boolean, cities text[], available int, stock_ok boolean)
language sql stable security definer set search_path = '' as $$
  select sp.id, sp.store_id,
         sp.payout_cents + coalesce((select min(a.travel_fee_cents) from public.store_service_areas a where a.store_id = sp.store_id), 0),
         s.is_demo, sp.includes_installation, sp.collects_used_battery,
         coalesce((select array_agg(distinct lower(coalesce(a.city, s.city))) from public.store_service_areas a where a.store_id = sp.store_id), array[lower(s.city)]),
         sp.stock_qty - sp.reserved_qty, (sp.stock_qty - sp.reserved_qty) > 0
  from public.store_products sp join public.stores s on s.id = sp.store_id
  where sp.battery_id = p_battery and sp.active and s.status = 'approved' and not s.admin_block_distribution
$$;

-- Posição de um produto da loja entre ofertas EQUIVALENTES (mesma bateria do catálogo = mesma
-- marca/modelo/Ah/tecnologia/polaridade/garantia; mesmas condições de instalação e recolhimento;
-- mesma região; com estoque; demo só compara com demo).
create or replace function app.product_rank(p_store_product uuid, p_override_cents int default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me record; v_battery uuid; v_eff int; v_rank int; v_total int; v_band jsonb := null; v_peers int[];
begin
  select sp.battery_id into v_battery from public.store_products sp where sp.id = p_store_product;
  select * into me from app.competitive_pool(v_battery) p where p.store_product_id = p_store_product;
  if not found then return jsonb_build_object('eligible', false); end if;
  v_eff := coalesce(p_override_cents + (me.effective_cents - (select payout_cents from public.store_products where id = p_store_product)), me.effective_cents);
  select coalesce(array_agg(p.effective_cents order by p.effective_cents), '{}') into v_peers
  from app.competitive_pool(v_battery) p
  where p.store_id <> me.store_id and p.is_demo = me.is_demo and p.installs = me.installs and p.collects = me.collects
    and p.stock_ok and p.cities && me.cities;
  v_total := cardinality(v_peers) + 1;
  v_rank := 1 + (select count(*) from unnest(v_peers) x where x < v_eff);
  -- Faixa competitiva só com 5+ participantes, arredondada a R$ 10 (nunca um preço individual)
  if v_total >= 5 then
    v_band := jsonb_build_object(
      'min_cents', (floor(v_peers[1] / 1000.0) * 1000)::int,
      'max_cents', (ceil(v_peers[greatest(1, ceil(cardinality(v_peers) * 0.25)::int)] / 1000.0) * 1000)::int);
  end if;
  return jsonb_build_object('eligible', true, 'rank', v_rank, 'total', v_total, 'effective_cents', v_eff, 'stock_ok', me.stock_ok,
    'tier', case when v_total = 1 then 'unico' when v_rank = 1 then 'lider' when v_rank <= greatest(2, ceil(v_total / 2.0)) then 'competitivo' else 'acima' end,
    'band', v_band);
end $$;

-- Ranking da própria loja (somente dados próprios + posições anônimas)
create or replace function public.store_competitiveness(p_store uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r record; v_items jsonb := '[]'::jsonb; v_rank jsonb; v_prev record; v_offers record;
begin
  if not (app.is_store_member(p_store) or app.is_staff()) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  for r in
    select sp.id, sp.payout_cents, sp.stock_qty - sp.reserved_qty available, sp.active, b.id battery_id, br.name brand, b.model, b.sku,
           b.ampere_hours, b.technology, b.polarity, b.warranty_months, sp.updated_at
    from public.store_products sp join public.batteries b on b.id = sp.battery_id join public.brands br on br.id = b.brand_id
    where sp.store_id = p_store order by br.name, b.ampere_hours, b.model
  loop
    v_rank := app.product_rank(r.id);
    select rank, total into v_prev from public.store_rank_snapshots where store_product_id = r.id
      and captured_at < now() - interval '20 minutes' order by captured_at desc limit 1;
    v_items := v_items || jsonb_build_object(
      'store_product_id', r.id, 'label', r.brand || ' ' || r.model, 'brand', r.brand, 'sku', r.sku, 'ampere_hours', r.ampere_hours,
      'technology', r.technology, 'polarity', r.polarity, 'warranty_months', r.warranty_months,
      'payout_cents', r.payout_cents, 'available', r.available, 'active', r.active, 'updated_at', r.updated_at,
      'ranking', v_rank,
      'previous_rank', v_prev.rank,
      'podium', case when (v_rank->>'eligible')::boolean then (
        select jsonb_agg(jsonb_build_object('position', g, 'self', g = (v_rank->>'rank')::int,
          'label', case when g = (v_rank->>'rank')::int then 'Sua loja' else 'Parceiro anônimo' end,
          'relation', case when g = (v_rank->>'rank')::int then 'voce' when g < (v_rank->>'rank')::int then 'mais_competitivo' else 'acima' end))
        from generate_series(1, least((v_rank->>'total')::int, greatest(5, (v_rank->>'rank')::int))) g) end);
  end loop;
  select count(*) total, count(*) filter (where status = 'accepted') accepted into v_offers
    from public.order_offers where store_id = p_store and offered_at > now() - interval '30 days';
  return jsonb_build_object('items', v_items,
    'summary', jsonb_build_object(
      'products', jsonb_array_length(v_items),
      'competitive', (select count(*) from jsonb_array_elements(v_items) i where i->'ranking'->>'tier' in ('lider','competitivo','unico')),
      'first_place', (select count(*) from jsonb_array_elements(v_items) i where (i->'ranking'->>'rank')::int = 1 and (i->'ranking'->>'total')::int > 1),
      'above', (select count(*) from jsonb_array_elements(v_items) i where i->'ranking'->>'tier' = 'acima'),
      'improved', (select count(*) from jsonb_array_elements(v_items) i where i->>'previous_rank' is not null and (i->'ranking'->>'rank')::int < (i->>'previous_rank')::int),
      'worsened', (select count(*) from jsonb_array_elements(v_items) i where i->>'previous_rank' is not null and (i->'ranking'->>'rank')::int > (i->>'previous_rank')::int),
      'avg_position', (select round(avg((i->'ranking'->>'rank')::numeric), 1) from jsonb_array_elements(v_items) i where (i->'ranking'->>'eligible')::boolean),
      'offers_30d', v_offers.total, 'accepted_30d', v_offers.accepted,
      'acceptance_rate', case when v_offers.total > 0 then round(v_offers.accepted::numeric / v_offers.total, 2) end),
    'achievements', app.store_achievements(p_store),
    'note', 'Posição = prioridade de oportunidade entre parceiros aptos, não garantia de venda. Concorrentes são anônimos.');
end $$;

-- Simulação do próprio preço (não altera nada; limitada para não revelar preços de terceiros)
create or replace function public.simulate_price(p_store_product uuid, p_payout_cents int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_store uuid; v_used int;
begin
  select store_id into v_store from public.store_products where id = p_store_product;
  if v_store is null or not app.is_store_member(v_store, array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[]) then
    raise exception 'Sem permissão' using errcode = '42501'; end if;
  if p_payout_cents is null or p_payout_cents < 100 or p_payout_cents > 1000000 then raise exception 'Informe um valor válido.'; end if;
  select count(*) into v_used from public.price_simulations where store_id = v_store and created_at > now() - interval '1 day';
  if v_used >= 40 then raise exception 'Limite diário de simulações atingido (40). Tente amanhã ou altere o preço diretamente.'; end if;
  insert into public.price_simulations (store_id, store_product_id, created_by) values (v_store, p_store_product, auth.uid());
  return app.product_rank(p_store_product, (round(p_payout_cents / 500.0) * 500)::int) || jsonb_build_object('rounded_to_cents', 500, 'remaining_today', 39 - v_used);
end $$;

-- Conquistas calculadas apenas com dados reais da loja
create or replace function app.store_achievements(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o record; v_first int; v_top3 int; v_ranked int; v_fin int; v_acc int;
begin
  select count(*) total, count(*) filter (where status = 'accepted') accepted,
         avg(extract(epoch from responded_at - offered_at)) filter (where status = 'accepted') resp
    into o from public.order_offers where store_id = p_store and offered_at > now() - interval '30 days';
  select count(*) filter (where (app.product_rank(id)->>'rank')::int = 1 and (app.product_rank(id)->>'total')::int > 1),
         count(*) filter (where (app.product_rank(id)->>'rank')::int <= 3 and (app.product_rank(id)->>'total')::int > 3),
         count(*) filter (where (app.product_rank(id)->>'total')::int > 1)
    into v_first, v_top3, v_ranked from public.store_products where store_id = p_store and active;
  select count(*) filter (where status = 'finalizado'), count(*) into v_fin, v_acc
    from public.orders where store_id = p_store and assigned_at > now() - interval '30 days' and status not in ('aguardando_aceite','aguardando_distribuicao');
  return jsonb_build_array(
    jsonb_build_object('key', 'lider', 'label', 'Líder de competitividade', 'earned', v_ranked >= 1 and v_first::numeric / v_ranked >= 0.5, 'criteria', '1º lugar em pelo menos metade dos produtos com concorrência'),
    jsonb_build_object('key', 'top3', 'label', 'Top 3 da categoria', 'earned', v_top3 >= 1, 'criteria', 'Entre os 3 primeiros em um produto com 4+ parceiros'),
    jsonb_build_object('key', 'rapido', 'label', 'Atendimento rápido', 'earned', o.accepted >= 5 and o.resp <= 30, 'criteria', 'Aceite médio em até 30 s (mín. 5 aceites em 30 dias)'),
    jsonb_build_object('key', 'conclusao', 'label', 'Alta taxa de conclusão', 'earned', v_acc >= 5 and v_fin::numeric / v_acc >= 0.9, 'criteria', '90%+ dos pedidos aceitos finalizados (mín. 5 em 30 dias)'),
    jsonb_build_object('key', 'destaque', 'label', 'Parceiro destaque', 'earned', o.total >= 10 and o.accepted::numeric / o.total >= 0.8, 'criteria', 'Aceita 80%+ das oportunidades (mín. 10 em 30 dias)'));
end $$;

-- Visão identificada para a administração (somente equipe FlyBaterias)
create or replace function public.admin_competitiveness(p_battery uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_staff() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'battery_id', b.id, 'label', br.name || ' ' || b.model, 'sku', b.sku, 'ampere_hours', b.ampere_hours, 'technology', b.technology,
      'offers', (select coalesce(jsonb_agg(jsonb_build_object(
          'store_id', s.id, 'store', s.trade_name, 'city', s.city, 'online', s.is_online, 'payout_cents', sp.payout_cents,
          'effective_cents', (app.product_rank(sp.id)->>'effective_cents')::int, 'rank', (app.product_rank(sp.id)->>'rank')::int,
          'total', (app.product_rank(sp.id)->>'total')::int, 'available', sp.stock_qty - sp.reserved_qty, 'updated_at', sp.updated_at,
          'last_change', (select jsonb_build_object('old', h.old_payout_cents, 'new', h.new_payout_cents, 'at', h.changed_at)
                          from public.product_price_history h where h.store_product_id = sp.id order by h.changed_at desc limit 1))
          order by (app.product_rank(sp.id)->>'effective_cents')::int), '[]'::jsonb)
        from public.store_products sp join public.stores s on s.id = sp.store_id
        where sp.battery_id = b.id and sp.active and s.status = 'approved'))
      order by br.name, b.ampere_hours)
    from public.batteries b join public.brands br on br.id = b.brand_id
    where (p_battery is null or b.id = p_battery)
      and exists (select 1 from public.store_products sp where sp.battery_id = b.id and sp.active)), '[]'::jsonb);
end $$;

-- Foto horária das posições + aviso único quando a posição muda
create or replace function app.rank_snapshot() returns int
language plpgsql security definer set search_path = '' as $$
declare r record; v jsonb; v_prev int; v_changed jsonb := '{}'::jsonb; v_n int := 0; k text;
begin
  for r in select sp.id, sp.store_id from public.store_products sp join public.stores s on s.id = sp.store_id
           where sp.active and s.status = 'approved' loop
    v := app.product_rank(r.id);
    if not (v->>'eligible')::boolean then continue; end if;
    select rank into v_prev from public.store_rank_snapshots where store_product_id = r.id order by captured_at desc limit 1;
    insert into public.store_rank_snapshots (store_product_id, store_id, rank, total) values (r.id, r.store_id, (v->>'rank')::int, (v->>'total')::int);
    v_n := v_n + 1;
    if v_prev is not null and v_prev <> (v->>'rank')::int and (v->>'total')::int > 1 then
      v_changed := jsonb_set(v_changed, array[r.store_id::text], to_jsonb(coalesce((v_changed->>r.store_id::text)::int, 0) + 1));
    end if;
  end loop;
  for k in select jsonb_object_keys(v_changed) loop
    perform app.notify_store(k::uuid, 'ranking', 'Sua posição competitiva mudou',
      (v_changed->>k) || ' produto(s) mudaram de posição. Veja o Ranking de competitividade.', jsonb_build_object('link', '/painel/ranking'),
      array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[]);
  end loop;
  delete from public.store_rank_snapshots where captured_at < now() - interval '90 days';
  delete from public.price_simulations where created_at < now() - interval '7 days';
  return v_n;
end $$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('flyb-rank-snapshot', '23 * * * *', 'select app.rank_snapshot()');
  end if;
end $$;

-- Popup: venda, comissão FlyBaterias e líquido da loja + observações (dados pessoais só após o aceite)
create or replace function public.my_offers(p_store uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_store_member(p_store) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  perform app.tick();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'offer_id', x.id, 'order_number', o.number, 'offered_at', x.offered_at, 'expires_at', x.expires_at, 'server_now', app.now(),
      'vehicle', jsonb_build_object('make', o.vehicle_make, 'model', o.vehicle_model, 'year', o.vehicle_year, 'version', o.vehicle_version, 'engine', o.vehicle_engine, 'start_stop', o.vehicle_start_stop),
      'product', jsonb_build_object('brand', b.name, 'model', bt.model, 'sku', bt.sku, 'ampere_hours', bt.ampere_hours, 'technology', bt.technology, 'polarity', bt.polarity),
      'quantity', o.quantity, 'neighborhood', o.neighborhood, 'city', o.city, 'distance_km', x.distance_km,
      'payout_cents', x.payout_cents, 'travel_fee_cents', x.travel_fee_cents,
      'sale_price_cents', f.sale_price_cents,
      'commission_cents', case when f.sale_price_cents is not null then f.sale_price_cents - x.payout_cents - coalesce(x.travel_fee_cents, 0) end,
      'net_cents', x.payout_cents + coalesce(x.travel_fee_cents, 0),
      'service_mode', o.service_mode, 'requested_deadline', o.requested_deadline, 'priority', o.priority,
      'payment_method', o.payment_method, 'amount_to_collect_cents', o.amount_to_collect_cents, 'manual', x.manual,
      'notes', left(o.notes, 300)) order by x.offered_at)
    from public.order_offers x
    join public.orders o on o.id = x.order_id
    join public.batteries bt on bt.id = o.battery_id
    join public.brands b on b.id = bt.brand_id
    left join public.order_financials f on f.order_id = o.id
    where x.store_id = p_store and x.status = 'pending'), '[]'::jsonb);
end $$;

revoke execute on function app.competitive_pool(uuid), app.product_rank(uuid, int), app.store_achievements(uuid), app.rank_snapshot() from public, anon, authenticated;
revoke execute on function public.store_competitiveness(uuid), public.simulate_price(uuid, int), public.admin_competitiveness(uuid) from public, anon;
grant execute on function public.store_competitiveness(uuid), public.simulate_price(uuid, int), public.admin_competitiveness(uuid) to authenticated;

-- Desempenho comercial da própria loja por período (dados reais; venda/comissão conforme regra atual)
create or replace function public.store_sales_summary(p_store uuid, p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_from timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365)); o record; f record;
begin
  if not (app.is_store_member(p_store, array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[]) or app.is_staff()) then
    raise exception 'Sem permissão' using errcode = '42501'; end if;
  select count(*) received, count(*) filter (where status = 'accepted') accepted, count(*) filter (where status = 'rejected') rejected,
         count(*) filter (where status = 'expired') expired
    into o from public.order_offers where store_id = p_store and offered_at >= v_from;
  select count(*) finished, coalesce(sum(fi.sale_price_cents), 0) gross, coalesce(sum(od.payout_cents + coalesce(od.travel_fee_cents, 0)), 0) net,
         round(avg(fi.sale_price_cents))::int avg_ticket, round(avg(extract(epoch from od.completed_at - od.assigned_at) / 60))::int avg_minutes
    into f from public.orders od left join public.order_financials fi on fi.order_id = od.id
    where od.store_id = p_store and od.status = 'finalizado' and od.completed_at >= v_from;
  return jsonb_build_object('days', p_days,
    'received', o.received, 'accepted', o.accepted, 'rejected', o.rejected, 'expired', o.expired, 'finished', f.finished,
    'conversion', case when o.received > 0 then round(f.finished::numeric / o.received, 3) end,
    'gross_cents', f.gross, 'net_cents', f.net, 'commission_cents', f.gross - f.net, 'avg_ticket_cents', f.avg_ticket, 'avg_service_minutes', f.avg_minutes,
    'top_products', coalesce((select jsonb_agg(t) from (
        select br.name || ' ' || b.model label, count(*) qty from public.orders od join public.batteries b on b.id = od.battery_id join public.brands br on br.id = b.brand_id
        where od.store_id = p_store and od.status = 'finalizado' and od.completed_at >= v_from group by 1 order by 2 desc limit 5) t), '[]'::jsonb));
end $$;
revoke execute on function public.store_sales_summary(uuid, int) from public, anon;
grant execute on function public.store_sales_summary(uuid, int) to authenticated;
