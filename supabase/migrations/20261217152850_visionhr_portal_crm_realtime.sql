-- Enable scoped change streams for the VisionHR client portal and staff CRM.
-- Existing row-level access policies remain the source of truth for row visibility.
do $$
declare
  table_name text;
  target_tables text[] := array[
    'hr_clients',
    'hr_client_portal_users',
    'hr_client_services',
    'hr_client_tasks',
    'hr_client_documents',
    'hr_document_signatures',
    'hr_client_calendar_items',
    'hr_client_requests',
    'hr_client_request_messages',
    'hr_client_request_notes',
    'hr_client_employees',
    'hr_client_uploads',
    'hr_client_events',
    'hr_support_tickets',
    'hr_support_messages',
    'hr_service_catalog'
  ];
begin
  if not exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) then
    raise exception 'The supabase_realtime publication does not exist';
  end if;

  foreach table_name in array target_tables loop
    if to_regclass(format('public.%I', table_name)) is not null
       and not exists (
         select 1
         from pg_publication_tables
         where pubname = 'supabase_realtime'
           and schemaname = 'public'
           and tablename = table_name
       ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end
$$;
