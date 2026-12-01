-- =====================================================================
-- 0013 Rotinas automáticas (pg_cron 1/min), entrega ao n8n por ticket,
-- checklist/diagnóstico do lojista, snapshot executivo, assistentes de IA
-- e funções da Central de Automações.
-- =====================================================================

-- Backoff progressivo: base * 2^tentativas, limitado ao máximo
create or replace function app.backoff(p_attempts int) returns interval
language sql stable set search_path = '' as $$
  select make_interval(secs => least(coalesce((app.setting('retry')->>'max_seconds')::int, 3600),
                                     coalesce((app.setting('retry')->>'base_seconds')::int, 30) * power(2, greatest(p_attempts - 1, 0))))
$$;

-- Falha de um evento: nova tentativa ou fila de intervenção (dead letter)
create or replace function app.event_failed(p_id bigint, p_error text, p_retryable boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.automation_events;
begin
  select * into e from public.automation_events where id = p_id for update;
  if not found or e.status in ('processed','skipped','dead') then return; end if;
  if p_retryable and e.attempts < e.max_attempts then
    update public.automation_events set status = 'pending', delivery_id = null, last_error = left(p_error, 500),
      next_attempt_at = now() + app.backoff(e.attempts) where id = p_id;
  else
    update public.automation_events set status = 'dead', delivery_id = null, last_error = left(p_error, 500) where id = p_id;
    perform app.raise_alert('event_dead:' || p_id, 'automacao_falha', 'alta', 'Automação falhou: ' || e.event_type,
      'Evento #' || p_id || ' esgotou as tentativas (' || e.attempts || '). Último erro: ' || coalesce(left(p_error, 200), '—'),
      e.store_id, null, jsonb_build_object('event_id', p_id), true);
  end if;
end $$;

-- Requisição HTTP assíncrona (pg_net). Sem a extensão (ambiente de teste), apenas registra.
create or replace function app.http_post_json(p_url text, p_body jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  if exists (select 1 from pg_extension where extname = 'pg_net') then
    execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 10000)'
      into v_id using p_url, p_body, '{"Content-Type": "application/json", "User-Agent": "FlyBaterias-Automation/1"}'::jsonb;
  end if;
  return v_id;
end $$;
revoke execute on function app.http_post_json(text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- FB-CORE-001/003: entrega de eventos ao n8n (lote + ticket de uso único)
-- ---------------------------------------------------------------------
create or replace function app.automation_dispatch() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cfg jsonb := app.setting('n8n'); v_ids bigint[]; v_token text; v_delivery uuid; v_req bigint; v_expired int := 0; d record;
begin
  -- 1) Recupera entregas vencidas (n8n caiu, timeout, execução interrompida)
  for d in select * from public.automation_deliveries where status in ('sent','opened') and lease_until < now() for update skip locked loop
    update public.automation_deliveries set status = 'expired' where id = d.id;
    perform app.event_failed(x, 'Entrega ao n8n não confirmada dentro do prazo', true) from unnest(d.event_ids) x;
    v_expired := v_expired + 1;
  end loop;
  if not coalesce((cfg->>'enabled')::boolean, false) then
    return jsonb_build_object('dispatched', 0, 'expired', v_expired, 'reason', 'n8n_disabled');
  end if;
  -- 2) Novo lote (sem disputa entre execuções concorrentes)
  select array_agg(id order by id) into v_ids from (
    select id from public.automation_events where status = 'pending' and next_attempt_at <= now()
    order by id limit coalesce((cfg->>'batch_size')::int, 50) for update skip locked) s;
  if v_ids is null then return jsonb_build_object('dispatched', 0, 'expired', v_expired); end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.automation_deliveries (token_hash, event_ids, lease_until)
    values (encode(extensions.digest(v_token, 'sha256'), 'hex'), v_ids, now() + make_interval(secs => coalesce((cfg->>'lease_seconds')::int, 300)))
    returning id into v_delivery;
  update public.automation_events set status = 'delivering', delivery_id = v_delivery, attempts = attempts + 1 where id = any(v_ids);
  v_req := app.http_post_json(cfg->>'webhook_url', jsonb_build_object('delivery_id', v_delivery, 'token', v_token, 'count', cardinality(v_ids), 'version', 1));
  update public.automation_deliveries set http_request_id = v_req where id = v_delivery;
  return jsonb_build_object('dispatched', cardinality(v_ids), 'delivery_id', v_delivery, 'expired', v_expired);
end $$;

-- O n8n abre a entrega com o ticket (o corpo do webhook não é confiável: tudo vem daqui)
create or replace function public.automation_delivery_open(p_delivery uuid, p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.automation_deliveries;
begin
  select * into d from public.automation_deliveries where id = p_delivery for update;
  if not found or d.token_hash <> encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  if d.status not in ('sent','opened') or d.lease_until < now() then raise exception 'delivery_expired' using errcode = '22023'; end if;
  update public.automation_deliveries set status = 'opened', opened_at = coalesce(opened_at, now()) where id = d.id;
  return jsonb_build_object(
    'delivery_id', d.id,
    'app_url', 'https://parceiros.flybaterias.conectfly.com.br',
    'channels', app.setting('channels'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'type', e.event_type, 'version', e.event_version,
        'correlation_id', e.correlation_id, 'aggregate_id', e.aggregate_id, 'store_id', e.store_id, 'attempt', e.attempts,
        'created_at', e.created_at, 'payload', e.payload) order by e.id)
      from public.automation_events e where e.id = any(d.event_ids) and e.status = 'delivering' and e.delivery_id = d.id), '[]'::jsonb));
end $$;

-- O n8n confirma o resultado de cada evento
create or replace function public.automation_delivery_complete(p_delivery uuid, p_token text, p_results jsonb, p_execution text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.automation_deliveries; r jsonb; v_ok int := 0; v_fail int := 0; v_skip int := 0; v_seen bigint[] := '{}'; x bigint;
begin
  select * into d from public.automation_deliveries where id = p_delivery for update;
  if not found or d.token_hash <> encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') then
    raise exception 'unauthorized' using errcode = '42501';
  end if;
  if d.status = 'completed' then return jsonb_build_object('result', 'already_completed'); end if; -- reenvio idempotente
  if d.status = 'expired' then raise exception 'delivery_expired' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) loop
    x := (r->>'event_id')::bigint;
    if x is null or not (x = any(d.event_ids)) or x = any(v_seen) then continue; end if;
    v_seen := v_seen || x;
    if r->>'status' in ('processed','skipped') then
      update public.automation_events set status = (r->>'status'), processed_at = now(), last_error = left(r->>'detail', 500)
        where id = x and delivery_id = d.id and status = 'delivering';
      if r->>'status' = 'processed' then v_ok := v_ok + 1; else v_skip := v_skip + 1; end if;
    else
      perform app.event_failed(x, coalesce(r->>'detail', 'Falha no n8n'), coalesce((r->>'retryable')::boolean, true));
      v_fail := v_fail + 1;
    end if;
    if r->>'workflow' is not null then
      perform app.mark_run(r->>'workflow', case r->>'status' when 'processed' then 'success' when 'skipped' then 'skipped' else 'error' end,
        r->>'detail', x, d.id, null, p_execution);
    end if;
  end loop;
  -- Eventos sem resposta voltam para nova tentativa
  perform app.event_failed(e, 'Sem resultado na confirmação da entrega', true) from unnest(d.event_ids) e where not (e = any(v_seen));
  update public.automation_deliveries set status = 'completed', completed_at = now() where id = d.id;
  perform app.mark_run('FB-CORE-001', case when v_fail > 0 then 'error' else 'success' end,
    format('%s processados, %s ignorados, %s com falha', v_ok, v_skip, v_fail), null, d.id,
    (extract(epoch from now() - d.created_at) * 1000)::int, p_execution);
  return jsonb_build_object('result', 'completed', 'processed', v_ok, 'skipped', v_skip, 'failed', v_fail);
