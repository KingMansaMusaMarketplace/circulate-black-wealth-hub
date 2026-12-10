CREATE INDEX IF NOT EXISTS idx_businesses_live_category_slug ON public.businesses (public.slugify(category::text)) WHERE listing_status = 'live';
CREATE INDEX IF NOT EXISTS idx_businesses_live_city_state_slug ON public.businesses (public.slugify(city::text || '-' || coalesce(state::text, ''))) WHERE listing_status = 'live';
ANALYZE public.businesses;