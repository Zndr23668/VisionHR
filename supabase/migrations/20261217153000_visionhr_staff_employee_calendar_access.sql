BEGIN;
-- Staff writes are granted at the SQL privilege layer; RLS continues to restrict
-- every write to authenticated CRM staff through private.has_crm_access().
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_client_employees TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_client_calendar_items TO authenticated;
COMMIT;