end $$;

-- Erros do n8n (FB-CORE-002): público, mas limitado e sanitizado
create or replace function public.automation_report_error(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.automation_n8n_errors where created_at > now() - interval '1 hour') >= 60 then return; end if;
  insert into public.automation_n8n_errors (workflow, node, message, execution_id)
  values (left(p->>'workflow', 120), left(p->>'node', 120),
          left(regexp_replace(coalesce(p->>'message', ''), '(Bearer\s+\S+|eyJ[\w-]+\.[\w-]+\.[\w-]+|sk-[\w-]+|[\w.+-]+@[\w-]+\.[\w.]+)', '[oculto]', 'gi'), 500),
          left(p->>'execution_id', 60));
  if coalesce(p->>'workflow', '') like 'FB-%' then
    perform app.mark_run(left(split_part(p->>'workflow', ' ', 1), 20), 'error', 'n8n: ' || left(p->>'message', 300), null, null, null, left(p->>'execution_id', 60));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- FB-PAR-003 / FB-PAR-006: checklist e diagnóstico da própria loja
-- ---------------------------------------------------------------------
create or replace function app.store_checklist_data(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.stores; v_items jsonb;
begin
  select * into s from public.stores where id = p_store;
  v_items := jsonb_build_array(
    jsonb_build_object('key', 'aprovacao', 'label', 'Cadastro aprovado pela FlyBaterias', 'done', s.status = 'approved', 'link', '/painel'),
    jsonb_build_object('key', 'documentos', 'label', 'Documentos enviados', 'done', exists (select 1 from public.store_documents where store_id = p_store), 'link', '/cadastro/loja'),
    jsonb_build_object('key', 'banco', 'label', 'Dados bancários para repasse', 'done', exists (select 1 from public.store_bank_accounts where store_id = p_store), 'link', '/painel/configuracoes/banco'),
    jsonb_build_object('key', 'horarios', 'label', 'Horário de funcionamento', 'done', exists (select 1 from public.store_operating_hours where store_id = p_store), 'link', '/painel/configuracoes/horarios'),
    jsonb_build_object('key', 'area', 'label', 'Área de atendimento', 'done', exists (select 1 from public.store_service_areas where store_id = p_store), 'link', '/painel/areas'),
    jsonb_build_object('key', 'catalogo', 'label', 'Baterias no catálogo', 'done', exists (select 1 from public.store_products where store_id = p_store and active), 'link', '/painel/catalogo/adicionar'),
    jsonb_build_object('key', 'estoque', 'label', 'Estoque disponível', 'done', exists (select 1 from public.store_products where store_id = p_store and active and stock_qty - reserved_qty > 0), 'link', '/painel/catalogo/estoque'),
    jsonb_build_object('key', 'online', 'label', 'Loja online para receber pedidos', 'done', s.is_online, 'link', '/painel/disponibilidade'));
  return jsonb_build_object('items', v_items, 'ready', not exists (select 1 from jsonb_array_elements(v_items) i where not (i->>'done')::boolean),
    'pending', (select count(*) from jsonb_array_elements(v_items) i where not (i->>'done')::boolean));
end $$;

create or replace function public.store_onboarding_checklist(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.is_store_member(p_store) or app.is_staff()) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return app.store_checklist_data(p_store);
end $$;

create or replace function app.store_insights_data(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.stores; v_now timestamptz := app.now(); o record; v_reasons jsonb; v_recs text[] := '{}'; v_low jsonb; v_month jsonb;
begin
  select * into s from public.stores where id = p_store;
  select count(*) total, count(*) filter (where status = 'accepted') accepted, count(*) filter (where status = 'rejected') rejected,
         count(*) filter (where status = 'expired') expired,
         round(avg(extract(epoch from responded_at - offered_at)) filter (where status = 'accepted'))::int avg_response_s
    into o from public.order_offers where store_id = p_store and offered_at > v_now - interval '30 days';
  select jsonb_object_agg(reason, n) into v_reasons from (
    select unnest(reasons) reason, count(*) n from public.order_distribution_evaluations
    where store_id = p_store and created_at > v_now - interval '7 days' and not eligible group by 1 order by 2 desc limit 8) t;
  select coalesce(jsonb_agg(jsonb_build_object('battery', coalesce(br.name || ' ', '') || b.model, 'sku', b.sku, 'available', sp.stock_qty - sp.reserved_qty, 'threshold', sp.low_stock_threshold) order by sp.stock_qty - sp.reserved_qty), '[]'::jsonb)
    into v_low from public.store_products sp join public.batteries b on b.id = sp.battery_id left join public.brands br on br.id = b.brand_id
    where sp.store_id = p_store and sp.active and sp.stock_qty - sp.reserved_qty <= sp.low_stock_threshold;
  select jsonb_build_object(
      'finished', count(*) filter (where status = 'finalizado'),
      'cancelled', count(*) filter (where status = 'cancelado'),
      'payout_cents', coalesce(sum(payout_cents + coalesce(travel_fee_cents, 0)) filter (where status = 'finalizado'), 0),
      'paid_cents', coalesce((select sum(p.amount_cents) from public.payouts p where p.store_id = p_store and p.status = 'realizado' and p.paid_at >= date_trunc('month', v_now)), 0),
      'avg_completion_min', round(avg(extract(epoch from completed_at - assigned_at) / 60) filter (where status = 'finalizado'))::int)
    into v_month from public.orders where store_id = p_store and created_at >= date_trunc('month', v_now);
  -- Por que a loja não está recebendo pedidos? (condições atuais)
  if s.status <> 'approved' then v_recs := array_append(v_recs, ('Sua loja ainda não está aprovada pela FlyBaterias.')::text); end if;
  if not s.is_online then v_recs := array_append(v_recs, ('Sua loja está offline: ligue a disponibilidade para receber oportunidades.')::text); end if;
  if s.admin_block_distribution then v_recs := array_append(v_recs, ('A distribuição está pausada pela FlyBaterias. Fale com o suporte.')::text); end if;
  if s.cooldown_until is not null and s.cooldown_until > v_now then v_recs := array_append(v_recs, (('Intervalo após o último aceite até ' || to_char(s.cooldown_until at time zone 'America/Bahia', 'HH24:MI') || ' (regra de rodízio).'))::text); end if;
  if not app.store_is_open(p_store, v_now) then v_recs := array_append(v_recs, ('Agora está fora do seu horário de funcionamento cadastrado.')::text); end if;
  if not exists (select 1 from public.store_products where store_id = p_store and active and stock_qty - reserved_qty > 0) then v_recs := array_append(v_recs, ('Nenhum produto ativo com estoque disponível.')::text); end if;
  if not exists (select 1 from public.store_service_areas where store_id = p_store) then v_recs := array_append(v_recs, ('Nenhuma área de atendimento cadastrada.')::text); end if;
  if coalesce((v_reasons->>'preco_acima')::int, 0) + coalesce((v_reasons->>'nao_menor_custo')::int, 0) > 0 or coalesce((v_reasons->>'margem_insuficiente')::int, 0) > 0 then
    v_recs := array_append(v_recs, ('Outras lojas tiveram custo total menor em algumas oportunidades. Revise seus valores de repasse em Gestão de preços.')::text); end if;
  if o.total >= 5 and (o.rejected + o.expired)::numeric / o.total >= 0.3 then v_recs := array_append(v_recs, ('Muitas ofertas recusadas ou expiradas: mantenha o painel aberto com som ligado e fique offline quando não puder atender.')::text); end if;
  if jsonb_array_length(v_low) > 0 then v_recs := array_append(v_recs, (('Produtos com estoque baixo: ' || jsonb_array_length(v_low) || '. Atualize o estoque para não perder vendas.'))::text); end if;
  return jsonb_build_object('store', jsonb_build_object('name', s.trade_name, 'status', s.status, 'online', s.is_online, 'cooldown_until', s.cooldown_until,
      'open_now', app.store_is_open(p_store, v_now)),
    'offers_30d', jsonb_build_object('received', o.total, 'accepted', o.accepted, 'rejected', o.rejected, 'expired', o.expired,
      'acceptance_rate', case when o.total > 0 then round(o.accepted::numeric / o.total, 2) end, 'avg_response_seconds', o.avg_response_s),
    'month', v_month, 'not_eligible_reasons_7d', coalesce(v_reasons, '{}'::jsonb), 'low_stock', v_low,
    'checklist', app.store_checklist_data(p_store), 'recommendations', to_jsonb(v_recs));
end $$;

create or replace function public.store_insights(p_store uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (app.is_store_member(p_store) or app.is_staff()) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return app.store_insights_data(p_store);
end $$;

-- ---------------------------------------------------------------------
-- FB-AI-003 / FB-REL / FB-EST-005: snapshot executivo (somente equipe)
-- ---------------------------------------------------------------------
create or replace function app.admin_snapshot(p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'period', jsonb_build_object('from', p_from, 'to', p_to),
    'orders', (select jsonb_build_object(
        'created', count(*), 'finished', count(*) filter (where o.status = 'finalizado'), 'cancelled', count(*) filter (where o.status = 'cancelado'),
        'manual_queue', count(*) filter (where o.status = 'intervencao_manual'),
        'gross_cents', coalesce(sum(f.sale_price_cents) filter (where o.status = 'finalizado'), 0),
        'payout_cents', coalesce(sum(o.payout_cents + coalesce(o.travel_fee_cents, 0)) filter (where o.status = 'finalizado'), 0),
        'margin_cents', coalesce(sum(f.sale_price_cents - o.payout_cents - coalesce(o.travel_fee_cents, 0)) filter (where o.status = 'finalizado'), 0),
        'avg_ticket_cents', round(avg(f.sale_price_cents) filter (where o.status = 'finalizado'))::int)
      from public.orders o left join public.order_financials f on f.order_id = o.id
      where o.created_at >= p_from and o.created_at < p_to and not o.is_demo),
    'leads', (select jsonb_build_object('created', count(*), 'won', count(*) filter (where stage = 'venda_confirmada'), 'lost', count(*) filter (where stage = 'venda_perdida'),
        'lost_reasons', (select coalesce(jsonb_object_agg(coalesce(lost_reason, 'sem motivo'), n), '{}'::jsonb) from (select lost_reason, count(*) n from public.leads
          where created_at >= p_from and created_at < p_to and stage = 'venda_perdida' and not is_demo group by 1) x))
      from public.leads where created_at >= p_from and created_at < p_to and not is_demo),
    'marketing_spend_cents', (select coalesce(sum(amount_cents), 0) from public.expenses where category = 'trafego_pago' and incurred_on >= p_from::date and incurred_on < p_to::date),
    'campaigns', (select coalesce(jsonb_agg(c order by (c->>'sales')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('source', coalesce(o.utm_source, 'direto/sem UTM'), 'campaign', coalesce(o.utm_campaign, '—'),
          'sales', count(*) filter (where o.status = 'finalizado'), 'gross_cents', coalesce(sum(f.sale_price_cents) filter (where o.status = 'finalizado'), 0)) c
        from public.orders o left join public.order_financials f on f.order_id = o.id
        where o.created_at >= p_from and o.created_at < p_to and not o.is_demo group by o.utm_source, o.utm_campaign limit 10) t),
    'top_products', (select coalesce(jsonb_agg(t order by (t->>'orders')::int desc), '[]'::jsonb) from (
        select jsonb_build_object('battery', coalesce(br.name || ' ', '') || b.model, 'orders', count(*), 'no_supplier', count(*) filter (where o.status = 'intervencao_manual' or o.distribution_attempts > 1)) t
        from public.orders o join public.batteries b on b.id = o.battery_id left join public.brands br on br.id = b.brand_id
        where o.created_at >= p_from and o.created_at < p_to and not o.is_demo group by br.name, b.model order by count(*) desc limit 8) x),
    'uncovered_regions', (select coalesce(jsonb_agg(jsonb_build_object('region', r, 'orders', n)), '[]'::jsonb) from (
        select coalesce(neighborhood, '?') || ' / ' || coalesce(city, '?') r, count(*) n from public.orders
        where status = 'intervencao_manual' and created_at >= p_from and created_at < p_to and not is_demo group by 1 order by 2 desc limit 8) x),
    'refusing_stores', (select coalesce(jsonb_agg(jsonb_build_object('store', s.trade_name, 'offers', t.total, 'refused_or_expired', t.bad)), '[]'::jsonb) from (
        select store_id, count(*) total, count(*) filter (where status in ('rejected','expired')) bad from public.order_offers
        where offered_at >= p_from and offered_at < p_to group by store_id having count(*) filter (where status in ('rejected','expired')) > 0 order by 3 desc limit 5) t
        join public.stores s on s.id = t.store_id where not s.is_demo),
    'stores', (select jsonb_build_object('approved', count(*) filter (where status = 'approved'), 'online_now', count(*) filter (where status = 'approved' and is_online),
        'pending_review', count(*) filter (where status = 'pending_approval'), 'new', count(*) filter (where created_at >= p_from and created_at < p_to)) from public.stores where not is_demo),
    'open_alerts', (select count(*) from public.automation_alerts where status = 'aberto'),
    'open_incidents', (select coalesce(jsonb_object_agg(kind, n), '{}'::jsonb) from (select kind, count(*) n from public.incidents where status not in ('resolvida','encerrada') group by 1) x),
    'notes', 'Valores de pedidos de demonstração são excluídos. Margem = preço de venda − repasse − deslocamento (gerencial, não contábil).'
  )
$$;

-- ---------------------------------------------------------------------
-- Rotinas periódicas (FB-ORD-008, FB-PAR-003/004, FB-EST-003, FB-FIN-003/004, FB-REL, FB-ORD-005)
-- ---------------------------------------------------------------------
create or replace function app.automation_delays() returns int
language plpgsql security definer set search_path = '' as $$
declare cfg jsonb := app.setting('delays'); r record; v_lim int; v_min numeric; v_n int := 0;
begin
  if not coalesce((cfg->>'enabled')::boolean, true) then return 0; end if;
  for r in
    select o.id, o.number, o.status, o.store_id, extract(epoch from now() - coalesce(h.at, o.updated_at)) / 60 as minutes
    from public.orders o
    left join lateral (select max(created_at) at from public.order_status_history where order_id = o.id and to_status = o.status) h on true
    where o.status in ('aceito','em_preparacao','em_deslocamento','no_local','em_instalacao') and not o.is_demo
  loop
    v_lim := coalesce((cfg->>(case r.status::text when 'aceito' then 'preparing_minutes' when 'em_preparacao' then 'preparing_minutes'
      when 'em_deslocamento' then 'transit_minutes' when 'no_local' then 'on_site_minutes' else 'installing_minutes' end))::int, 30);
    v_min := r.minutes;
    if v_min >= v_lim * 2 then
      if app.raise_alert('delay3:' || r.id || ':' || r.status, 'atraso', 'alta', 'Pedido #' || r.number || ' atrasado',
           'Parado em "' || r.status || '" há ' || round(v_min) || ' min (limite ' || v_lim || '). Verifique com a loja.', r.store_id, r.id) then
        perform app.emit('order.delayed', r.id::text, r.store_id, jsonb_build_object('order_id', r.id, 'number', r.number, 'status', r.status, 'minutes', round(v_min), 'level', 3), 'delay3:' || r.id || ':' || r.status);
        v_n := v_n + 1;
      end if;
    elsif v_min >= v_lim * 1.5 then
      if app.raise_alert('delay2:' || r.id || ':' || r.status, 'atraso_gestor', 'baixa', 'Atraso nível 2 #' || r.number, '', r.store_id, r.id, '{}'::jsonb, false) then
        update public.automation_alerts set status = 'resolvido', resolved_at = now() where dedupe_key = 'delay2:' || r.id || ':' || r.status;
        perform app.notify_store(r.store_id, 'pedido_atrasado', 'Pedido #' || r.number || ' precisa de atenção',
          'Está na mesma etapa há ' || round(v_min) || ' minutos. Atualize o andamento no Kanban.', jsonb_build_object('order_id', r.id),
          array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[]);
        v_n := v_n + 1;
      end if;
    elsif v_min >= v_lim then
      if app.raise_alert('delay1:' || r.id || ':' || r.status, 'atraso_loja', 'baixa', 'Atraso nível 1 #' || r.number, '', r.store_id, r.id, '{}'::jsonb, false) then
        update public.automation_alerts set status = 'resolvido', resolved_at = now() where dedupe_key = 'delay1:' || r.id || ':' || r.status;
        perform app.notify_store(r.store_id, 'pedido_atrasado', 'Pedido #' || r.number || ': atualize o andamento',
          'Passou do tempo previsto para a etapa atual. Se já avançou, mova o card no Kanban.', jsonb_build_object('order_id', r.id));
        v_n := v_n + 1;
      end if;
    end if;
  end loop;
  -- Fecha alertas de atraso de pedidos que já avançaram
  update public.automation_alerts a set status = 'resolvido', resolved_at = now()
    where a.status = 'aberto' and a.kind = 'atraso' and exists (select 1 from public.orders o where o.id = a.order_id and a.dedupe_key not like '%:' || o.status::text);
  return v_n;
end $$;

create or replace function app.automation_hourly() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cfg jsonb := app.setting('partners'); s record; v_check jsonb; v_slot bigint; v_n int := 0; v_m int := 0;
begin
  v_slot := floor(extract(epoch from now()) / (3600 * greatest(coalesce((cfg->>'reminder_interval_hours')::int, 24), 1)));
  -- Onboarding: lembrete único por intervalo com as pendências reais
  for s in select id, trade_name from public.stores where status = 'approved' and not is_demo loop
    v_check := app.store_checklist_data(s.id);
    if not (v_check->>'ready')::boolean and app.raise_alert('onboarding:' || s.id || ':' || v_slot, 'onboarding', 'baixa', 'Onboarding ' || s.trade_name, '', s.id, null, v_check, false) then
      update public.automation_alerts set status = 'resolvido', resolved_at = now() where dedupe_key = 'onboarding:' || s.id || ':' || v_slot;
      perform app.notify_store(s.id, 'onboarding', 'Complete a configuração da sua loja',
        'Faltam: ' || (select string_agg(i->>'label', ', ') from jsonb_array_elements(v_check->'items') i where not (i->>'done')::boolean) || '.',
        jsonb_build_object('link', '/painel'), array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[]);
      v_n := v_n + 1;
    end if;
  end loop;
  -- Catálogo desatualizado (uma vez por semana por loja)
  for s in select sp.store_id, count(*) n from public.store_products sp join public.stores st on st.id = sp.store_id
           where sp.active and st.status = 'approved' and not st.is_demo and sp.updated_at < now() - make_interval(days => coalesce((cfg->>'stale_catalog_days')::int, 15))
           group by sp.store_id loop
    if app.raise_alert('stale:' || s.store_id || ':' || to_char(now(), 'IYYY-IW'), 'catalogo_desatualizado', 'baixa', 'Catálogo desatualizado', '', s.store_id, null, '{}'::jsonb, false) then
      update public.automation_alerts set status = 'resolvido', resolved_at = now() where dedupe_key = 'stale:' || s.store_id || ':' || to_char(now(), 'IYYY-IW');
      perform app.notify_store(s.store_id, 'catalogo_desatualizado', 'Revise preços e estoque',
        s.n || ' produto(s) sem atualização há mais de ' || coalesce((cfg->>'stale_catalog_days')::int, 15) || ' dias. Informações atualizadas evitam recusas.',
        jsonb_build_object('link', '/painel/catalogo/estoque'), array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[]);
      v_m := v_m + 1;
    end if;
  end loop;
  return jsonb_build_object('onboarding_reminders', v_n, 'stale_catalog', v_m);
end $$;

create or replace function app.automation_daily() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cfg jsonb := app.setting('partners'); s record; v_tz text := coalesce(app.setting('reports')->>'timezone', 'America/Bahia');
  v_today date := (now() at time zone v_tz)::date; v_snap jsonb; v_alerts int := 0; v_fin int := 0;
begin
  -- FB-PAR-004: parceiros inativos e com muitas recusas (alerta; nunca suspende automaticamente)
  for s in select id, trade_name from public.stores st where status = 'approved' and not is_online and not is_demo
           and updated_at < now() - make_interval(days => coalesce((cfg->>'inactive_offline_days')::int, 3))
           and not exists (select 1 from public.automation_events e where e.store_id = st.id and e.event_type = 'partner.online'
                           and e.created_at > now() - make_interval(days => coalesce((cfg->>'inactive_offline_days')::int, 3))) loop
    if app.raise_alert('inactive:' || s.id || ':' || to_char(now(), 'IYYY-IW'), 'parceiro_inativo', 'media', 'Parceiro inativo: ' || s.trade_name,
         'Offline há mais de ' || coalesce((cfg->>'inactive_offline_days')::int, 3) || ' dias. Sugestão: contato do time comercial.', s.id) then v_alerts := v_alerts + 1; end if;
  end loop;
  for s in select o.store_id, st.trade_name, count(*) total, count(*) filter (where o.status in ('rejected','expired')) bad
           from public.order_offers o join public.stores st on st.id = o.store_id
           where o.offered_at > now() - interval '7 days' and not st.is_demo group by 1, 2
           having count(*) >= 5 and count(*) filter (where o.status in ('rejected','expired'))::numeric / count(*) >= coalesce((cfg->>'high_reject_rate')::numeric, 0.5) loop
    if app.raise_alert('rejects:' || s.store_id || ':' || to_char(now(), 'IYYY-IW'), 'parceiro_recusas', 'media', 'Muitas recusas: ' || s.trade_name,
         s.bad || ' de ' || s.total || ' ofertas recusadas/expiradas em 7 dias.', s.store_id) then
      perform app.notify_store(s.store_id, 'desempenho', 'Sua taxa de aceite caiu',
        s.bad || ' de ' || s.total || ' ofertas não foram aceitas nos últimos 7 dias. Fique offline quando não puder atender e mantenha o estoque atualizado.',
        jsonb_build_object('link', '/painel/desempenho'), array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[]);
      v_alerts := v_alerts + 1;
    end if;
  end loop;
  -- FB-FIN-003: conciliação (somente aponta divergências; nada é alterado)
  for s in select o.id, o.number from public.orders o where o.status = 'finalizado' and not o.is_demo
           and not exists (select 1 from public.financial_transactions t where t.order_id = o.id and t.kind = 'repasse_devido') loop
    if app.raise_alert('fin_noledger:' || s.id, 'fin_conciliacao', 'alta', 'Pedido #' || s.number || ' finalizado sem repasse registrado', 'Verifique o ledger.', null, s.id) then v_fin := v_fin + 1; end if;
  end loop;
  for s in select o.id, o.number, sum(p.amount_cents) paid from public.orders o join public.payments p on p.order_id = o.id and p.status = 'confirmed'
           where o.status = 'cancelado' and not o.is_demo
           and not exists (select 1 from public.incidents i where i.order_id = o.id and i.kind = 'estorno') group by 1, 2 loop
    if app.raise_alert('fin_refund:' || s.id, 'fin_conciliacao', 'alta', 'Pedido #' || s.number || ' cancelado com pagamento sem estorno', 'Pagamento confirmado sem ocorrência de estorno.', null, s.id) then v_fin := v_fin + 1; end if;
  end loop;
  for s in select o.id, o.number, f.sale_price_cents, coalesce(sum(p.amount_cents), 0) paid from public.orders o
           join public.order_financials f on f.order_id = o.id left join public.payments p on p.order_id = o.id and p.status = 'confirmed'
           where o.status = 'finalizado' and not o.is_demo and o.completed_at < now() - interval '2 days' group by 1, 2, 3
           having coalesce(sum(p.amount_cents), 0) <> f.sale_price_cents loop
    if app.raise_alert('fin_paydiff:' || s.id, 'fin_conciliacao', 'media', 'Pedido #' || s.number || ': recebimento diferente da venda',
         'Venda ' || s.sale_price_cents || ' × recebido ' || s.paid || ' (centavos).', null, s.id) then v_fin := v_fin + 1; end if;
  end loop;
  for s in select p.id, p.number, p.amount_cents, coalesce(sum(i.amount_cents), 0) items from public.payouts p left join public.payout_items i on i.payout_id = p.id
           group by 1, 2, 3 having coalesce(sum(i.amount_cents), 0) <> p.amount_cents loop
    if app.raise_alert('fin_payout_diff:' || s.id, 'fin_conciliacao', 'alta', 'Repasse #' || s.number || ' com itens divergentes', 'Total ' || s.amount_cents || ' × itens ' || s.items, null, null) then v_fin := v_fin + 1; end if;
  end loop;
  -- FB-FIN-004: proposta de lote de repasses (aprovação e pagamento continuam manuais)
  if (app.setting('payouts')->>'periodicity' = 'diaria')
     or (app.setting('payouts')->>'periodicity' = 'semanal' and extract(isodow from v_today) = coalesce((app.setting('payouts')->>'weekday')::int, 1))
     or (app.setting('payouts')->>'periodicity' = 'quinzenal' and extract(day from v_today) in (1, 16))
     or (app.setting('payouts')->>'periodicity' = 'mensal' and extract(day from v_today) = 1) then
    select jsonb_build_object('stores', count(distinct store_id), 'orders', count(*), 'amount_cents', coalesce(sum(payout_cents + coalesce(travel_fee_cents, 0)), 0)) into v_snap
      from public.orders where payout_status = 'repasse_pendente' and not is_demo;
    if (v_snap->>'orders')::int > 0 then
      perform app.raise_alert('fin_batch:' || v_today, 'fin_lote', 'media', 'Lote de repasses pronto para aprovação',
        (v_snap->>'orders') || ' pedido(s) de ' || (v_snap->>'stores') || ' loja(s), total R$ ' || to_char((v_snap->>'amount_cents')::numeric / 100, 'FM999G999G990D00') || '. Programe em Financeiro → Repasses.', null, null, v_snap);
    end if;
  end if;
  return jsonb_build_object('partner_alerts', v_alerts, 'finance_alerts', v_fin);
end $$;

create or replace function app.automation_reports() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cfg jsonb := app.setting('reports'); v_tz text := coalesce(cfg->>'timezone', 'America/Bahia'); v_local timestamp := now() at time zone v_tz;
  v_day date := v_local::date; v_from timestamptz; v_to timestamptz; v_snap jsonb; v_done text[] := '{}'; s record;
begin
  if extract(hour from v_local) <> coalesce((cfg->>'daily_hour')::int, 8) then return jsonb_build_object('skipped', 'hour'); end if;
  if coalesce((cfg->>'daily_enabled')::boolean, true) and not exists (select 1 from public.automation_events where idempotency_key = 'report.daily:' || v_day) then
    v_from := (v_day - 1)::timestamp at time zone v_tz; v_to := v_day::timestamp at time zone v_tz;
    v_snap := app.admin_snapshot(v_from, v_to);
    perform app.emit('report.daily', v_day::text, null, v_snap, 'report.daily:' || v_day);
    perform app.notify_staff(array['ADMIN_OPERACIONAL','FINANCEIRO_FLY']::public.platform_role[], 'relatorio_diario', 'Relatório de ' || to_char(v_day - 1, 'DD/MM'),
      (v_snap->'orders'->>'finished') || ' pedidos finalizados · R$ ' || to_char(coalesce((v_snap->'orders'->>'gross_cents')::numeric, 0) / 100, 'FM999G999G990D00') ||
      ' vendidos · margem R$ ' || to_char(coalesce((v_snap->'orders'->>'margin_cents')::numeric, 0) / 100, 'FM999G999G990D00') || ' · ' || (v_snap->'leads'->>'created') || ' leads · ' ||
      (v_snap->>'open_alerts') || ' alertas abertos', jsonb_build_object('link', '/admin/automacoes', 'report', 'daily', 'date', v_day));
    perform app.mark_run('FB-REL-001', 'success', 'Relatório de ' || (v_day - 1));
    v_done := v_done || 'daily';
  end if;
  if coalesce((cfg->>'weekly_enabled')::boolean, true) and extract(isodow from v_day) = coalesce((cfg->>'weekly_dow')::int, 1)
     and not exists (select 1 from public.automation_events where idempotency_key = 'report.weekly:' || v_day) then
    v_snap := jsonb_build_object('current', app.admin_snapshot((v_day - 7)::timestamp at time zone v_tz, v_day::timestamp at time zone v_tz),
                                 'previous', app.admin_snapshot((v_day - 14)::timestamp at time zone v_tz, (v_day - 7)::timestamp at time zone v_tz));
    perform app.emit('report.weekly', v_day::text, null, v_snap, 'report.weekly:' || v_day);
    perform app.notify_staff(array['ADMIN_OPERACIONAL','FINANCEIRO_FLY']::public.platform_role[], 'relatorio_semanal', 'Relatório semanal',
      (v_snap->'current'->'orders'->>'finished') || ' finalizados na semana (semana anterior: ' || (v_snap->'previous'->'orders'->>'finished') || ').', jsonb_build_object('link', '/admin/automacoes'));
    perform app.mark_run('FB-REL-002', 'success', 'Semana até ' || v_day);
    -- FB-REL-004: resumo individual de cada loja (somente dados da própria loja)
    for s in select id from public.stores where status = 'approved' and not is_demo loop
      perform app.notify_store(s.id, 'relatorio_semanal', 'Seu resumo da semana',
        (select coalesce(count(*) filter (where status = 'finalizado'), 0) || ' pedido(s) finalizado(s), ' ||
                coalesce(count(*) filter (where status = 'cancelado'), 0) || ' cancelado(s), repasses R$ ' ||
                to_char(coalesce(sum(payout_cents + coalesce(travel_fee_cents, 0)) filter (where status = 'finalizado'), 0)::numeric / 100, 'FM999G999G990D00') || '.'
         from public.orders where store_id = s.id and created_at >= now() - interval '7 days'),
        jsonb_build_object('link', '/painel/desempenho'), array['LOJISTA_OWNER','LOJISTA_GERENTE']::public.store_role[]);
    end loop;
    perform app.mark_run('FB-REL-004', 'success', 'Resumos semanais enviados');
    v_done := v_done || 'weekly';
  end if;
  if coalesce((cfg->>'monthly_enabled')::boolean, true) and extract(day from v_day) = 1
     and not exists (select 1 from public.automation_events where idempotency_key = 'report.monthly:' || v_day) then
    v_snap := app.admin_snapshot(((v_day - interval '1 month')::date)::timestamp at time zone v_tz, v_day::timestamp at time zone v_tz);
    perform app.emit('report.monthly', v_day::text, null, v_snap, 'report.monthly:' || v_day);
    perform app.notify_staff(array['ADMIN_OPERACIONAL','FINANCEIRO_FLY']::public.platform_role[], 'relatorio_mensal', 'Relatório mensal',
      'Faturamento gerencial R$ ' || to_char(coalesce((v_snap->'orders'->>'gross_cents')::numeric, 0) / 100, 'FM999G999G990D00') || '. Valores gerenciais, não contábeis.', jsonb_build_object('link', '/admin/automacoes'));
    perform app.mark_run('FB-REL-003', 'success', 'Mês encerrado em ' || v_day);
    v_done := v_done || 'monthly';
  end if;
  return jsonb_build_object('done', to_jsonb(v_done));
end $$;

create or replace function app.automation_cooldown_notices() returns int
language plpgsql security definer set search_path = '' as $$
declare s record; v_n int := 0;
begin
  if not coalesce((app.setting('partners')->>'cooldown_end_notice')::boolean, false) then return 0; end if;
  for s in select id, cooldown_until from public.stores where cooldown_until between now() - interval '2 minutes' and now() and is_online loop
    if app.raise_alert('cooldown_end:' || s.id || ':' || extract(epoch from s.cooldown_until)::bigint, 'intervalo_fim', 'baixa', 'Fim do intervalo', '', s.id, null, '{}'::jsonb, false) then
      update public.automation_alerts set status = 'resolvido', resolved_at = now() where dedupe_key = 'cooldown_end:' || s.id || ':' || extract(epoch from s.cooldown_until)::bigint;
      perform app.notify_store(s.id, 'intervalo_fim', 'Sua loja voltou a concorrer', 'O intervalo após o último aceite terminou. Você já pode receber novas oportunidades.', '{}'::jsonb);
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end $$;

-- Rotina mestre (1/min). Cada etapa é isolada: uma falha não impede as demais.
create or replace function app.automation_tick() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_res jsonb := '{}'::jsonb; v_minute int := extract(minute from now())::int; v_t timestamptz;
begin
  v_t := clock_timestamp();
  begin v_res := v_res || jsonb_build_object('delays', app.automation_delays()); perform app.mark_run('FB-ORD-008', 'success', v_res->>'delays', null, null, (extract(epoch from clock_timestamp() - v_t) * 1000)::int);
  exception when others then perform app.mark_run('FB-ORD-008', 'error', sqlerrm); end;
  begin v_res := v_res || jsonb_build_object('cooldown', app.automation_cooldown_notices());
  exception when others then perform app.mark_run('FB-ORD-005', 'error', sqlerrm); end;
  if v_minute = 7 then
    begin v_res := v_res || jsonb_build_object('hourly', app.automation_hourly()); perform app.mark_run('FB-PAR-003', 'success', (v_res->'hourly')::text);
    exception when others then perform app.mark_run('FB-PAR-003', 'error', sqlerrm); end;
  end if;
  if v_minute = 12 then
    begin v_res := v_res || jsonb_build_object('reports', app.automation_reports());
    exception when others then perform app.mark_run('FB-REL-001', 'error', sqlerrm); end;
    if extract(hour from now() at time zone coalesce(app.setting('reports')->>'timezone', 'America/Bahia')) = 6
       and not exists (select 1 from public.automation_runs where workflow_code = 'FB-FIN-003' and created_at > now() - interval '20 hours' and status = 'success') then
      begin v_res := v_res || jsonb_build_object('daily', app.automation_daily()); perform app.mark_run('FB-FIN-003', 'success', (v_res->'daily')::text);
      exception when others then perform app.mark_run('FB-FIN-003', 'error', sqlerrm); end;
    end if;
  end if;
  begin v_res := v_res || jsonb_build_object('dispatch', app.automation_dispatch());
    if (v_res->'dispatch'->>'dispatched')::int > 0 or (v_res->'dispatch'->>'expired')::int > 0 then
      perform app.mark_run('FB-CORE-003', 'success', (v_res->'dispatch')::text); end if;
  exception when others then perform app.mark_run('FB-CORE-003', 'error', sqlerrm); end;
  return v_res;
end $$;

-- Retenção: logs e eventos antigos (minimização de dados)
create or replace function app.automation_retention() returns void
language sql security definer set search_path = '' as $$
  delete from public.automation_runs where created_at < now() - interval '30 days';
  delete from public.automation_events where status in ('processed','skipped') and created_at < now() - interval '30 days';
  delete from public.automation_deliveries where created_at < now() - interval '7 days' and status in ('completed','expired');
  delete from public.automation_n8n_errors where created_at < now() - interval '30 days';
  update public.assistant_tickets set question = '[removido]', answer = null where created_at < now() - interval '30 days' and question <> '[removido]';
$$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('flyb-automation-tick', '* * * * *', 'select app.automation_tick()');
    perform cron.schedule('flyb-automation-retention', '41 4 * * *', 'select app.automation_retention()');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- FB-AI-002/003: assistentes com ticket de uso único
-- ---------------------------------------------------------------------
create or replace function public.assistant_ask(p_question text, p_store uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cfg jsonb := app.setting('ai'); v_kind text; v_token text; v_id uuid; v_used int; v_limit int;
begin
  if auth.uid() is null then raise exception 'Sem permissão' using errcode = '42501'; end if;
  if not coalesce((cfg->>'enabled')::boolean, false) then raise exception 'Assistente desativado pela administração.'; end if;
  if coalesce(length(trim(p_question)), 0) not between 3 and 500 then raise exception 'Pergunta deve ter entre 3 e 500 caracteres.'; end if;
  if p_store is not null then
    if not app.is_store_member(p_store, array['LOJISTA_OWNER','LOJISTA_GERENTE','LOJISTA_ATENDENTE']::public.store_role[]) then raise exception 'Sem permissão' using errcode = '42501'; end if;
    v_kind := 'lojista'; v_limit := coalesce((cfg->>'daily_limit_per_store')::int, 20);
    select count(*) into v_used from public.assistant_tickets where store_id = p_store and created_at > now() - interval '1 day';
  else
    if not app.is_staff(array['ADMIN_OPERACIONAL','FINANCEIRO_FLY']::public.platform_role[]) then raise exception 'Sem permissão' using errcode = '42501'; end if;
    v_kind := 'admin'; v_limit := coalesce((cfg->>'daily_limit_admin')::int, 60);
    select count(*) into v_used from public.assistant_tickets where kind = 'admin' and created_at > now() - interval '1 day';
  end if;
  if v_used >= v_limit then raise exception 'Limite diário de perguntas atingido (%). Tente amanhã.', v_limit; end if;
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.assistant_tickets (token_hash, kind, user_id, store_id, question, expires_at)
    values (encode(extensions.digest(v_token, 'sha256'), 'hex'), v_kind, auth.uid(), p_store, trim(p_question), now() + interval '2 minutes') returning id into v_id;
  return jsonb_build_object('ticket_id', v_id, 'token', v_token, 'kind', v_kind, 'remaining', v_limit - v_used - 1);
end $$;

create or replace function public.assistant_ticket_open(p_ticket uuid, p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.assistant_tickets; v_ctx jsonb;
begin
  select * into t from public.assistant_tickets where id = p_ticket;
  if not found or t.token_hash <> encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') then raise exception 'unauthorized' using errcode = '42501'; end if;
  if t.status <> 'aberto' or t.expires_at < now() then raise exception 'ticket_expired' using errcode = '22023'; end if;
  if t.kind = 'lojista' then
    v_ctx := jsonb_build_object('insights', app.store_insights_data(t.store_id));
  else
    v_ctx := jsonb_build_object('today', app.admin_snapshot(date_trunc('day', now() at time zone 'America/Bahia') at time zone 'America/Bahia', now()),
                                'last_7_days', app.admin_snapshot(now() - interval '7 days', now()),
                                'health', app.system_health_internal());
  end if;
  return jsonb_build_object('kind', t.kind, 'question', t.question, 'context', v_ctx, 'max_tokens', coalesce((app.setting('ai')->>'max_answer_tokens')::int, 450),
    'rules', case when t.kind = 'lojista'
      then 'Responda somente com base no contexto da própria loja. Nunca mencione outras lojas, preços ou dados de concorrentes. Se a informação não estiver no contexto, diga que não sabe e indique a tela do painel.'
      else 'Responda somente com base no contexto. Diferencie dados registrados de estimativas. Valores são gerenciais, não contábeis. Não execute ações.' end);
end $$;

create or replace function public.assistant_ticket_answer(p_ticket uuid, p_token text, p_answer text) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.assistant_tickets;
begin
  select * into t from public.assistant_tickets where id = p_ticket for update;
  if not found or t.token_hash <> encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') then raise exception 'unauthorized' using errcode = '42501'; end if;
  if t.status <> 'aberto' then return; end if;
  update public.assistant_tickets set answer = left(p_answer, 4000), status = 'respondido', answered_at = now() where id = t.id;
  perform app.mark_run(case when t.kind = 'lojista' then 'FB-AI-002' else 'FB-AI-003' end, 'success', 'Pergunta respondida');
end $$;



-- ---------------------------------------------------------------------
-- Central de Automações (Super Admin / equipe)
-- ---------------------------------------------------------------------
create or replace function public.automation_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_staff() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  return jsonb_build_object(
    'workflows', (select coalesce(jsonb_agg(to_jsonb(w) order by w.code), '[]'::jsonb) from public.automation_workflows w),
    'events', (select jsonb_build_object('pending', count(*) filter (where status = 'pending'), 'delivering', count(*) filter (where status = 'delivering'),
        'dead', count(*) filter (where status = 'dead'), 'processed_today', count(*) filter (where status = 'processed' and processed_at > date_trunc('day', now())),
        'created_today', count(*) filter (where created_at > date_trunc('day', now()))) from public.automation_events),
    'runs_today', (select jsonb_build_object('total', count(*), 'success', count(*) filter (where status = 'success'), 'error', count(*) filter (where status = 'error'))
        from public.automation_runs where created_at > date_trunc('day', now())),
    'last_delivery', (select to_jsonb(d) - 'token_hash' - 'event_ids' from public.automation_deliveries d order by created_at desc limit 1),
    'alerts', (select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at desc), '[]'::jsonb) from (select * from public.automation_alerts where status = 'aberto' order by created_at desc limit 50) a),
    'dead_events', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'type', event_type, 'attempts', attempts, 'error', last_error, 'created_at', created_at) order by id desc), '[]'::jsonb)
        from (select * from public.automation_events where status = 'dead' order by id desc limit 30) e),
    'recent_runs', (select coalesce(jsonb_agg(to_jsonb(r) order by r.id desc), '[]'::jsonb) from (select * from public.automation_runs order by id desc limit 40) r),
    'n8n_errors', (select coalesce(jsonb_agg(to_jsonb(x) order by x.id desc), '[]'::jsonb) from (select * from public.automation_n8n_errors order by id desc limit 20) x),
    'settings', (select jsonb_object_agg(key, jsonb_build_object('value', value, 'description', description, 'updated_at', updated_at)) from public.automation_settings));
