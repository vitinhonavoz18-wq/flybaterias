-- =====================================================================
-- 0008 Segurança: Row Level Security em TODAS as tabelas.
-- Regra de ouro: uma loja nunca enxerga dados de outra loja.
-- Funções internas (schema app) não podem ser chamadas pelos usuários.
-- =====================================================================

-- Funções internas: ninguém executa diretamente (apenas via wrappers públicos)
revoke execute on all functions in schema app from public, anon, authenticated;
-- exceções usadas dentro de políticas RLS (precisam ser executáveis pelo papel do usuário)
grant execute on function app.is_staff(public.platform_role[]), app.is_super_admin(), app.is_ops(), app.is_sales(), app.is_finance(),
  app.is_store_member(uuid, public.store_role[]), app.is_store_manager(uuid), app.my_store_ids(), app.store_role(uuid),
  app.now(), app.settings(), app.forbid_mutation(), app.touch_updated_at(), app.stores_guard(), app.stores_force_offline(),
  app.store_products_guard(), app.order_financials_guard()
  to authenticated;

-- Anônimos não chamam RPCs internas; só as explicitamente liberadas abaixo
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated, service_role;
grant execute on function public.server_time() to anon;

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- profiles --------------------------------------------------------------
create policy profiles_self on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_staff on public.profiles for select to authenticated using (app.is_staff());
create policy profiles_same_store on public.profiles for select to authenticated using (
  exists (select 1 from public.store_members m where m.user_id = profiles.id and m.store_id in (select app.my_store_ids())));
create policy profiles_update_self on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- platform_staff / settings / audit -----------------------------------------
create policy staff_self on public.platform_staff for select to authenticated using (user_id = auth.uid() or app.is_staff());
create policy staff_admin on public.platform_staff for all to authenticated using (app.is_super_admin()) with check (app.is_super_admin());
create policy settings_read on public.platform_settings for select to authenticated using (true);
create policy settings_write on public.platform_settings for update to authenticated using (app.is_super_admin()) with check (app.is_super_admin());
create policy audit_read on public.audit_logs for select to authenticated using (app.is_super_admin() or app.is_ops());
create policy notif_own on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_mark on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy jobs_admin on public.background_jobs for select to authenticated using (app.is_super_admin());

-- stores e dados da loja ------------------------------------------------------
create policy stores_member on public.stores for select to authenticated using (app.is_store_member(id) or app.is_staff());
create policy stores_driver on public.stores for select to authenticated using (exists (select 1 from public.delivery_drivers d where d.store_id = stores.id and d.user_id = auth.uid() and d.active));
create policy stores_update on public.stores for update to authenticated using (app.is_store_manager(id) or app.is_ops()) with check (app.is_store_manager(id) or app.is_ops());

create policy members_read on public.store_members for select to authenticated using (user_id = auth.uid() or app.is_store_member(store_id) or app.is_staff());
create policy members_manage on public.store_members for update to authenticated
  using ((app.is_store_manager(store_id) and role <> 'LOJISTA_OWNER') or app.is_ops())
  with check ((app.is_store_manager(store_id) and role <> 'LOJISTA_OWNER') or app.is_ops());

create policy hours_read on public.store_operating_hours for select to authenticated using (app.is_store_member(store_id) or app.is_staff());
create policy hours_write on public.store_operating_hours for all to authenticated using (app.is_store_manager(store_id) or app.is_ops()) with check (app.is_store_manager(store_id) or app.is_ops());
create policy areas_read on public.store_service_areas for select to authenticated using (app.is_store_member(store_id) or app.is_staff());
create policy areas_write on public.store_service_areas for all to authenticated using (app.is_store_manager(store_id) or app.is_ops()) with check (app.is_store_manager(store_id) or app.is_ops());

-- dados bancários: somente proprietário + financeiro
create policy bank_read on public.store_bank_accounts for select to authenticated
  using (app.is_store_member(store_id, array['LOJISTA_OWNER']::public.store_role[]) or app.is_finance());
