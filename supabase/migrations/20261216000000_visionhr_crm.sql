BEGIN;

-- Staff CRM entitlement is separate from a person's admin/editor role.
ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS crm_access boolean NOT NULL DEFAULT false;
UPDATE public.admin_users
SET crm_access = true, updated_at = now()
WHERE role = 'superadmin' AND crm_access IS DISTINCT FROM true;

CREATE TABLE IF NOT EXISTS public.hr_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name text NOT NULL,
  display_name text NOT NULL DEFAULT '',
  industry text NOT NULL DEFAULT '',
  website text NOT NULL DEFAULT '',
  main_phone text NOT NULL DEFAULT '',
  main_email text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'prospect'
    CHECK (status IN ('prospect','onboarding','active','on_hold','offboarding','offboarded')),
  service_plan text NOT NULL DEFAULT '',
  contract_start date,
  contract_end date,
  assigned_manager uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  internal_notes text NOT NULL DEFAULT '',
  portal_enabled boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_clients_status_idx ON public.hr_clients(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS hr_clients_legal_name_idx ON public.hr_clients(lower(legal_name));
CREATE INDEX IF NOT EXISTS hr_clients_manager_idx ON public.hr_clients(assigned_manager);

CREATE TABLE IF NOT EXISTS public.hr_client_portal_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.hr_clients(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  contact_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  contact_title text NOT NULL DEFAULT '',
  is_primary boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(client_id,user_id)
);
CREATE INDEX IF NOT EXISTS hr_client_portal_users_user_idx ON public.hr_client_portal_users(user_id,status);

-- Preserve existing client-role accounts by turning each unlinked login into a
-- provisional client record and linking the existing portal user to it.
WITH legacy_accounts AS (
  SELECT u.id AS user_id, u.email, u.full_name
  FROM public.admin_users u
  WHERE u.role = 'client' AND u.status = 'active'
    AND NOT EXISTS (
      SELECT 1 FROM public.hr_client_portal_users p WHERE p.user_id = u.id
    )
),
new_clients AS (
  INSERT INTO public.hr_clients (
    legal_name, display_name, main_email, status, portal_enabled, internal_notes, created_by, updated_by
  )
  SELECT
    COALESCE(NULLIF(trim(l.full_name), ''), l.email),
    COALESCE(NULLIF(trim(l.full_name), ''), l.email),
    l.email, 'active', true,
    'Imported from an existing VisionHR client login. Confirm the legal organization name and complete the account profile.',
    l.user_id, l.user_id
  FROM legacy_accounts l
  RETURNING id, main_email
)
INSERT INTO public.hr_client_portal_users (
  client_id, user_id, contact_name, email, is_primary, status
)
SELECT c.id, l.user_id, l.full_name, l.email, true, 'active'
FROM new_clients c
JOIN legacy_accounts l ON lower(l.email) = lower(c.main_email)
ON CONFLICT(client_id,user_id) DO NOTHING;


CREATE TABLE IF NOT EXISTS public.hr_service_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_code text NOT NULL UNIQUE,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'HR support',
  description text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.hr_service_catalog(service_code,name,category,description,sort_order) VALUES
('hr-outsourcing','Outsourced HR Department','Core HR','Ongoing or fractional HR management and day-to-day people operations.',10),
('hr-advisory','HR Advisory & Hotline','Advisory','On-demand HR guidance for owners, managers and supervisors.',20),
('compliance-audit','HR Compliance Audits & Risk Reviews','Compliance','Review HR practices, records and procedures and identify compliance gaps.',30),
('compliance-calendar','Compliance Calendar & Regulatory Updates','Compliance','Track recurring HR obligations, required notices and changing employment requirements.',40),
('handbooks','Employee Handbooks & Policy Development','Policies','Create, review and maintain employee handbooks, workplace policies and procedures.',50),
('employee-relations','Employee Relations & Conflict Resolution','Employee relations','Support employee concerns, workplace conflict, coaching and resolution planning.',60),
('investigations','Workplace Investigations','Employee relations','Conduct or support impartial workplace investigations and findings documentation.',70),
('recruiting','Recruiting & Talent Acquisition','Talent','Job descriptions, candidate sourcing, screening, interviews and hiring coordination.',80),
('onboarding','New-Hire Onboarding','Employee lifecycle','Offer-to-start coordination, new-hire paperwork, orientation and onboarding checklists.',90),
('offboarding','Employee Separation & Offboarding','Employee lifecycle','Resignation and termination process guidance, exit checklists and final documentation coordination.',100),
('personnel-files','Personnel Files & HR Records','Administration','Organize personnel records, required acknowledgements, retention and documentation workflows.',110),
('performance','Performance Management','Employee development','Performance reviews, improvement plans, manager guidance and documentation.',120),
('training','HR Training & Manager Development','Training','Employee, supervisor and manager training on HR practices and workplace expectations.',130),
('leave','Leave & Accommodation Administration','Employee support','Coordinate leave tracking, workplace accommodation workflows and related documentation.',140),
('compensation','Compensation, Job Descriptions & Classification','Compensation','Job description development, role alignment and compensation administration support.',150),
('benefits','Benefits Administration Coordination','Benefits','Support benefits communications, enrollment workflows and vendor coordination.',160),
('payroll-coordination','Payroll & Timekeeping Coordination','Administration','Coordinate payroll inputs, timekeeping processes and HR-related payroll changes.',170),
('workforce-planning','Workforce Planning & Organizational Design','Strategy','Staffing plans, role structures, workforce changes and organizational support.',180),
('engagement','Employee Engagement & Retention','Culture','Employee feedback, engagement planning, retention initiatives and workplace culture support.',190),
('safety','Workplace Safety & Incident Documentation','Risk','HR-side safety process guidance, incident documentation and escalation coordination.',200),
('hr-operations','HR Operations & Process Improvement','Operations','Design and improve repeatable HR workflows, forms, approvals and operating procedures.',210),
('employee-surveys','Employee Surveys & Feedback Programs','Culture','Plan pulse surveys, collect feedback and summarize workforce themes.',220),
('manager-coaching','Manager Coaching & Employee Guidance','Training','Confidential coaching for managers handling people matters and performance concerns.',230)
ON CONFLICT(service_code) DO UPDATE SET
  name=EXCLUDED.name, category=EXCLUDED.category, description=EXCLUDED.description,
  sort_order=EXCLUDED.sort_order, updated_at=now();

CREATE TABLE IF NOT EXISTS public.hr_client_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.hr_clients(id) ON DELETE CASCADE,
  service_id uuid NOT NULL REFERENCES public.hr_service_catalog(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('proposed','active','paused','completed')),
  start_date date,
  end_date date,
  monthly_fee numeric(12,2),
  included_hours numeric(8,2),
  service_notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(client_id,service_id)
);
CREATE INDEX IF NOT EXISTS hr_client_services_client_idx ON public.hr_client_services(client_id,status);