end $$;

create or replace function public.automation_set_status(p_code text, p_status text, p_confirm text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare w public.automation_workflows;
begin
  if not app.is_super_admin() then raise exception 'Somente Super Admin.' using errcode = '42501'; end if;
  select * into w from public.automation_workflows where code = p_code for update;
  if not found then raise exception 'Automação não encontrada'; end if;
  if p_status not in ('ativo','pausado') then raise exception 'Status inválido'; end if;
  if w.status in ('bloqueado','aguardando_canal') and p_status = 'ativo' then raise exception 'Automação depende de integração pendente: %', w.blocked_reason; end if;
  if w.criticality = 'critica' and p_status = 'pausado' and coalesce(p_confirm, '') <> p_code then
    raise exception 'Automação crítica: confirme digitando o código %.', p_code;
  end if;
  update public.automation_workflows set status = p_status, updated_at = now() where code = p_code;
  if p_code = 'FB-CORE-001' then
    update public.automation_settings set value = jsonb_set(value, '{enabled}', to_jsonb(p_status = 'ativo')), updated_by = auth.uid(), updated_at = now() where key = 'n8n';
  end if;
  perform app.audit('automation.status', 'automation_workflows', p_code, jsonb_build_object('from', w.status, 'to', p_status));
end $$;

create or replace function public.automation_update_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old jsonb;
begin
  if not app.is_super_admin() then raise exception 'Somente Super Admin.' using errcode = '42501'; end if;
  select value into v_old from public.automation_settings where key = p_key for update;
  if not found then raise exception 'Configuração inexistente'; end if;
  perform app.validate_setting(p_key, p_value);
  update public.automation_settings set value = p_value, updated_by = auth.uid(), updated_at = now() where key = p_key;
  insert into public.automation_settings_history (key, old_value, new_value, changed_by) values (p_key, v_old, p_value, auth.uid());
  perform app.audit('automation.setting', 'automation_settings', p_key, jsonb_build_object('old', v_old, 'new', p_value));
end $$;

create or replace function public.automation_retry_events(p_ids bigint[] default null) returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if not app.is_staff(array['ADMIN_OPERACIONAL']::public.platform_role[]) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  update public.automation_events set status = 'pending', attempts = 0, next_attempt_at = now(), last_error = null
    where status in ('dead','failed') and (p_ids is null or id = any(p_ids));
  get diagnostics v_n = row_count;
  perform app.audit('automation.retry', 'automation_events', coalesce(array_to_string(p_ids, ','), 'all'), jsonb_build_object('count', v_n));
  return v_n;
end $$;

create or replace function public.automation_resolve_alert(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_staff() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  update public.automation_alerts set status = 'resolvido', resolved_at = now(), resolved_by = auth.uid() where id = p_id;
end $$;

create or replace function public.automation_test_event() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_key text := 'system.test:' || gen_random_uuid();
begin
  if not app.is_staff(array['ADMIN_OPERACIONAL']::public.platform_role[]) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  perform app.emit('system.test', null, null, jsonb_build_object('requested_by', auth.uid(), 'at', now()), v_key);
  return (select jsonb_build_object('event_id', id) from public.automation_events where idempotency_key = v_key);
end $$;

create or replace function public.automation_run_now() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not app.is_super_admin() then raise exception 'Somente Super Admin.' using errcode = '42501'; end if;
  return app.automation_dispatch();
end $$;

-- FB-MKT-002: exportação de conversões offline (CSV no formato de importação do Google Ads)
create or replace function public.marketing_conversions_export(p_mark boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if not app.is_staff(array['FINANCEIRO_FLY','ATENDENTE_FLY']::public.platform_role[]) then raise exception 'Sem permissão' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'gclid', gclid, 'gbraid', gbraid, 'wbraid', wbraid, 'conversion_name', conversion_name,
      'conversion_time', to_char(conversion_time at time zone 'America/Bahia', 'YYYY-MM-DD HH24:MI:SS') || '-03:00',
      'value', round(value_cents / 100.0, 2), 'currency', currency) order by id), '[]'::jsonb) into v
    from public.marketing_conversions where status = 'pendente';
  if p_mark then
    update public.marketing_conversions set status = 'exportada', exported_at = now() where status = 'pendente';
    perform app.mark_run('FB-MKT-002', 'success', jsonb_array_length(v) || ' conversões exportadas');
  end if;
  return v;