create policy bank_write on public.store_bank_accounts for all to authenticated
  using (app.is_store_member(store_id, array['LOJISTA_OWNER']::public.store_role[]))
  with check (app.is_store_member(store_id, array['LOJISTA_OWNER']::public.store_role[]));

create policy docs_read on public.store_documents for select to authenticated using (app.is_store_manager(store_id) or app.is_ops());
create policy docs_insert on public.store_documents for insert to authenticated with check (app.is_store_manager(store_id) and status = 'pending');
create policy docs_review on public.store_documents for update to authenticated using (app.is_ops()) with check (app.is_ops());

create policy drivers_read on public.delivery_drivers for select to authenticated using (app.is_store_member(store_id) or user_id = auth.uid() or app.is_staff());
create policy drivers_write on public.delivery_drivers for all to authenticated using (app.is_store_manager(store_id)) with check (app.is_store_manager(store_id));
create policy invites_read on public.store_invitations for select to authenticated using (app.is_store_manager(store_id));
create policy invites_revoke on public.store_invitations for update to authenticated using (app.is_store_manager(store_id)) with check (app.is_store_manager(store_id));

-- catálogo universal: leitura por qualquer usuário logado; escrita só admins
create policy brands_read on public.brands for select to authenticated using (true);
create policy brands_write on public.brands for all to authenticated using (app.is_ops()) with check (app.is_ops());
create policy cats_read on public.battery_categories for select to authenticated using (true);
create policy cats_write on public.battery_categories for all to authenticated using (app.is_ops()) with check (app.is_ops());
create policy batteries_read on public.batteries for select to authenticated using (true);
create policy batteries_write on public.batteries for all to authenticated using (app.is_ops()) with check (app.is_ops());
create policy vehicles_read on public.vehicles for select to authenticated using (true);
create policy vehicles_write on public.vehicles for all to authenticated using (app.is_ops()) with check (app.is_ops());
create policy vba_read on public.vehicle_battery_applications for select to authenticated using (true);
create policy vba_write on public.vehicle_battery_applications for all to authenticated using (app.is_ops()) with check (app.is_ops());

-- catálogo do parceiro: cada loja vê SOMENTE o próprio preço/estoque
create policy sp_read on public.store_products for select to authenticated using (app.is_store_member(store_id) or app.is_staff(array['ADMIN_OPERACIONAL','FINANCEIRO_FLY']::public.platform_role[]));
create policy sp_insert on public.store_products for insert to authenticated with check (app.is_store_manager(store_id));
create policy sp_update on public.store_products for update to authenticated using (app.is_store_manager(store_id)) with check (app.is_store_manager(store_id));
create policy sp_delete on public.store_products for delete to authenticated using (app.is_store_manager(store_id) and reserved_qty = 0);
create policy price_hist_read on public.product_price_history for select to authenticated using (app.is_store_member(store_id) or app.is_ops());
create policy inv_mov_read on public.inventory_movements for select to authenticated using (app.is_store_member(store_id) or app.is_ops());
create policy inv_res_read on public.inventory_reservations for select to authenticated using (app.is_ops());

-- comercial (somente equipe FlyBaterias)
create policy customers_staff on public.customers for all to authenticated using (app.is_sales()) with check (app.is_sales());
create policy addresses_staff on public.customer_addresses for all to authenticated using (app.is_sales()) with check (app.is_sales());
create policy leads_staff on public.leads for all to authenticated using (app.is_sales()) with check (app.is_sales());
create policy quotes_staff on public.quotes for all to authenticated using (app.is_sales()) with check (app.is_sales());
create policy pricing_read on public.pricing_rules for select to authenticated using (app.is_staff());
create policy pricing_write on public.pricing_rules for all to authenticated using (app.is_super_admin()) with check (app.is_super_admin());

