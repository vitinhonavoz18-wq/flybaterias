-- =====================================================================
-- DADOS DE DEMONSTRAÇÃO — SOMENTE PARA DESENVOLVIMENTO / HOMOLOGAÇÃO
-- Tudo aqui é FICTÍCIO e marcado com is_demo = true ou "[DEMO]".
-- Especificações técnicas das baterias são ilustrativas e NÃO devem ser usadas comercialmente.
--
-- Proteção: o script só roda se você liberar explicitamente na mesma sessão:
--   select set_config('app.allow_demo_seed', 'on', false);
-- Senha das contas demo: informada na execução (app.demo_password). Nunca fica no código.
-- =====================================================================
do $seed$
declare
  v_pwd text := current_setting('app.demo_password', true);
  v_has_pwd boolean;
  v_has_identities boolean;
  cat_auto uuid; cat_efb uuid; cat_agm uuid; cat_moto uuid; cat_pick uuid; cat_truck uuid; cat_util uuid;
  b_moura uuid; b_heliar uuid; b_zetta uuid; b_america uuid; b_tudor uuid; b_bosch uuid; b_acdelco uuid;
  bat uuid[] := '{}'; v uuid; s uuid; i int; u uuid;
  stores uuid[] := '{}'; owners uuid[] := '{}';
  v_admin uuid; v_att uuid; v_fin uuid; v_super uuid;
  r jsonb; o uuid; off uuid; k int;
  names text[] := array['[DEMO] Baterias Pituba Express','[DEMO] Barra Energia Auto','[DEMO] Itapuã Baterias 24h','[DEMO] Cabula Car Center','[DEMO] Iguatemi Power Baterias'];
  hoods text[] := array['Pituba','Barra','Itapuã','Cabula','Caminho das Árvores'];
  lats double precision[] := array[-12.9946,-13.0089,-12.9483,-12.9567,-12.9790];
  lngs double precision[] := array[-38.4573,-38.5307,-38.3626,-38.4562,-38.4570];
  base_pay int[] := array[28000, 29000, 30500, 32000, 28500];
