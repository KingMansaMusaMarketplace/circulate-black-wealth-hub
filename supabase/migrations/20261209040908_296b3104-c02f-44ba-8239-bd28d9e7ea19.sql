ALTER TABLE public.daily_ops_digests ADD COLUMN IF NOT EXISTS briefing jsonb;
GRANT SELECT ON public.daily_ops_digests TO authenticated;
GRANT ALL ON public.daily_ops_digests TO service_role;