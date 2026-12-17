BEGIN;

-- A client may attach an upload only to one of their own client requests.
DROP POLICY IF EXISTS hr_client_uploads_insert ON public.hr_client_uploads;
CREATE POLICY hr_client_uploads_insert ON public.hr_client_uploads
FOR INSERT TO authenticated
WITH CHECK (
  uploaded_by = (SELECT auth.uid())
  AND private.can_access_client(client_id)
  AND (
    request_id IS NULL
    OR EXISTS (
      SELECT 1
      FROM public.hr_client_requests r
      WHERE r.id = request_id
        AND r.client_id = hr_client_uploads.client_id
    )
  )
);

COMMIT;
