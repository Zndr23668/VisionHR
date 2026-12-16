BEGIN;

ALTER TABLE public.admin_users
  ADD COLUMN IF NOT EXISTS crm_access boolean NOT NULL DEFAULT false;

-- The protected initial superadmin always retains CRM access.
UPDATE public.admin_users
SET crm_access = true, updated_at = now()
WHERE role = 'superadmin' AND crm_access IS DISTINCT FROM true;

CREATE TABLE IF NOT EXISTS public.crm_companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  industry text NOT NULL DEFAULT '',
  website text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_companies_name_idx ON public.crm_companies (lower(name));
CREATE INDEX IF NOT EXISTS crm_companies_owner_idx ON public.crm_companies (owner_id);

CREATE TABLE IF NOT EXISTS public.crm_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name text NOT NULL,
  job_title text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  company_name text NOT NULL DEFAULT '',
  company_id uuid REFERENCES public.crm_companies(id) ON DELETE SET NULL,
  stage text NOT NULL DEFAULT 'lead' CHECK (stage IN ('lead','prospect','customer','inactive')),
  source text NOT NULL DEFAULT 'other',
  tags text[] NOT NULL DEFAULT '{}',
  notes text NOT NULL DEFAULT '',
  last_contacted_at timestamptz,
  next_follow_up_at timestamptz,
  owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_contacts_name_idx ON public.crm_contacts (lower(full_name));
CREATE INDEX IF NOT EXISTS crm_contacts_email_idx ON public.crm_contacts (lower(email));
CREATE INDEX IF NOT EXISTS crm_contacts_stage_idx ON public.crm_contacts (stage, created_at DESC);
CREATE INDEX IF NOT EXISTS crm_contacts_owner_idx ON public.crm_contacts (owner_id);

CREATE TABLE IF NOT EXISTS public.crm_deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  company_id uuid REFERENCES public.crm_companies(id) ON DELETE SET NULL,
  contact_id uuid REFERENCES public.crm_contacts(id) ON DELETE SET NULL,
  amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'USD',
  stage text NOT NULL DEFAULT 'new' CHECK (stage IN ('new','qualified','proposal','negotiation','won','lost')),
  probability integer NOT NULL DEFAULT 10 CHECK (probability BETWEEN 0 AND 100),
  expected_close_date date,
  description text NOT NULL DEFAULT '',
  owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_deals_stage_idx ON public.crm_deals (stage, expected_close_date);
CREATE INDEX IF NOT EXISTS crm_deals_owner_idx ON public.crm_deals (owner_id);

CREATE TABLE IF NOT EXISTS public.crm_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  activity_type text NOT NULL DEFAULT 'task' CHECK (activity_type IN ('call','email','meeting','task','note')),
  description text NOT NULL DEFAULT '',
  related_to_type text NOT NULL DEFAULT 'contact' CHECK (related_to_type IN ('contact','company','deal')),
  related_to_id uuid,
  due_at timestamptz,
  completed_at timestamptz,
  owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_activities_due_idx ON public.crm_activities (due_at) WHERE completed_at IS NULL;
CREATE INDEX IF NOT EXISTS crm_activities_related_idx ON public.crm_activities (related_to_type, related_to_id);
CREATE INDEX IF NOT EXISTS crm_activities_owner_idx ON public.crm_activities (owner_id);

CREATE OR REPLACE FUNCTION private.has_crm_access()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_users AS u
    WHERE u.id = (SELECT auth.uid())
      AND u.status = 'active'
      AND (u.role = 'superadmin' OR u.crm_access IS TRUE)
  );
$$;

REVOKE ALL ON FUNCTION private.has_crm_access() FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.has_crm_access() TO authenticated;

ALTER TABLE public.crm_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_activities ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_companies TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_contacts TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_deals TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.crm_activities TO authenticated;

DROP POLICY IF EXISTS crm_companies_access ON public.crm_companies;
CREATE POLICY crm_companies_access ON public.crm_companies
FOR ALL TO authenticated
USING ((SELECT private.has_crm_access()))
WITH CHECK ((SELECT private.has_crm_access()));

DROP POLICY IF EXISTS crm_contacts_access ON public.crm_contacts;
CREATE POLICY crm_contacts_access ON public.crm_contacts
FOR ALL TO authenticated
USING ((SELECT private.has_crm_access()))
WITH CHECK ((SELECT private.has_crm_access()));

DROP POLICY IF EXISTS crm_deals_access ON public.crm_deals;
CREATE POLICY crm_deals_access ON public.crm_deals
FOR ALL TO authenticated
USING ((SELECT private.has_crm_access()))
WITH CHECK ((SELECT private.has_crm_access()));

DROP POLICY IF EXISTS crm_activities_access ON public.crm_activities;
CREATE POLICY crm_activities_access ON public.crm_activities
FOR ALL TO authenticated
USING ((SELECT private.has_crm_access()))
WITH CHECK ((SELECT private.has_crm_access()));

COMMIT;
