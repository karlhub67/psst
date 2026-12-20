-- Owner login: the owner logs in with a password and then a 6-digit code sent to their email.
-- Only a keyed hash of the code is stored, with a try counter and an expiry. Same SQL as the last entry in worker/schema.ts.
CREATE TABLE IF NOT EXISTS owner_otp (ticket_hash TEXT PRIMARY KEY, code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL);
