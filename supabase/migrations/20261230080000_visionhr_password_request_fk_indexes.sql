CREATE INDEX IF NOT EXISTS hr_client_password_requests_client_idx
  ON public.hr_client_password_requests(client_id);
CREATE INDEX IF NOT EXISTS hr_client_password_requests_user_idx
  ON public.hr_client_password_requests(user_id);
CREATE INDEX IF NOT EXISTS hr_client_password_requests_reviewer_idx
  ON public.hr_client_password_requests(reviewed_by);
