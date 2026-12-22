-- 1) Security deposits: only the platform (payments) or an administrator records a deposit hold.
DROP POLICY IF EXISTS "System can create deposit holds" ON public.security_deposit_holds;

-- 2) Document vault: the plan check now lives in the database, not only on the page.
CREATE OR REPLACE FUNCTION public.can_use_document_vault(_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _user IS NOT NULL AND (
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

DROP POLICY IF EXISTS "Business owners can manage documents" ON public.document_records;
CREATE POLICY "Business owners can manage documents" ON public.document_records
  FOR ALL TO authenticated
  USING (public.can_use_document_vault(auth.uid()) AND EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = document_records.business_id AND b.owner_id = auth.uid()))
  WITH CHECK (public.can_use_document_vault(auth.uid()) AND EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = document_records.business_id AND b.owner_id = auth.uid()));

DROP POLICY IF EXISTS "Business owners can manage embeddings" ON public.document_embeddings;
CREATE POLICY "Business owners can manage embeddings" ON public.document_embeddings
  FOR ALL TO authenticated
  USING (public.can_use_document_vault(auth.uid()) AND EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = document_embeddings.business_id AND b.owner_id = auth.uid()))
  WITH CHECK (public.can_use_document_vault(auth.uid()) AND EXISTS (SELECT 1 FROM public.businesses b WHERE b.id = document_embeddings.business_id AND b.owner_id = auth.uid()));

-- 3) Marketing materials: files are read through short-lived links by signed-in users only.
DROP POLICY IF EXISTS "Signed-in users can read marketing materials" ON storage.objects;
CREATE POLICY "Signed-in users can read marketing materials" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'marketing-materials');