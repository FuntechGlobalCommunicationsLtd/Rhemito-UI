-- Additive migration: Staging Mito Receive Money mirror fields on money_requests
-- Non-breaking: all new columns have defaults or allow NULL.

ALTER TABLE money_requests
  ADD COLUMN IF NOT EXISTS lock_mode text NOT NULL DEFAULT 'receive',
  ADD COLUMN IF NOT EXISTS invoice_snapshot text,
  ADD COLUMN IF NOT EXISTS staging_status text,
  ADD COLUMN IF NOT EXISTS tun text,
  ADD COLUMN IF NOT EXISTS payer_address_json text,
  ADD COLUMN IF NOT EXISTS pending_review_reason text;