end $$;

-- FB-SEG-001: alterações sensíveis geram alerta auditável
create or replace function app.trg_security_alerts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'platform_staff' then
    perform app.raise_alert('sec_staff:' || coalesce(new.user_id, old.user_id) || ':' || extract(epoch from now())::bigint, 'seguranca', 'alta',
      'Permissão administrativa alterada', 'Perfil ' || coalesce(new.role::text, old.role::text) || ' ' || lower(tg_op) || ' por ' || coalesce(auth.uid()::text, 'sistema'),
      null, null, jsonb_build_object('user_id', coalesce(new.user_id, old.user_id)), true);
  elsif tg_table_name = 'store_bank_accounts' then
    perform app.raise_alert('sec_bank:' || new.store_id || ':' || extract(epoch from now())::bigint, 'seguranca', 'media',
      'Dados bancários alterados', 'Conferir antes do próximo repasse (alteração ' || lower(tg_op) || ').', new.store_id, null, '{}'::jsonb, true);
  end if;
  return coalesce(new, old);
exception when others then raise warning 'trg_security_alerts: %', sqlerrm; return coalesce(new, old);
end $$;
create trigger platform_staff_security_alerts after insert or update or delete on public.platform_staff for each row execute function app.trg_security_alerts();
create trigger store_bank_security_alerts after update on public.store_bank_accounts for each row execute function app.trg_security_alerts();

