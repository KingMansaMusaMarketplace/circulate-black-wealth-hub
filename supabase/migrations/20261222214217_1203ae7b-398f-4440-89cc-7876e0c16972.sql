DROP POLICY IF EXISTS "Signed-in users can read listed marketing materials" ON storage.objects;

CREATE POLICY "Admins can read marketing materials"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'marketing-materials'
  AND public.has_role(auth.uid(), 'admin'::public.app_role)
);