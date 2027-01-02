-- Keep only the source ID so the daily publisher cannot recreate a removed show.
CREATE TABLE IF NOT EXISTS public.removed_ticketmaster_events (
  ticketmaster_id text PRIMARY KEY
);
--> statement-breakpoint
-- Jetstream may process either PDS delete before the XRPC handler removes the row.
CREATE OR REPLACE FUNCTION public.remember_removed_ticketmaster_event()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.removed_ticketmaster_events (ticketmaster_id)
  VALUES (lower(OLD.external_ids->>'ticketmaster'))
  ON CONFLICT DO NOTHING;
  RETURN OLD;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS remember_removed_ticketmaster_event ON public.events;
--> statement-breakpoint
CREATE TRIGGER remember_removed_ticketmaster_event AFTER DELETE ON public.events
FOR EACH ROW WHEN (
  OLD.uri LIKE 'at://did:plc:vegqomyce4ssoqs7zwqvgqty/community.lexicon.calendar.event/%'
  AND length(OLD.external_ids->>'ticketmaster') > 0
) EXECUTE FUNCTION public.remember_removed_ticketmaster_event();
