DROP INDEX IF EXISTS public.idx_businesses_live_city_state_slug;
CREATE INDEX idx_businesses_live_city_state_slug ON public.businesses (public.slugify(city || '-' || coalesce(state, ''))) WHERE listing_status = 'live';
ANALYZE public.businesses;