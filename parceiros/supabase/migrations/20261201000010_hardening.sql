-- 0010 Endurecimento recomendado pelo Security Advisor: search_path fixo nas funções auxiliares.
alter function app.touch_updated_at() set search_path = '';
alter function app.forbid_mutation() set search_path = '';
alter function app.haversine_km(double precision, double precision, double precision, double precision) set search_path = '';
alter function app.norm(text) set search_path = '';
alter function app.order_financials_guard() set search_path = '';
alter function app.stores_guard() set search_path = '';
alter function app.stores_force_offline() set search_path = '';
alter function app.point_in_polygon(double precision, double precision, jsonb) set search_path = '';
alter function app.allowed_transition(public.order_status, public.order_status, text) set search_path = '';
alter function app.store_products_guard() set search_path = '';
