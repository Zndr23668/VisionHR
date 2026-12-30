-- Preserve the source client number from legacy client registers.
-- The CRM continues to use its UUID primary key for relationships.
alter table public.hr_clients
  add column if not exists source_client_id text;

create unique index if not exists hr_clients_source_client_id_uidx
  on public.hr_clients (source_client_id)
  where source_client_id is not null and btrim(source_client_id) <> '';

comment on column public.hr_clients.source_client_id is
  'External client identifier from legacy client registers and bulk imports; distinct from the internal UUID primary key.';
