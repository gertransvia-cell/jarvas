DROP POLICY "cloud-docs own write" ON storage.objects;

CREATE POLICY "cloud-docs own write"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'cloud-docs'
  AND owner_id = (select auth.uid()::text)
);