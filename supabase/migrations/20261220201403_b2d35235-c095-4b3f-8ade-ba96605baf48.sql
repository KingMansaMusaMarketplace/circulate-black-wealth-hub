REVOKE EXECUTE ON FUNCTION public.guard_noir_rides_insert() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_security_deposit_host_cols() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "Marketing materials are viewable by agents and admins" ON public.ambassador_marketing_materials;
CREATE POLICY "Marketing materials are viewable by agents and admins" ON public.ambassador_marketing_materials
  FOR SELECT TO authenticated
  USING (is_active = true AND ((select public.is_admin_secure()) OR EXISTS (
    SELECT 1 FROM public.sales_agents sa
    WHERE sa.user_id = (select auth.uid()) AND COALESCE(sa.is_active, false))));