-- system_health sem checagem de usuário (uso interno pelos tickets validados)
create or replace function app.system_health_internal() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return jsonb_build_object(
    'stuck_distribution', (select count(*) from public.orders o where o.status = 'aguardando_distribuicao' and o.updated_at < now() - interval '2 minutes'),
    'manual_queue', (select count(*) from public.orders where status = 'intervencao_manual'),
    'open_alerts', (select count(*) from public.automation_alerts where status = 'aberto'),
    'dead_events', (select count(*) from public.automation_events where status = 'dead'),
    'pending_events', (select count(*) from public.automation_events where status = 'pending'));
end $$;

-- Permissões
revoke execute on function app.backoff(int), app.event_failed(bigint, text, boolean), app.automation_dispatch(), app.store_checklist_data(uuid),
  app.store_insights_data(uuid), app.admin_snapshot(timestamptz, timestamptz), app.automation_delays(), app.automation_hourly(), app.automation_daily(),
  app.automation_reports(), app.automation_cooldown_notices(), app.automation_tick(), app.automation_retention(), app.system_health_internal(),
  app.trg_security_alerts() from public, anon, authenticated;
grant execute on function public.automation_delivery_open(uuid, text), public.automation_delivery_complete(uuid, text, jsonb, text),
  public.automation_report_error(jsonb), public.assistant_ticket_open(uuid, text), public.assistant_ticket_answer(uuid, text, text) to anon, authenticated;
revoke execute on function public.store_onboarding_checklist(uuid), public.store_insights(uuid), public.assistant_ask(text, uuid), public.automation_overview(),
  public.automation_set_status(text, text, text), public.automation_update_setting(text, jsonb), public.automation_retry_events(bigint[]),
  public.automation_resolve_alert(bigint), public.automation_test_event(), public.automation_run_now(), public.marketing_conversions_export(boolean) from public, anon;
grant execute on function public.store_onboarding_checklist(uuid), public.store_insights(uuid), public.assistant_ask(text, uuid), public.automation_overview(),
  public.automation_set_status(text, text, text), public.automation_update_setting(text, jsonb), public.automation_retry_events(bigint[]),
  public.automation_resolve_alert(bigint), public.automation_test_event(), public.automation_run_now(), public.marketing_conversions_export(boolean) to authenticated;
