-- 1. Developer attribution rows: callers cannot set their own earnings/usage numbers
CREATE OR REPLACE FUNCTION public.enforce_attribution_server_metrics()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND NOT public.is_admin_secure() THEN
    NEW.earnings_attributed := 0;
    NEW.api_calls_generated := 0;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_enforce_attribution_server_metrics ON public.app_business_attributions;
CREATE TRIGGER trg_enforce_attribution_server_metrics
  BEFORE INSERT OR UPDATE ON public.app_business_attributions
  FOR EACH ROW EXECUTE FUNCTION public.enforce_attribution_server_metrics();

-- 2. Recommendations: users may not change their own ranking score
CREATE OR REPLACE FUNCTION public.protect_recommendation_score()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' AND NOT public.is_admin_secure() THEN
    NEW.recommendation_score := OLD.recommendation_score;
    NEW.user_id := OLD.user_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_protect_recommendation_score ON public.ai_recommendations;
CREATE TRIGGER trg_protect_recommendation_score
  BEFORE UPDATE ON public.ai_recommendations
  FOR EACH ROW EXECUTE FUNCTION public.protect_recommendation_score();

-- 3. Ambassador training: only active sales agents and admins
DROP POLICY IF EXISTS "Training content is viewable by authenticated users" ON public.ambassador_training_content;
CREATE POLICY "Training content is viewable by agents and admins"
  ON public.ambassador_training_content FOR SELECT TO authenticated
  USING (is_active = true AND (
    public.is_admin_secure()
    OR EXISTS (SELECT 1 FROM public.sales_agents sa WHERE sa.user_id = auth.uid() AND coalesce(sa.is_active, false))
  ));

-- 4. Marketing materials: signed-in users only
DROP POLICY IF EXISTS "Anyone can view active materials" ON public.marketing_materials;

-- 5. Beta invite codes: cryptographically random
ALTER TABLE public.beta_testers
  ALTER COLUMN beta_code SET DEFAULT upper(encode(extensions.gen_random_bytes(8), 'hex'));