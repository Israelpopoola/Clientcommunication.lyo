-- 006_add_ghl_location_id_to_firms.sql
-- Adds the GHL sub-account location ID to firms so inbound GHL webhooks
-- can be routed to the correct firm.

ALTER TABLE firms ADD COLUMN IF NOT EXISTS ghl_location_id TEXT UNIQUE;
