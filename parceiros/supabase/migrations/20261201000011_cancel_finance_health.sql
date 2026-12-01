-- =====================================================================
-- 0011 Cancelamento com estorno contábil + monitoramento operacional
-- =====================================================================

-- Cancelamento: além de devolver estoque, registra o estorno da venda no ledger
-- (o valor deixa de ser "a receber") e, se o cliente já pagou, abre uma ocorrência
-- de estorno para o financeiro devolver o dinheiro (nunca é feito automaticamente).
create or replace function app.cancel_order(p_order uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; x public.order_offers; r public.inventory_reservations; v_sale int; v_paid bigint;
begin
  if not app.is_staff(array['ADMIN_OPERACIONAL','ATENDENTE_FLY']::public.platform_role[]) then
    raise exception 'Somente a equipe FlyBaterias pode cancelar pedidos.' using errcode = '42501';
  end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Informe o motivo do cancelamento.'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'Pedido não encontrado' using errcode = 'P0002'; end if;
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

  -- Estorno contábil da venda (idempotente)
  select sale_price_cents into v_sale from public.order_financials where order_id = p_order;
  if v_sale is not null then
    insert into public.financial_transactions (kind, account, order_id, amount_cents, description, idempotency_key, created_by)
      values ('estorno', 'customer_receivable', p_order, -v_sale, 'Cancelamento do pedido #' || o.number || ': ' || left(p_reason, 200), 'cancel:' || p_order, auth.uid())
      on conflict (idempotency_key) do nothing;
  end if;
  -- Cliente já pagou? abre ocorrência de estorno para o financeiro
  select coalesce(sum(amount_cents), 0) into v_paid from public.payments where order_id = p_order and status = 'confirmed';
  if v_paid > 0 then
    insert into public.incidents (order_id, store_id, customer_id, kind, status, description, created_by, due_at)
      values (p_order, o.store_id, o.customer_id, 'estorno', 'aberta',
              'Pedido #' || o.number || ' cancelado com pagamento confirmado de R$ ' || to_char(v_paid / 100.0, 'FM999G999G990D00') || '. Devolver ao cliente.',
              auth.uid(), app.now() + interval '2 days');
    perform app.notify_staff(array['FINANCEIRO_FLY']::public.platform_role[], 'estorno_pendente', 'Estorno pendente', 'Pedido #' || o.number || ' cancelado após pagamento.', jsonb_build_object('order_id', p_order));
  end if;

  if o.store_id is not null then
    perform app.notify_store(o.store_id, 'pedido_cancelado', 'Pedido #' || o.number || ' cancelado', p_reason, jsonb_build_object('order_id', p_order));
  end if;
  perform app.audit('order.cancel', 'orders', p_order::text, jsonb_build_object('reason', p_reason, 'from', o.status, 'paid_cents', v_paid));
  return jsonb_build_object('result', 'cancelled', 'refund_required_cents', v_paid);
end $$;

-- Saúde da operação (para o dashboard administrativo e alertas)
create or replace function public.system_health() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_now timestamptz := app.now(); v_cron jsonb;
begin
  if not app.is_staff() then raise exception 'Sem permissão' using errcode = '42501'; end if;
  begin
    execute $q$select jsonb_build_object(
        'last_run', max(d.start_time),
        'failures_1h', count(*) filter (where d.status <> 'succeeded' and d.start_time > now() - interval '1 hour'),
        'runs_10min', count(*) filter (where d.start_time > now() - interval '10 minutes'))
      from cron.job_run_details d join cron.job j on j.jobid = d.jobid
      where j.jobname = 'flyb-distribution-tick' and d.start_time > now() - interval '1 day'$q$ into v_cron;
  exception when others then v_cron := jsonb_build_object('error', 'Agendador indisponível');
  end;
  return jsonb_build_object(
    'checked_at', v_now,
    'scheduler', v_cron,
    'stuck_distribution', (select count(*) from public.orders o where o.status = 'aguardando_distribuicao' and o.updated_at < v_now - interval '2 minutes'
                             and not exists (select 1 from public.order_offers f where f.order_id = o.id and f.status = 'pending')),
    'overdue_offers', (select count(*) from public.order_offers where status = 'pending' and expires_at < v_now - interval '30 seconds'),
    'manual_queue', (select count(*) from public.orders where status = 'intervencao_manual'),
    'stalled_orders', (select count(*) from public.orders where status in ('aceito','em_preparacao','em_deslocamento','no_local','em_instalacao') and updated_at < v_now - interval '4 hours'),
    'finished_without_payout_entry', (select count(*) from public.orders o where o.status = 'finalizado'
                                        and not exists (select 1 from public.financial_transactions t where t.order_id = o.id and t.kind = 'repasse_devido')),
    'stock_inconsistencies', (select count(*) from public.store_products where reserved_qty > stock_qty or stock_qty < 0),
    'open_refunds', (select count(*) from public.incidents where kind = 'estorno' and status not in ('resolvida','encerrada')),
    'failed_jobs', (select count(*) from public.background_jobs where status in ('failed','dead'))
  );
end $$;
revoke execute on function public.system_health() from public, anon;
grant execute on function public.system_health() to authenticated;
revoke execute on function app.cancel_order(uuid, text) from public, anon, authenticated;
