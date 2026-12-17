-- Festival Navigator crew store — complete Neon/Postgres schema.
-- Idempotent: safe to run on a fresh database or re-run on an existing one.
--   psql "$DATABASE_URL" -f db/schema.sql
--
-- The app performs every crew merge as ONE atomic UPDATE through
-- jsonb_deep_merge(), so there is no read-modify-write race anywhere.
-- api/_lib/crew-shared.mjs holds the readable JS twin of the merge semantics
-- (leaf overwrite wins, objects merge recursively, deletions inexpressible).

CREATE OR REPLACE FUNCTION jsonb_deep_merge(base jsonb, ovl jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE result jsonb;
BEGIN
  IF jsonb_typeof(base) = 'object' AND jsonb_typeof(ovl) = 'object' THEN
    SELECT COALESCE(jsonb_object_agg(COALESCE(b.key, o.key),
      CASE WHEN b.value IS NOT NULL AND o.value IS NOT NULL THEN jsonb_deep_merge(b.value, o.value)
           WHEN o.value IS NOT NULL THEN o.value
           ELSE b.value END), '{}'::jsonb)
    INTO result
    FROM jsonb_each(base) b FULL OUTER JOIN jsonb_each(ovl) o ON b.key = o.key;
    RETURN result;
  END IF;
  RETURN COALESCE(ovl, base);
END $fn$;

CREATE TABLE IF NOT EXISTS crews (
  token TEXT PRIMARY KEY CHECK (token ~ '^[A-Za-z0-9_-]{20,40}$'),
  doc JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One person across crews (the "me link"). Two identifiers by design:
--   token — the secret credential; holds access to the whole record, which
--           itself lists every crew token the person is in. Master key.
--   id    — public, safe to stamp into crew docs as people.<Name>.pid so a
--           crew can reference a person WITHOUT exposing their credential
--           (crew docs are readable by anyone holding that crew's link).
CREATE TABLE IF NOT EXISTS persons (
  -- id length range is DISJOINT from the token's {20,40}: a token can never
  -- pass where a pid belongs, even by accident.
  id TEXT PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{10,16}$'),
  token TEXT NOT NULL UNIQUE CHECK (token ~ '^[A-Za-z0-9_-]{20,40}$'),
  doc JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- CREATE TABLE IF NOT EXISTS cannot retighten a CHECK on a table that already
-- exists, and this file advertises itself as idempotent — so the pid
-- disjointness upgrade (pre-v32 range was {8,24}, overlapping token lengths)
-- is applied explicitly. Drop-then-add inside one block is safely re-runnable.
DO $persons_pid_mig$ BEGIN
  ALTER TABLE persons DROP CONSTRAINT IF EXISTS persons_id_check;
  ALTER TABLE persons ADD CONSTRAINT persons_id_check CHECK (id ~ '^[A-Za-z0-9_-]{10,16}$');
END $persons_pid_mig$;

-- Crew-private festivals added via LLM research (api/festival-add.js).
-- Provenance travels with the value: source_urls from search grounding,
-- model, who added it, when. The repo's data/festivals/*.json stays canonical
-- for shared festivals; these are scoped to one crew's token.
CREATE TABLE IF NOT EXISTS custom_festivals (
  token TEXT NOT NULL REFERENCES crews(token) ON DELETE CASCADE,
  fest_id TEXT NOT NULL CHECK (fest_id ~ '^[a-z0-9-]{1,64}$'),
  doc JSONB NOT NULL,
  source_urls JSONB,
  model TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (token, fest_id)
);

-- Add yours (2026-12-16, claude-plans/2026-12-16-add-yours/README.md; the SQL
-- that writes these is api/_lib/add-asks.mjs). A festival a crew saved "for
-- everyone": the festival alone, never the crew or the person, for Gabby's
-- desk on the Air to check again and add to data/festivals through a PR.
-- status: new until the desk settles it, then published or refused; tries
-- counts the desk's looks that couldn't finish (a lookup that failed), so a
-- festival it can't settle stops costing a lookup after a few.
CREATE TABLE IF NOT EXISTS festival_asks (
  fest_id TEXT PRIMARY KEY CHECK (fest_id ~ '^[a-z0-9-]{1,64}$'),
  doc JSONB NOT NULL,
  source_urls JSONB,
  model TEXT,
  asks INTEGER NOT NULL DEFAULT 1,
  tries INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'published', 'refused')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- How many lookups a crew made today (crew:, keyed by a hash of its token,
-- never the token); how many copies for everyone were kept today
-- (share-day) and by each crew this month (share:, the same hash); and what
-- the app spent on Gemini this month (spend-*: dollars in millionths, calls,
-- searches, and whether the $20 and $50 messages went out). Limits and why:
-- api/_lib/add-asks.mjs and api/_lib/gemini-spend.mjs.
CREATE TABLE IF NOT EXISTS ask_counts (
  bucket DATE NOT NULL,
  key TEXT NOT NULL CONSTRAINT ask_counts_key_check
    CHECK (key ~ '^(app-day|app-month|desk-month|share-day|spend-(usd|calls|searches|warned|stopped)|(crew|share):[0-9a-f]{32})$'),
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, key)
);
-- The keys changed after the table was made (2026-12-17: the desk's share:,
-- then dollars in place of the app's and desk's call counts), so the CHECK is
-- re-applied for a table made with an older one. Drop-then-add in one block,
-- safely re-runnable (the persons_pid_mig pattern above). It only ever
-- widens: app-day, app-month and desk-month are retired (no code writes
-- them) but still allowed, so this file can go to the live database before
-- the code that needs spend-* is deployed, without refusing the code still
-- running. Narrowing them out is a later release's (review by 2027-02-01,
-- once the 40-day prune has let their rows go).
DO $ask_counts_key_mig$ BEGIN
  ALTER TABLE ask_counts DROP CONSTRAINT IF EXISTS ask_counts_key_check;
  ALTER TABLE ask_counts ADD CONSTRAINT ask_counts_key_check
    CHECK (key ~ '^(app-day|app-month|desk-month|share-day|spend-(usd|calls|searches|warned|stopped)|(crew|share):[0-9a-f]{32})$');
END $ask_counts_key_mig$;

-- Spotify allowlist requests (the recordOS-style Slack flow, api/access.js).
-- Two separate gates by design: this table only drives in-app UI state; the
-- REAL gate is the owner pasting the email into the Spotify dev dashboard.
CREATE TABLE IF NOT EXISTS access_requests (
  email TEXT PRIMARY KEY CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length(email) <= 254),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ
);