-- pedidos: a loja só vê pedidos ATRIBUÍDOS a ela (após aceitar)
create policy orders_staff on public.orders for select to authenticated using (app.is_staff());
create policy orders_store on public.orders for select to authenticated using (store_id is not null and app.is_store_member(store_id));
create policy orders_staff_update on public.orders for update to authenticated using (app.is_sales()) with check (app.is_sales());
create policy fin_staff on public.order_financials for select to authenticated using (app.is_staff(array['ADMIN_OPERACIONAL','FINANCEIRO_FLY']::public.platform_role[]));
create policy osh_read on public.order_status_history for select to authenticated using (
  app.is_staff() or exists (select 1 from public.orders o where o.id = order_id and o.store_id is not null and app.is_store_member(o.store_id)));
create policy offers_store on public.order_offers for select to authenticated using (app.is_store_member(store_id) or app.is_staff());
create policy evals_admin on public.order_distribution_evaluations for select to authenticated using (app.is_ops());
create policy photos_read on public.order_photos for select to authenticated using (app.is_store_member(store_id) or app.is_staff()
  or exists (select 1 from public.orders o join public.delivery_drivers d on d.id = o.driver_id where o.id = order_id and d.user_id = auth.uid()));
create policy photos_insert on public.order_photos for insert to authenticated with check (
  exists (select 1 from public.orders o where o.id = order_id and o.store_id = order_photos.store_id
          and (app.is_store_member(o.store_id) or exists (select 1 from public.delivery_drivers d where d.id = o.driver_id and d.user_id = auth.uid()))));

-- pós-venda
create policy incidents_staff on public.incidents for all to authenticated using (app.is_sales()) with check (app.is_sales());
create policy incidents_store on public.incidents for select to authenticated using (store_id is not null and app.is_store_member(store_id));
create policy inc_ev_read on public.incident_events for select to authenticated using (
  exists (select 1 from public.incidents i where i.id = incident_id and (app.is_sales() or (i.store_id is not null and app.is_store_member(i.store_id)))));
create policy inc_ev_insert on public.incident_events for insert to authenticated with check (author_id = auth.uid() and
  exists (select 1 from public.incidents i where i.id = incident_id and (app.is_sales() or (i.store_id is not null and app.is_store_member(i.store_id)))));

-- financeiro
create policy ledger_finance on public.financial_transactions for select to authenticated using (app.is_finance());
create policy ledger_store on public.financial_transactions for select to authenticated using (
  account = 'store_payable' and store_id is not null and app.is_store_manager(store_id));
create policy payments_finance on public.payments for select to authenticated using (app.is_finance());
create policy payouts_finance on public.payouts for select to authenticated using (app.is_finance() or app.is_store_manager(store_id));
create policy payout_items_read on public.payout_items for select to authenticated using (
  app.is_finance() or exists (select 1 from public.payouts p where p.id = payout_id and app.is_store_manager(p.store_id)));
create policy expenses_finance on public.expenses for all to authenticated using (app.is_finance()) with check (app.is_finance());

-- Escrita direta bloqueada nas tabelas controladas pelo motor (somente via funções)
revoke insert, update, delete on public.order_offers, public.order_distribution_evaluations, public.inventory_reservations,
  public.inventory_movements, public.product_price_history, public.order_status_history, public.financial_transactions,
  public.payments, public.payouts, public.payout_items, public.order_financials, public.audit_logs, public.background_jobs,
  public.platform_staff
  from authenticated;
grant insert, update, delete on public.platform_staff to authenticated; -- protegido pela política staff_admin
revoke insert, delete on public.orders, public.stores, public.store_members, public.notifications from authenticated;
-- lojista só altera colunas operacionais do pedido via advance_order; equipe pode editar observações
revoke update on public.orders from authenticated;
grant update (notes, technical_notes, priority, requested_deadline) on public.orders to authenticated;