begin
  if coalesce(current_setting('app.allow_demo_seed', true), '') <> 'on' then
    raise exception 'Seed de demonstração bloqueado. Execute antes: select set_config(''app.allow_demo_seed'', ''on'', false);';
  end if;
  if coalesce(length(v_pwd), 0) < 12 then
    raise exception 'Defina uma senha forte para as contas demo: select set_config(''app.demo_password'', ''<senha com 12+ caracteres>'', false);';
  end if;
  if exists (select 1 from public.stores where is_demo) then
    raise notice 'Dados de demonstração já existem. Nada foi alterado.'; return;
  end if;

  select exists (select 1 from information_schema.columns where table_schema='auth' and table_name='users' and column_name='encrypted_password') into v_has_pwd;
  select exists (select 1 from information_schema.tables where table_schema='auth' and table_name='identities') into v_has_identities;

  update public.platform_settings set enable_simulator = true;

  -- Categorias e marcas ------------------------------------------------------
  insert into public.battery_categories (slug, name, sort) values
    ('automotivas', 'Baterias automotivas convencionais', 1), ('efb', 'EFB', 2), ('agm', 'AGM', 3), ('motocicletas', 'Motocicletas', 4),
    ('caminhonetes', 'Caminhonetes', 5), ('caminhoes', 'Caminhões', 6), ('utilitarios', 'Utilitários', 7)
  on conflict (slug) do nothing;
  insert into public.battery_categories (slug, name, sort, active) values ('estacionarias', 'Baterias estacionárias', 8, false) on conflict (slug) do nothing;
  select id into cat_auto from public.battery_categories where slug='automotivas';
  select id into cat_efb from public.battery_categories where slug='efb';
  select id into cat_agm from public.battery_categories where slug='agm';
  select id into cat_moto from public.battery_categories where slug='motocicletas';
  select id into cat_pick from public.battery_categories where slug='caminhonetes';
  select id into cat_truck from public.battery_categories where slug='caminhoes';
  select id into cat_util from public.battery_categories where slug='utilitarios';

  insert into public.brands (name, slug) values ('Moura','moura'),('Heliar','heliar'),('Zetta','zetta'),('América','america'),('Tudor','tudor'),('Bosch','bosch'),('ACDelco','acdelco')
  on conflict (slug) do nothing;
  select id into b_moura from public.brands where slug='moura';  select id into b_heliar from public.brands where slug='heliar';
  select id into b_zetta from public.brands where slug='zetta';  select id into b_america from public.brands where slug='america';
  select id into b_tudor from public.brands where slug='tudor';  select id into b_bosch from public.brands where slug='bosch';
  select id into b_acdelco from public.brands where slug='acdelco';

  -- Catálogo demonstrativo (especificações ILUSTRATIVAS) -----------------------
  with ins as (
    insert into public.batteries (brand_id, category_id, model, sku, ampere_hours, cca, technology, polarity, warranty_months, description, is_demo, review_status, data_source)
    values
      (b_moura,   cat_auto, 'Linha DEMO 60Ah',  'DEMO-MOU-60',  60, 450, 'convencional', 'direita', 24, '[DEMO] Ficha ilustrativa', true, 'draft', 'Dados fictícios de demonstração'),
      (b_moura,   cat_efb,  'Linha DEMO EFB 60Ah','DEMO-MOU-EFB60', 60, 520, 'efb', 'direita', 24, '[DEMO] Ficha ilustrativa', true, 'draft', 'Dados fictícios de demonstração'),
      (b_heliar,  cat_auto, 'Linha DEMO 50Ah',  'DEMO-HEL-50',  50, 400, 'convencional', 'direita', 18, '[DEMO] Ficha ilustrativa', true, 'draft', 'Dados fictícios de demonstração'),
      (b_heliar,  cat_agm,  'Linha DEMO AGM 70Ah','DEMO-HEL-AGM70', 70, 720, 'agm', 'direita', 24, '[DEMO] Ficha ilustrativa', true, 'draft', 'Dados fictícios de demonstração'),
      (b_zetta,   cat_auto, 'Linha DEMO 45Ah',  'DEMO-ZET-45',  45, 360, 'convencional', 'esquerda', 12, '[DEMO] Ficha ilustrativa', true, 'draft', 'Dados fictícios de demonstração'),
      (b_america, cat_pick, 'Linha DEMO 90Ah',  'DEMO-AME-90',  90, 700, 'convencional', 'direita', 18, '[DEMO] Ficha ilustrativa', true, 'draft', 'Dados fictícios de demonstração'),
      (b_tudor,   cat_util, 'Linha DEMO 75Ah',  'DEMO-TUD-75',  75, 600, 'convencional', 'direita', 18, '[DEMO] Ficha ilustrativa', true, 'draft', 'Dados fictícios de demonstração'),
      (b_bosch,   cat_efb,  'Linha DEMO EFB 70Ah','DEMO-BOS-EFB70', 70, 650, 'efb', 'direita', 24, '[DEMO] Ficha ilustrativa', true, 'draft', 'Dados fictícios de demonstração'),
      (b_acdelco, cat_auto, 'Linha DEMO 60Ah',  'DEMO-ACD-60',  60, 430, 'convencional', 'direita', 18, '[DEMO] Ficha ilustrativa', true, 'draft', 'Dados fictícios de demonstração'),
      (b_moura,   cat_moto, 'Linha DEMO Moto 5Ah','DEMO-MOU-M5', 5, null, 'convencional', 'universal', 6, '[DEMO] Ficha ilustrativa', true, 'draft', 'Dados fictícios de demonstração'),
      (b_moura,   cat_truck,'Linha DEMO 150Ah', 'DEMO-MOU-150', 150, 1000, 'convencional', 'esquerda', 12, '[DEMO] Ficha ilustrativa', true, 'draft', 'Dados fictícios de demonstração')
    returning id
  ) select array_agg(id) into bat from ins;

  insert into public.vehicles (make, model, year_start, year_end, engine, start_stop, is_demo) values
    ('[DEMO] Fiat', 'Argo', 2018, null, '1.0', false, true), ('[DEMO] Volkswagen', 'Polo', 2018, null, '1.0 TSI', true, true),
    ('[DEMO] Chevrolet', 'Onix', 2020, null, '1.0', false, true), ('[DEMO] Toyota', 'Hilux', 2016, null, '2.8 Diesel', false, true);
  for v in select id from public.vehicles where is_demo loop
    insert into public.vehicle_battery_applications (vehicle_id, battery_id, source, verified, notes)
      values (v, bat[1], 'DEMONSTRAÇÃO — não usar comercialmente', false, 'Aplicação fictícia');
  end loop;

  insert into public.pricing_rules (name, scope, margin_fixed_cents, min_margin_cents) values ('[DEMO] Margem padrão', 'global', 8000, 3000);
  insert into public.pricing_rules (name, scope, technology, margin_fixed_cents, margin_percent_bps, min_margin_cents) values ('[DEMO] Premium AGM/EFB', 'technology', 'agm', 10000, 500, 5000);

  -- Usuários demo -------------------------------------------------------------
  for i in 1..9 loop
    u := gen_random_uuid();
    if v_has_pwd then
      execute format($q$insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_user_meta_data, raw_app_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
        values (%L, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', %L, extensions.crypt(%L, extensions.gen_salt('bf')), now(), %L::jsonb, '{"provider":"email","providers":["email"]}'::jsonb, now(), now(), '', '', '', '')$q$,
        u, case when i <= 5 then 'lojista'||i||'@demo.flybaterias.test' when i = 6 then 'admin@demo.flybaterias.test' when i = 7 then 'atendente@demo.flybaterias.test' when i = 8 then 'financeiro@demo.flybaterias.test' else 'super@demo.flybaterias.test' end,
        v_pwd, jsonb_build_object('full_name', case when i <= 5 then '[DEMO] Lojista '||i when i = 6 then '[DEMO] Admin Operacional' when i = 7 then '[DEMO] Atendente' when i = 8 then '[DEMO] Financeiro' else '[DEMO] Super Admin' end)::text);
      if v_has_identities then
        execute format($q$insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at, last_sign_in_at)
          select gen_random_uuid(), id, id::text, 'email', jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), now(), now(), now() from auth.users where id = %L$q$, u);
      end if;
    else
      insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values (u,
        case when i <= 5 then 'lojista'||i||'@demo.flybaterias.test' when i = 6 then 'admin@demo.flybaterias.test' when i = 7 then 'atendente@demo.flybaterias.test' when i = 8 then 'financeiro@demo.flybaterias.test' else 'super@demo.flybaterias.test' end,
        now(), jsonb_build_object('full_name', '[DEMO] Usuário '||i));
    end if;
    if i <= 5 then owners := owners || u; elsif i = 6 then v_admin := u; elsif i = 7 then v_att := u; elsif i = 8 then v_fin := u; else v_super := u; end if;
  end loop;
  insert into public.platform_staff (user_id, role) values (v_admin, 'ADMIN_OPERACIONAL'), (v_att, 'ATENDENTE_FLY'), (v_fin, 'FINANCEIRO_FLY'), (v_super, 'SUPER_ADMIN');

  -- Lojas parceiras demo -----------------------------------------------------
  for i in 1..5 loop
    insert into public.stores (owner_id, status, trade_name, legal_name, cnpj, phone, whatsapp, cep, street, number, neighborhood, city, state, lat, lng,
        open_24h, max_concurrent_orders, avg_service_minutes, is_demo, submitted_at, terms_accepted_at, privacy_accepted_at, reviewed_at, reviewed_by)
      values (owners[i], 'approved', names[i], names[i] || ' LTDA', lpad((90000000000000 + i)::text, 14, '0'), '7130000000' || i, '719900000' || lpad(i::text, 2, '0'),
        '4000000' || i, 'Rua Fictícia', (100 + i)::text, hoods[i], 'Salvador', 'BA', lats[i], lngs[i], i = 3, 3 + (i % 3), 45 + i * 5, true, now() - interval '30 days', now() - interval '30 days', now() - interval '30 days', now() - interval '29 days', v_admin)
      returning id into s;
    stores := stores || s;
    insert into public.store_members (store_id, user_id, role) values (s, owners[i], 'LOJISTA_OWNER');
    insert into public.store_bank_accounts (store_id, holder_name, holder_document, bank_name, agency, account, pix_key, pix_key_type)
      values (s, names[i] || ' LTDA', lpad((90000000000000 + i)::text, 14, '0'), '[DEMO] Banco Fictício', '0001', '1000' || i || '-0', 'pix-demo-' || i || '@exemplo.test', 'email');
    if i <> 3 then
      for k in 0..6 loop insert into public.store_operating_hours (store_id, weekday, opens_at, closes_at) values (s, k, '00:00', '23:59'); end loop;
    end if;
    -- áreas: bairro próprio + vizinhos + raio
    insert into public.store_service_areas (store_id, kind, city, state, neighborhood, travel_fee_cents) values (s, 'neighborhood', 'Salvador', 'BA', hoods[i], 0);
    insert into public.store_service_areas (store_id, kind, radius_km, travel_fee_cents) values (s, 'radius', 6 + i, case when i = 5 then 1500 else 0 end);
    if i in (1, 5) then insert into public.store_service_areas (store_id, kind, city, state, travel_fee_cents) values (s, 'city', 'Salvador', 'BA', 2000); end if;
    insert into public.delivery_drivers (store_id, name, phone, vehicle) values (s, '[DEMO] Entregador ' || i, '7198888000' || i, 'Moto');
    -- catálogo com preços e estoques variados
    for k in 1..array_length(bat, 1) loop
      if (k + i) % 4 <> 0 then
        insert into public.store_products (store_id, battery_id, payout_cents, stock_qty)
          values (s, bat[k], base_pay[i] + (k - 1) * 2500 + (case when k = 4 then 15000 when k = 11 then 60000 when k = 10 then -20000 else 0 end), case when (k + i) % 5 = 0 then 0 else 2 + ((k * i) % 10) end);
      end if;
    end loop;
    update public.stores set is_online = true where id = s;
  end loop;

  -- Pedidos em diferentes estágios usando o PRÓPRIO motor ---------------------
  perform set_config('request.jwt.claim.sub', v_att::text, true);
  for k in 1..8 loop
    r := app.create_order_internal(jsonb_build_object(
      'customer_name', '[DEMO] Cliente ' || k, 'customer_phone', '7197777000' || k, 'city', 'Salvador', 'neighborhood', hoods[1 + (k % 5)],
      'lat', lats[1 + (k % 5)], 'lng', lngs[1 + (k % 5)], 'street', 'Rua Exemplo', 'address_number', k::text,
      'battery_id', bat[1 + (k % 3)], 'sale_price_cents', 39000 + (k % 3) * 2500, 'vehicle_make', '[DEMO] Fiat', 'vehicle_model', 'Argo', 'vehicle_year', 2020,
      'payment_method', case when k % 4 = 0 then 'na_entrega' else 'pix' end, 'utm_source', case when k % 2 = 0 then 'google' end, 'utm_campaign', case when k % 2 = 0 then 'demo-baterias-salvador' end), 'simulacao');
    o := (r->>'order_id')::uuid;
    select id into off from public.order_offers where order_id = o and status = 'pending';
    if off is not null and k <= 6 then
      perform set_config('request.jwt.claim.sub', (select owner_id::text from public.stores where id = (select store_id from public.order_offers where id = off)), true);
      perform app.accept_offer(off);
      -- avança etapas conforme k
      if k >= 2 then perform app.advance_order(o, 'em_preparacao'); end if;
      if k >= 3 then perform app.advance_order(o, 'em_deslocamento'); end if;
      if k >= 4 then perform app.advance_order(o, 'no_local'); perform app.advance_order(o, 'em_instalacao'); perform app.advance_order(o, 'finalizado', null, null, 'SN-DEMO-' || k, true); end if;
      perform set_config('request.jwt.claim.sub', v_att::text, true);
      update public.stores set cooldown_until = null; -- libera para os próximos pedidos demo
    end if;
  end loop;

  -- Histórico financeiro: recebimentos, validação e um repasse pago
  perform set_config('request.jwt.claim.sub', v_fin::text, true);
  for o in select id from public.orders where is_demo and status = 'finalizado' loop
    perform app.record_payment(o, (select sale_price_cents from public.order_financials where order_id = o), 'pix', 'manual', 'DEMO-' || o, null, '[DEMO] Recebimento fictício');
    perform app.validate_payout(o);
  end loop;
  select store_id into s from public.orders where is_demo and payout_status = 'repasse_pendente' limit 1;
  if s is not null then
    off := app.create_payout(s, array(select id from public.orders where is_demo and store_id = s and payout_status = 'repasse_pendente'), current_date, '[DEMO] Repasse semanal');
    perform app.mark_payout_paid(off, 'DEMO-PIX-0001', null);
  end if;
  insert into public.expenses (category, amount_cents, incurred_on, campaign, description) values
    ('trafego_pago', 45000, current_date - 3, 'demo-baterias-salvador', '[DEMO] Google Ads'), ('operacional', 12000, current_date - 2, null, '[DEMO] Ferramentas');
  insert into public.leads (name, phone, stage, source, vehicle_text, neighborhood, utm_source, utm_campaign, is_demo) values
    ('[DEMO] Lead Ana', '71966660001', 'novo_contato', 'google_ads', 'Onix 2021', 'Pituba', 'google', 'demo-baterias-salvador', true),
    ('[DEMO] Lead Bruno', '71966660002', 'orcamento_enviado', 'whatsapp', 'Hilux 2019', 'Barra', null, null, true),
    ('[DEMO] Lead Carla', '71966660003', 'venda_perdida', 'organico', 'Polo 2020', 'Cabula', null, null, true);
  update public.leads set lost_reason = 'Preço' where name = '[DEMO] Lead Carla';
  update public.stores set cooldown_until = null where is_demo;
  raise notice 'Demo criado: 5 lojas, % baterias, pedidos e histórico.', array_length(bat, 1);
end $seed$;
