BEGIN;

-- A dedicated, unprivileged client-role identity is used for superadmin client preview.
ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS is_preview boolean NOT NULL DEFAULT false;

ALTER TABLE public.hr_clients
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS hr_clients_single_demo_idx
  ON public.hr_clients(is_demo) WHERE is_demo IS TRUE;

-- Persistent demo organization so the superadmin can always enter a realistic client workspace.
INSERT INTO public.hr_clients (
  legal_name, display_name, industry, website, main_phone, main_email, address,
  status, service_plan, portal_enabled, is_demo, internal_notes
)
SELECT
  'VisionHR Client Preview Organization',
  'Client Preview Organization',
  'Professional Services',
  '',
  '',
  '',
  '',
  'active',
  'Client Experience Preview',
  true,
  true,
  'System-created demonstration organization. Use for client-portal preview and testing only.'
WHERE NOT EXISTS (SELECT 1 FROM public.hr_clients WHERE is_demo IS TRUE);

CREATE TABLE IF NOT EXISTS public.hr_client_employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.hr_clients(id) ON DELETE CASCADE,
  employee_number text NOT NULL DEFAULT '',
  first_name text NOT NULL,
  last_name text NOT NULL,
  work_email text NOT NULL DEFAULT '',
  department text NOT NULL DEFAULT '',
  job_title text NOT NULL DEFAULT '',
  employment_type text NOT NULL DEFAULT 'regular'
    CHECK (employment_type IN ('regular','part_time','temporary','contractor','intern','other')),
  employment_status text NOT NULL DEFAULT 'active'
    CHECK (employment_status IN ('active','on_leave','onboarding','separated')),
  hire_date date,
  separation_date date,
  work_location text NOT NULL DEFAULT '',
  manager_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_client_employees_client_idx
  ON public.hr_client_employees(client_id, employment_status, last_name, first_name);
CREATE INDEX IF NOT EXISTS hr_client_employees_email_idx
  ON public.hr_client_employees(client_id, lower(work_email))
  WHERE work_email <> '';

