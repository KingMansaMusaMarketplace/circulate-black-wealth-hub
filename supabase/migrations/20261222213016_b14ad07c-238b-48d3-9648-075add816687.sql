CREATE OR REPLACE FUNCTION public.can_use_document_vault(_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  -- A signed-in caller may only ask about themselves; the server may ask about anyone.
  SELECT _user IS NOT NULL
    AND (_user = auth.uid() OR coalesce(auth.role(), '') = 'service_role')
    AND (
    public.has_role(_user, 'admin'::public.app_role)
    OR EXISTS (
      SELECT 1 FROM public.subscribers s
      WHERE s.user_id = _user
        AND s.subscribed = true
        AND (
          (s.subscription_tier LIKE 'kayla\_%' AND s.subscription_tier NOT LIKE 'kayla\_essentials%')
          OR s.subscription_tier IN ('business_pro_kayla', 'business_pro_kayla_annual', 'enterprise')
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.apple_subscriptions a
      WHERE a.user_id = _user
        AND a.status = 'active'
        AND a.expires_date > now()
        AND a.product_id = 'com.mansamusa.starter.monthly'
    )
  );
$$;
REVOKE ALL ON FUNCTION public.can_use_document_vault(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_use_document_vault(uuid) TO authenticated, service_role;