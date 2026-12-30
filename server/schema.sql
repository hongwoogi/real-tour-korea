-- Apply to the preview branch first, then production, as the schema owner.
CREATE TABLE IF NOT EXISTS hall_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  board text NOT NULL CHECK (board ~ '^(full|summary)([.]reverse)?[.](normal|boost|saved)$'),
  owner text NOT NULL CHECK (length(owner) = 64),
  name varchar(12) NOT NULL CHECK (char_length(name) >= 2),
  seconds integer NOT NULL CHECK (seconds > 0),
  dm integer NOT NULL CHECK (dm > 0),
  day date NOT NULL,
  modes smallint NOT NULL DEFAULT 0 CHECK (modes BETWEEN 0 AND 7),
  receipt text NOT NULL UNIQUE CHECK (length(receipt) = 64),
  UNIQUE (board, owner)
);
CREATE UNIQUE INDEX IF NOT EXISTS hall_names ON hall_entries (board, lower(name));
CREATE INDEX IF NOT EXISTS hall_places ON hall_entries (board, seconds, id);

CREATE TABLE IF NOT EXISTS hall_limits (
  bucket text PRIMARY KEY,
  n integer NOT NULL,
  expires timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS hall_expiry ON hall_limits (expires);