CREATE TABLE IF NOT EXISTS public.hr_client_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.hr_clients(id) ON DELETE CASCADE,
  phase text NOT NULL DEFAULT 'onboarding' CHECK (phase IN ('onboarding','ongoing','offboarding','compliance')),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started','in_progress','blocked','completed','cancelled')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  due_date date,
  completed_at timestamptz,
  visible_to_client boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 100,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_client_tasks_client_idx ON public.hr_client_tasks(client_id,phase,status,due_date);

CREATE TABLE IF NOT EXISTS public.hr_client_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.hr_clients(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'other'
    CHECK (category IN ('agreement','eula','policy','handbook','compliance','onboarding','offboarding','deliverable','other')),
  file_path text NOT NULL DEFAULT '',
  file_name text NOT NULL DEFAULT '',
  mime_type text NOT NULL DEFAULT 'application/octet-stream',
  size_bytes bigint,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','shared','viewed','signed','approved','declined','expired','archived')),
  requires_signature boolean NOT NULL DEFAULT false,
  signature_action text NOT NULL DEFAULT 'signed' CHECK (signature_action IN ('signed','approved')),
  due_at timestamptz,
  shared_at timestamptz,
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_client_documents_client_idx ON public.hr_client_documents(client_id,status,created_at DESC);

CREATE TABLE IF NOT EXISTS public.hr_document_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.hr_client_documents(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES public.hr_clients(id) ON DELETE CASCADE,
  signer_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  signer_name text NOT NULL,
  action text NOT NULL CHECK (action IN ('signed','approved','declined')),
  consent_text text NOT NULL,
  signer_email text NOT NULL DEFAULT '',
  ip_address text NOT NULL DEFAULT '',
  user_agent text NOT NULL DEFAULT '',
  signed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_document_signatures_doc_idx ON public.hr_document_signatures(document_id,signed_at DESC);

CREATE TABLE IF NOT EXISTS public.hr_support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.hr_clients(id) ON DELETE CASCADE,
  ticket_number bigint GENERATED BY DEFAULT AS IDENTITY UNIQUE,
  subject text NOT NULL,
  category text NOT NULL DEFAULT 'general',
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','open','waiting_client','resolved','closed')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_to uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_support_tickets_client_idx ON public.hr_support_tickets(client_id,last_message_at DESC);
CREATE INDEX IF NOT EXISTS hr_support_tickets_status_idx ON public.hr_support_tickets(status,priority,last_message_at DESC);

CREATE TABLE IF NOT EXISTS public.hr_support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.hr_support_tickets(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  sender_name text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  attachment_path text NOT NULL DEFAULT '',
  is_internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(body) > 0 OR length(attachment_path) > 0)
);
CREATE INDEX IF NOT EXISTS hr_support_messages_ticket_idx ON public.hr_support_messages(ticket_id,created_at);

CREATE TABLE IF NOT EXISTS public.hr_client_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.hr_clients(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  visible_to_client boolean NOT NULL DEFAULT false,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_client_events_client_idx ON public.hr_client_events(client_id,created_at DESC);

CREATE OR REPLACE FUNCTION private.has_crm_access()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_users u
    WHERE u.id = (SELECT auth.uid()) AND u.status = 'active'
      AND (u.role = 'superadmin' OR u.crm_access IS TRUE)
  );
$$;

CREATE OR REPLACE FUNCTION private.can_access_client(p_client_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT private.has_crm_access() OR EXISTS (
    SELECT 1
    FROM public.hr_client_portal_users p
    JOIN public.admin_users u ON u.id = p.user_id
    JOIN public.hr_clients c ON c.id = p.client_id
    WHERE p.client_id = p_client_id
      AND p.user_id = (SELECT auth.uid())
      AND p.status = 'active'
      AND u.role = 'client'
      AND u.status = 'active'
      AND c.portal_enabled IS TRUE
      AND c.status <> 'offboarded'
  );
$$;

REVOKE ALL ON FUNCTION private.has_crm_access() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.can_access_client(uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.has_crm_access() TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_access_client(uuid) TO authenticated;

ALTER TABLE public.hr_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_client_portal_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_service_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_client_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_client_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_client_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_document_signatures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_client_events ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_clients TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_client_portal_users TO authenticated;
GRANT SELECT ON public.hr_service_catalog TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_service_catalog TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_client_services TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_client_tasks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_client_documents TO authenticated;
GRANT SELECT, INSERT ON public.hr_document_signatures TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_support_tickets TO authenticated;
GRANT SELECT, INSERT ON public.hr_support_messages TO authenticated;
GRANT SELECT, INSERT ON public.hr_client_events TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.hr_support_tickets_ticket_number_seq TO authenticated;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;

DROP POLICY IF EXISTS hr_clients_select ON public.hr_clients;
CREATE POLICY hr_clients_select ON public.hr_clients FOR SELECT TO authenticated
USING (private.can_access_client(id));
DROP POLICY IF EXISTS hr_clients_write ON public.hr_clients;
CREATE POLICY hr_clients_write ON public.hr_clients FOR ALL TO authenticated
USING (private.has_crm_access()) WITH CHECK (private.has_crm_access());

DROP POLICY IF EXISTS hr_client_portal_users_select ON public.hr_client_portal_users;
CREATE POLICY hr_client_portal_users_select ON public.hr_client_portal_users FOR SELECT TO authenticated
USING (private.has_crm_access() OR user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS hr_client_portal_users_write ON public.hr_client_portal_users;
CREATE POLICY hr_client_portal_users_write ON public.hr_client_portal_users FOR ALL TO authenticated
USING (private.has_crm_access()) WITH CHECK (private.has_crm_access());

DROP POLICY IF EXISTS hr_service_catalog_read ON public.hr_service_catalog;
CREATE POLICY hr_service_catalog_read ON public.hr_service_catalog FOR SELECT TO authenticated
USING (private.has_crm_access() OR is_active);
DROP POLICY IF EXISTS hr_service_catalog_write ON public.hr_service_catalog;
CREATE POLICY hr_service_catalog_write ON public.hr_service_catalog FOR ALL TO authenticated
USING (private.has_crm_access()) WITH CHECK (private.has_crm_access());

DROP POLICY IF EXISTS hr_client_services_access ON public.hr_client_services;
CREATE POLICY hr_client_services_access ON public.hr_client_services FOR SELECT TO authenticated
USING (private.can_access_client(client_id));
DROP POLICY IF EXISTS hr_client_services_write ON public.hr_client_services;
CREATE POLICY hr_client_services_write ON public.hr_client_services FOR ALL TO authenticated
USING (private.has_crm_access()) WITH CHECK (private.has_crm_access());

DROP POLICY IF EXISTS hr_client_tasks_access ON public.hr_client_tasks;
CREATE POLICY hr_client_tasks_access ON public.hr_client_tasks FOR SELECT TO authenticated
USING (private.has_crm_access() OR (visible_to_client AND private.can_access_client(client_id)));
DROP POLICY IF EXISTS hr_client_tasks_write ON public.hr_client_tasks;
CREATE POLICY hr_client_tasks_write ON public.hr_client_tasks FOR ALL TO authenticated
USING (private.has_crm_access()) WITH CHECK (private.has_crm_access());

DROP POLICY IF EXISTS hr_client_documents_access ON public.hr_client_documents;
CREATE POLICY hr_client_documents_access ON public.hr_client_documents FOR SELECT TO authenticated
USING (private.has_crm_access() OR (status <> 'draft' AND status <> 'archived' AND private.can_access_client(client_id)));
DROP POLICY IF EXISTS hr_client_documents_write ON public.hr_client_documents;
CREATE POLICY hr_client_documents_write ON public.hr_client_documents FOR ALL TO authenticated
USING (private.has_crm_access()) WITH CHECK (private.has_crm_access());

DROP POLICY IF EXISTS hr_document_signatures_access ON public.hr_document_signatures;
CREATE POLICY hr_document_signatures_access ON public.hr_document_signatures FOR SELECT TO authenticated
USING (private.has_crm_access() OR (signer_user_id = (SELECT auth.uid()) AND private.can_access_client(client_id)));
DROP POLICY IF EXISTS hr_document_signatures_client_insert ON public.hr_document_signatures;
CREATE POLICY hr_document_signatures_client_insert ON public.hr_document_signatures FOR INSERT TO authenticated
WITH CHECK (
  signer_user_id = (SELECT auth.uid())
  AND private.can_access_client(client_id)
  AND EXISTS (
    SELECT 1 FROM public.hr_client_documents d
    WHERE d.id = document_id AND d.client_id = hr_document_signatures.client_id
      AND d.requires_signature IS TRUE AND d.status IN ('shared','viewed')
  )
);

DROP POLICY IF EXISTS hr_support_tickets_access ON public.hr_support_tickets;
CREATE POLICY hr_support_tickets_access ON public.hr_support_tickets FOR SELECT TO authenticated
USING (private.can_access_client(client_id));
DROP POLICY IF EXISTS hr_support_tickets_insert ON public.hr_support_tickets;
CREATE POLICY hr_support_tickets_insert ON public.hr_support_tickets FOR INSERT TO authenticated
WITH CHECK (
  (private.has_crm_access())
  OR (created_by = (SELECT auth.uid()) AND private.can_access_client(client_id))
);
DROP POLICY IF EXISTS hr_support_tickets_update ON public.hr_support_tickets;
CREATE POLICY hr_support_tickets_update ON public.hr_support_tickets FOR UPDATE TO authenticated
USING (private.has_crm_access()) WITH CHECK (private.has_crm_access());
DROP POLICY IF EXISTS hr_support_tickets_delete ON public.hr_support_tickets;
CREATE POLICY hr_support_tickets_delete ON public.hr_support_tickets FOR DELETE TO authenticated
USING (private.has_crm_access());

DROP POLICY IF EXISTS hr_support_messages_select ON public.hr_support_messages;
CREATE POLICY hr_support_messages_select ON public.hr_support_messages FOR SELECT TO authenticated
USING (
  private.has_crm_access()
  OR (is_internal IS FALSE AND EXISTS (
    SELECT 1 FROM public.hr_support_tickets t
    WHERE t.id = ticket_id AND private.can_access_client(t.client_id)
  ))
);
DROP POLICY IF EXISTS hr_support_messages_insert ON public.hr_support_messages;
CREATE POLICY hr_support_messages_insert ON public.hr_support_messages FOR INSERT TO authenticated
WITH CHECK (
  sender_id = (SELECT auth.uid())
  AND (
    (private.has_crm_access())
    OR (is_internal IS FALSE AND EXISTS (
      SELECT 1 FROM public.hr_support_tickets t
      WHERE t.id = ticket_id AND private.can_access_client(t.client_id)
    ))
  )
);

DROP POLICY IF EXISTS hr_client_events_access ON public.hr_client_events;
CREATE POLICY hr_client_events_access ON public.hr_client_events FOR SELECT TO authenticated
USING (private.has_crm_access() OR (visible_to_client AND private.can_access_client(client_id)));
DROP POLICY IF EXISTS hr_client_events_write ON public.hr_client_events;
CREATE POLICY hr_client_events_write ON public.hr_client_events FOR INSERT TO authenticated
WITH CHECK (private.has_crm_access());

-- Dedicated private bucket for client documents; public website media remains separate.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES (
  'visionhr-client-files','visionhr-client-files',false,52428800,
  ARRAY[
    'application/pdf','image/png','image/jpeg','image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain','text/csv'
  ]
)
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION private.can_access_client_file(object_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  folder text;
  client_uuid uuid;
BEGIN
  folder := (storage.foldername(object_name))[1];
  BEGIN
    client_uuid := folder::uuid;
  EXCEPTION WHEN others THEN
    RETURN false;
  END;
  RETURN private.can_access_client(client_uuid);
END;
$$;
REVOKE ALL ON FUNCTION private.can_access_client_file(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.can_access_client_file(text) TO authenticated;

DROP POLICY IF EXISTS visionhr_client_files_read ON storage.objects;
CREATE POLICY visionhr_client_files_read ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'visionhr-client-files' AND private.can_access_client_file(name));

DROP POLICY IF EXISTS visionhr_client_files_staff_insert ON storage.objects;
CREATE POLICY visionhr_client_files_staff_insert ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'visionhr-client-files' AND private.has_crm_access());

DROP POLICY IF EXISTS visionhr_client_files_staff_update ON storage.objects;
CREATE POLICY visionhr_client_files_staff_update ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id = 'visionhr-client-files' AND private.has_crm_access())
WITH CHECK (bucket_id = 'visionhr-client-files' AND private.has_crm_access());

DROP POLICY IF EXISTS visionhr_client_files_staff_delete ON storage.objects;
CREATE POLICY visionhr_client_files_staff_delete ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'visionhr-client-files' AND private.has_crm_access());


-- Update document state from the immutable approval/signature record.
CREATE OR REPLACE FUNCTION private.apply_hr_document_signature()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE public.hr_client_documents
  SET status = CASE NEW.action
      WHEN 'signed' THEN 'signed'
      WHEN 'approved' THEN 'approved'
      WHEN 'declined' THEN 'declined'
      ELSE status
    END,
    updated_at = now()
  WHERE id = NEW.document_id AND client_id = NEW.client_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.apply_hr_document_signature() FROM PUBLIC;
DROP TRIGGER IF EXISTS hr_document_signature_update_state ON public.hr_document_signatures;
CREATE TRIGGER hr_document_signature_update_state
AFTER INSERT ON public.hr_document_signatures
FOR EACH ROW EXECUTE FUNCTION private.apply_hr_document_signature();

-- Keep the ticket inbox ordered when either side sends a new message.
CREATE OR REPLACE FUNCTION private.bump_hr_ticket_on_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  UPDATE public.hr_support_tickets
  SET last_message_at = NEW.created_at,
      updated_at = now(),
      status = CASE
        WHEN NEW.is_internal THEN status
        ELSE 'open'
      END
  WHERE id = NEW.ticket_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.bump_hr_ticket_on_message() FROM PUBLIC;
DROP TRIGGER IF EXISTS hr_support_message_bump_ticket ON public.hr_support_messages;
CREATE TRIGGER hr_support_message_bump_ticket
AFTER INSERT ON public.hr_support_messages
FOR EACH ROW EXECUTE FUNCTION private.bump_hr_ticket_on_message();


CREATE TABLE IF NOT EXISTS public.hr_client_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.hr_clients(id) ON DELETE CASCADE,
  file_path text NOT NULL,
  file_name text NOT NULL,
  mime_type text NOT NULL DEFAULT 'application/octet-stream',
  size_bytes bigint,
  description text NOT NULL DEFAULT '',
  review_status text NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending','reviewed','accepted','rejected')),
  uploaded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS hr_client_uploads_client_idx ON public.hr_client_uploads(client_id,created_at DESC);
ALTER TABLE public.hr_client_uploads ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.hr_client_uploads TO authenticated;
DROP POLICY IF EXISTS hr_client_uploads_select ON public.hr_client_uploads;
CREATE POLICY hr_client_uploads_select ON public.hr_client_uploads FOR SELECT TO authenticated
USING (private.has_crm_access() OR private.can_access_client(client_id));
DROP POLICY IF EXISTS hr_client_uploads_insert ON public.hr_client_uploads;
CREATE POLICY hr_client_uploads_insert ON public.hr_client_uploads FOR INSERT TO authenticated
WITH CHECK (uploaded_by = (SELECT auth.uid()) AND private.can_access_client(client_id));
DROP POLICY IF EXISTS hr_client_uploads_update ON public.hr_client_uploads;
CREATE POLICY hr_client_uploads_update ON public.hr_client_uploads FOR UPDATE TO authenticated
USING (private.has_crm_access()) WITH CHECK (private.has_crm_access());

DROP POLICY IF EXISTS visionhr_client_files_staff_insert ON storage.objects;
CREATE POLICY visionhr_client_files_staff_insert ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'visionhr-client-files'
  AND (
    private.has_crm_access()
    OR (
      (storage.foldername(name))[2] = 'client-uploads'
      AND private.can_access_client_file(name)
    )
  )
);

COMMIT;
