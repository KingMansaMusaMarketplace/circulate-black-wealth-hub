ALTER FUNCTION public.check_function_exists(text) SECURITY INVOKER;
ALTER FUNCTION public.validate_input(jsonb, text) SECURITY INVOKER;
REVOKE EXECUTE ON FUNCTION public.award_qr_scan(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.award_qr_scan(uuid) TO authenticated, service_role;
CREATE OR REPLACE VIEW public.property_price_overrides_public AS
  SELECT po.id, po.property_id, po.date, po.price_per_night, po.created_at
  FROM public.property_price_overrides po
  JOIN public.vacation_properties vp ON vp.id = po.property_id
  WHERE vp.is_active = true AND vp.listing_status = 'approved'::listing_status_enum;