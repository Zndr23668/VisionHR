BEGIN;
GRANT USAGE, SELECT ON SEQUENCE public.hr_client_requests_request_number_seq TO authenticated;
COMMIT;