-- Client-submitted work requests cover the HR outsourcing lifecycle. Internal
-- staff notes are deliberately stored in a separate staff-only table.
CREATE TABLE IF NOT EXISTS public.hr_client_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.hr_clients(id) ON DELETE CASCADE,
  request_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  request_type text NOT NULL CHECK (request_type IN (
    'new_hire','offboarding','employee_change','recruiting','payroll',
    'timekeeping','leave_accommodation','benefits','employee_relations',
    'policy_handbook','compliance','training','service_change',
    'company_profile','general'
  )),
  subject text NOT NULL,
  description text NOT NULL DEFAULT '',
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','high')),
  status text NOT NULL DEFAULT 'received'
    CHECK (status IN ('received','triaged','in_progress','waiting_on_client','completed','cancelled')),
  requested_for_date date,
  employee_name text NOT NULL DEFAULT '',
  employee_email text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  submitted_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_client_requests_client_idx
  ON public.hr_client_requests(client_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS hr_client_requests_type_idx
  ON public.hr_client_requests(request_type, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.hr_client_request_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.hr_client_requests(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  sender_name text NOT NULL DEFAULT '',
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_client_request_messages_thread_idx
  ON public.hr_client_request_messages(request_id, created_at);

CREATE TABLE IF NOT EXISTS public.hr_client_request_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.hr_client_requests(id) ON DELETE CASCADE,
  author_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  note text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_client_request_notes_request_idx
  ON public.hr_client_request_notes(request_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.hr_client_calendar_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.hr_clients(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  event_type text NOT NULL DEFAULT 'other'
    CHECK (event_type IN ('payroll','benefits','compliance','renewal','onboarding','meeting','training','other')),
  starts_at timestamptz,
  due_at timestamptz,
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled','completed','cancelled')),
  location text NOT NULL DEFAULT '',
  client_visible boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (starts_at IS NULL OR due_at IS NULL OR due_at >= starts_at)
);
CREATE INDEX IF NOT EXISTS hr_client_calendar_items_client_idx
  ON public.hr_client_calendar_items(client_id, due_at, starts_at);

ALTER TABLE public.hr_client_uploads
  ADD COLUMN IF NOT EXISTS request_id uuid REFERENCES public.hr_client_requests(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS hr_client_uploads_request_idx
  ON public.hr_client_uploads(request_id) WHERE request_id IS NOT NULL;

-- RLS: actual client accounts (including the preview identity) only see rows
-- belonging to a client linked to that authenticated client user. CRM staff
-- keep their separate crm_access path for service delivery.
ALTER TABLE public.hr_client_employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_client_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_client_request_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_client_request_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_client_calendar_items ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.hr_client_employees TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_client_requests TO authenticated;
GRANT SELECT, INSERT ON public.hr_client_request_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_client_request_notes TO authenticated;
GRANT SELECT ON public.hr_client_calendar_items TO authenticated;

DROP POLICY IF EXISTS hr_client_employees_client_read ON public.hr_client_employees;
CREATE POLICY hr_client_employees_client_read ON public.hr_client_employees
FOR SELECT TO authenticated
USING (private.can_access_client(client_id));

DROP POLICY IF EXISTS hr_client_employees_staff_write ON public.hr_client_employees;
CREATE POLICY hr_client_employees_staff_write ON public.hr_client_employees
FOR ALL TO authenticated
USING (private.has_crm_access())
WITH CHECK (private.has_crm_access());

DROP POLICY IF EXISTS hr_client_requests_client_read ON public.hr_client_requests;
CREATE POLICY hr_client_requests_client_read ON public.hr_client_requests
FOR SELECT TO authenticated
USING (private.can_access_client(client_id));

DROP POLICY IF EXISTS hr_client_requests_submit ON public.hr_client_requests;
CREATE POLICY hr_client_requests_submit ON public.hr_client_requests
FOR INSERT TO authenticated
WITH CHECK (
  private.has_crm_access()
  OR (submitted_by = (SELECT auth.uid()) AND private.can_access_client(client_id))
);

DROP POLICY IF EXISTS hr_client_requests_staff_update ON public.hr_client_requests;
CREATE POLICY hr_client_requests_staff_update ON public.hr_client_requests
FOR UPDATE TO authenticated
USING (private.has_crm_access())
WITH CHECK (private.has_crm_access());

DROP POLICY IF EXISTS hr_client_requests_staff_delete ON public.hr_client_requests;
CREATE POLICY hr_client_requests_staff_delete ON public.hr_client_requests
FOR DELETE TO authenticated
USING (private.has_crm_access());

DROP POLICY IF EXISTS hr_client_request_messages_read ON public.hr_client_request_messages;
CREATE POLICY hr_client_request_messages_read ON public.hr_client_request_messages
FOR SELECT TO authenticated
USING (
  private.has_crm_access()
  OR EXISTS (
    SELECT 1 FROM public.hr_client_requests r
    WHERE r.id = request_id AND private.can_access_client(r.client_id)
  )
);

DROP POLICY IF EXISTS hr_client_request_messages_insert ON public.hr_client_request_messages;
CREATE POLICY hr_client_request_messages_insert ON public.hr_client_request_messages
FOR INSERT TO authenticated
WITH CHECK (
  sender_id = (SELECT auth.uid())
  AND (
    private.has_crm_access()
    OR EXISTS (
      SELECT 1 FROM public.hr_client_requests r
      WHERE r.id = request_id AND private.can_access_client(r.client_id)
    )
  )
);

DROP POLICY IF EXISTS hr_client_request_notes_staff_only ON public.hr_client_request_notes;
CREATE POLICY hr_client_request_notes_staff_only ON public.hr_client_request_notes
FOR ALL TO authenticated
USING (private.has_crm_access())
WITH CHECK (private.has_crm_access());

DROP POLICY IF EXISTS hr_client_calendar_client_read ON public.hr_client_calendar_items;
CREATE POLICY hr_client_calendar_client_read ON public.hr_client_calendar_items
FOR SELECT TO authenticated
USING (client_visible IS TRUE AND private.can_access_client(client_id));

DROP POLICY IF EXISTS hr_client_calendar_staff_write ON public.hr_client_calendar_items;
CREATE POLICY hr_client_calendar_staff_write ON public.hr_client_calendar_items
FOR ALL TO authenticated
USING (private.has_crm_access())
WITH CHECK (private.has_crm_access());

-- Seed a few real services and clearly-labelled demo calendar entries for the
-- persistent preview organization. No real employee or client personal data is seeded.
INSERT INTO public.hr_client_services(client_id, service_id, status, service_notes)
SELECT demo.id, catalog.id, 'active', 'Sample service shown in the client preview workspace.'
FROM public.hr_clients demo
JOIN public.hr_service_catalog catalog
  ON catalog.service_code IN ('hr-outsourcing','onboarding','recruiting','payroll-coordination','compliance-calendar')
WHERE demo.is_demo IS TRUE
ON CONFLICT(client_id, service_id) DO NOTHING;

INSERT INTO public.hr_client_calendar_items(client_id, title, description, event_type, due_at, client_visible)
SELECT demo.id, sample.title, sample.description, sample.event_type, now() + sample.offset_value, true
FROM public.hr_clients demo
CROSS JOIN (
  VALUES
    ('DEMO · Payroll input reminder','Example reminder for submitting approved payroll changes and timekeeping information.','payroll', interval '7 days'),
    ('DEMO · HR compliance check-in','Example calendar item for reviewing upcoming HR obligations with your service team.','compliance', interval '21 days')
) AS sample(title, description, event_type, offset_value)
WHERE demo.is_demo IS TRUE
  AND NOT EXISTS (
    SELECT 1 FROM public.hr_client_calendar_items existing
    WHERE existing.client_id = demo.id AND existing.title = sample.title
  );

COMMIT;
