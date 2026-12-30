BEGIN;

CREATE TABLE IF NOT EXISTS public.hr_client_password_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_name text NOT NULL,
  email text NOT NULL,
  client_id uuid REFERENCES public.hr_clients(id) ON DELETE SET NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  match_status boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewed','reset_email_sent','dismissed')),
  request_ip_hash text NOT NULL DEFAULT '',
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS hr_client_password_requests_inbox_idx
  ON public.hr_client_password_requests(status, requested_at DESC);
CREATE INDEX IF NOT EXISTS hr_client_password_requests_ip_idx
  ON public.hr_client_password_requests(request_ip_hash, requested_at DESC);
ALTER TABLE public.hr_client_password_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hr_client_password_requests FROM anon, authenticated;
GRANT ALL ON public.hr_client_password_requests TO service_role;

-- Keep the existing records and client assignments, but expose only the five
-- service families requested by Visions HR in the active CRM/client catalogue.
UPDATE public.hr_service_catalog
SET is_active = service_code IN (
  'compliance-audit','compliance-calendar','hr-audit-remediation',
  'employment-practices-risk','regulatory-monitoring',
  'recruiting','recruitment_process_design','candidate_screening',
  'interview_coordination','offer_administration','recruitment_reporting',
  'background_check_coordination',
  'training','learning_needs','supervisor_training','employee_training',
  'harassment_prevention','manager-coaching',
  'investigations','grievance_case_management',
  'handbooks','employee_handbook_refresh','policy_library','policy_rollout',
  'remote_hybrid_policy'
),
category = CASE
  WHEN service_code IN ('compliance-audit','compliance-calendar','hr-audit-remediation','employment-practices-risk','regulatory-monitoring') THEN 'Compliance'
  WHEN service_code IN ('recruiting','recruitment_process_design','candidate_screening','interview_coordination','offer_administration','recruitment_reporting','background_check_coordination') THEN 'Recruiting'
  WHEN service_code IN ('training','learning_needs','supervisor_training','employee_training','harassment_prevention','manager-coaching') THEN 'Training'
  WHEN service_code IN ('investigations','grievance_case_management') THEN 'Investigations'
  WHEN service_code IN ('handbooks','employee_handbook_refresh','policy_library','policy_rollout','remote_hybrid_policy') THEN 'Handbooks'
  ELSE category
END,
updated_at = now();

COMMIT;
