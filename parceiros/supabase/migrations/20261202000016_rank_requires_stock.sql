-- 0016 Produto sem estoque disponível não participa do ranking (não recebe ofertas)
create or replace function app.product_rank(p_store_product uuid, p_override_cents int default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me record; v_battery uuid; v_eff int; v_rank int; v_total int; v_band jsonb := null; v_peers int[];
begin
  select sp.battery_id into v_battery from public.store_products sp where sp.id = p_store_product;
  select * into me from app.competitive_pool(v_battery) p where p.store_product_id = p_store_product;
  if not found then return jsonb_build_object('eligible', false, 'reason', 'inativo'); end if;
  if not me.stock_ok then return jsonb_build_object('eligible', false, 'reason', 'sem_estoque'); end if;
  v_eff := coalesce(p_override_cents + (me.effective_cents - (select payout_cents from public.store_products where id = p_store_product)), me.effective_cents);
  select coalesce(array_agg(p.effective_cents order by p.effective_cents), '{}') into v_peers
  from app.competitive_pool(v_battery) p
  where p.store_id <> me.store_id and p.is_demo = me.is_demo and p.installs = me.installs and p.collects = me.collects
    and p.stock_ok and p.cities && me.cities;
  v_total := cardinality(v_peers) + 1;
  v_rank := 1 + (select count(*) from unnest(v_peers) x where x < v_eff);
  if v_total >= 5 then
    v_band := jsonb_build_object(
      'min_cents', (floor(v_peers[1] / 1000.0) * 1000)::int,
      'max_cents', (ceil(v_peers[greatest(1, ceil(cardinality(v_peers) * 0.25)::int)] / 1000.0) * 1000)::int);
  end if;
  return jsonb_build_object('eligible', true, 'rank', v_rank, 'total', v_total, 'effective_cents', v_eff, 'stock_ok', me.stock_ok,
    'tier', case when v_total = 1 then 'unico' when v_rank = 1 then 'lider' when v_rank <= greatest(2, ceil(v_total / 2.0)) then 'competitivo' else 'acima' end,
    'band', v_band);
end $$;
revoke execute on function app.product_rank(uuid, int) from public, anon, authenticated;
