BEGIN;
CREATE TABLE IF NOT EXISTS public.visionhr_analytics_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL CHECK (event_type IN ('page_view','session_start','heartbeat','outbound_click','form_submit')),
  visitor_id uuid NOT NULL,
  session_id uuid NOT NULL,
  page_path text NOT NULL DEFAULT '/',
  page_title text NOT NULL DEFAULT '',
  traffic_source text NOT NULL DEFAULT 'direct',
  referrer_host text NOT NULL DEFAULT '',
  device_type text NOT NULL DEFAULT 'unknown' CHECK (device_type IN ('desktop','mobile','tablet','unknown')),
  browser text NOT NULL DEFAULT 'other' CHECK (browser IN ('chrome','edge','safari','firefox','other')),
  country_code text NOT NULL DEFAULT '',
  country_region text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  outbound_host text NOT NULL DEFAULT '',
  environment text NOT NULL DEFAULT 'production' CHECK (environment IN ('production','preview','development')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS visionhr_analytics_events_created_idx ON public.visionhr_analytics_events (created_at DESC);
CREATE INDEX IF NOT EXISTS visionhr_analytics_events_environment_created_idx ON public.visionhr_analytics_events (environment,created_at DESC);
CREATE INDEX IF NOT EXISTS visionhr_analytics_events_type_created_idx ON public.visionhr_analytics_events (event_type,created_at DESC);
CREATE INDEX IF NOT EXISTS visionhr_analytics_events_session_created_idx ON public.visionhr_analytics_events (session_id,created_at DESC);
CREATE INDEX IF NOT EXISTS visionhr_analytics_events_page_created_idx ON public.visionhr_analytics_events (page_path,created_at DESC);
ALTER TABLE public.visionhr_analytics_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.visionhr_analytics_events FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,DELETE ON TABLE public.visionhr_analytics_events TO service_role;
CREATE OR REPLACE FUNCTION public.visionhr_analytics_report(p_from date,p_environment text,p_live_since timestamptz)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public
AS $function$
WITH scoped AS MATERIALIZED (
 SELECT * FROM public.visionhr_analytics_events
 WHERE environment=p_environment AND created_at >= (p_from::timestamp without time zone AT TIME ZONE 'Asia/Manila')
),
summary AS (
 SELECT count(*) FILTER (WHERE event_type='page_view') AS page_views,
 count(DISTINCT visitor_id) FILTER (WHERE event_type='page_view') AS unique_visitors,
 count(DISTINCT session_id) FILTER (WHERE event_type='session_start') AS visits,
 count(*) FILTER (WHERE event_type='form_submit') AS form_actions,
 count(*) FILTER (WHERE event_type='outbound_click') AS outbound_clicks FROM scoped
),
daily AS (
 SELECT (created_at AT TIME ZONE 'Asia/Manila')::date AS day,
 count(*) FILTER (WHERE event_type='page_view') AS page_views,
 count(DISTINCT visitor_id) FILTER (WHERE event_type='page_view') AS unique_visitors,
 count(DISTINCT session_id) FILTER (WHERE event_type='session_start') AS visits,
 count(*) FILTER (WHERE event_type='form_submit') AS form_actions FROM scoped GROUP BY 1
),
pages AS (
 SELECT page_path,count(*) AS page_views,count(DISTINCT visitor_id) AS unique_visitors
 FROM scoped WHERE event_type='page_view' GROUP BY page_path ORDER BY page_views DESC,page_path ASC LIMIT 12
),
sources AS (
 SELECT traffic_source,count(*) AS visits FROM scoped WHERE event_type='session_start'
 GROUP BY traffic_source ORDER BY visits DESC,traffic_source ASC LIMIT 10
),
locations AS (
 SELECT country_code,country_region,city,
 count(*) FILTER (WHERE event_type='page_view') AS page_views,
 count(DISTINCT visitor_id) FILTER (WHERE event_type='page_view') AS visitors
 FROM scoped WHERE country_code<>'' OR city<>'' GROUP BY country_code,country_region,city
 ORDER BY page_views DESC,country_code,city LIMIT 12
),
live_sessions AS (
 SELECT DISTINCT ON (session_id) session_id,page_path,created_at AS last_seen,city,country_region,country_code,device_type,traffic_source
 FROM scoped WHERE created_at>=p_live_since AND event_type IN ('page_view','heartbeat')
 ORDER BY session_id,created_at DESC
),
recent AS (
 SELECT page_path,last_seen,city,country_region,country_code,device_type,traffic_source FROM live_sessions ORDER BY last_seen DESC LIMIT 25
)
SELECT jsonb_build_object(
 'summary',(SELECT to_jsonb(summary) FROM summary),
 'daily',COALESCE((SELECT jsonb_agg(jsonb_build_object('day',day,'page_views',page_views,'unique_visitors',unique_visitors,'visits',visits,'form_actions',form_actions) ORDER BY day) FROM daily),'[]'::jsonb),
 'top_pages',COALESCE((SELECT jsonb_agg(jsonb_build_object('page_path',page_path,'page_views',page_views,'unique_visitors',unique_visitors) ORDER BY page_views DESC,page_path ASC) FROM pages),'[]'::jsonb),
 'sources',COALESCE((SELECT jsonb_agg(jsonb_build_object('traffic_source',traffic_source,'visits',visits) ORDER BY visits DESC,traffic_source ASC) FROM sources),'[]'::jsonb),
 'locations',COALESCE((SELECT jsonb_agg(jsonb_build_object('country_code',country_code,'country_region',country_region,'city',city,'page_views',page_views,'visitors',visitors) ORDER BY page_views DESC,country_code,city) FROM locations),'[]'::jsonb),
 'live',jsonb_build_object('active_sessions',(SELECT count(*) FROM live_sessions),
 'visitors',COALESCE((SELECT jsonb_agg(jsonb_build_object('page_path',page_path,'last_seen',last_seen,'city',city,'country_region',country_region,'country_code',country_code,'device_type',device_type,'traffic_source',traffic_source) ORDER BY last_seen DESC) FROM recent),'[]'::jsonb))
);
$function$;
REVOKE ALL ON FUNCTION public.visionhr_analytics_report(date,text,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.visionhr_analytics_report(date,text,timestamptz) TO service_role;
COMMIT;