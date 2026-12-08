-- Profile fields, card passwords, social-handle filter, "Maybe for you". Mirrors worker/schema.ts.
-- You do NOT need to run this by hand: the Worker adds the missing columns/tables on its first request.
-- (SQLite has no "ADD COLUMN IF NOT EXISTS", so running the ALTER lines twice fails with "duplicate column name".)

-- users.profile_enc: AES-256-GCM JSON {"gender": "...", "hobbies": "..."} (key: APP_ENCRYPTION_KEY)
ALTER TABLE users ADD COLUMN profile_enc TEXT NOT NULL DEFAULT '';

-- Card password. type and hint are AES-GCM encrypted. pw_hash is PBKDF2-SHA256 of the normalized answer
-- (pre-keyed with an HMAC, see docs/SECURITY.md); pw_salt is its random salt. The answer itself is never stored.
ALTER TABLE gifts ADD COLUMN pw_type_enc TEXT NOT NULL DEFAULT '';
ALTER TABLE gifts ADD COLUMN pw_hint_enc TEXT NOT NULL DEFAULT '';
ALTER TABLE gifts ADD COLUMN pw_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE gifts ADD COLUMN pw_salt TEXT NOT NULL DEFAULT '';

-- Social-handle search filter: keyed HMAC (SEARCH_HMAC_KEY) of "social:<platform>:<normalized handle>". Never the handle.
CREATE TABLE IF NOT EXISTS gift_socials (gift_id TEXT NOT NULL, platform TEXT NOT NULL, h TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS socials_h ON gift_socials(platform, h);
CREATE INDEX IF NOT EXISTS socials_gift ON gift_socials(gift_id);

-- Wrong-password counting per gift and per receiver. who = 'u:<user id>' (account) or 'd:<hash of device cookie>' (guest).
CREATE TABLE IF NOT EXISTS gift_attempts (
  gift_id TEXT NOT NULL, who TEXT NOT NULL, fails INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0,
  unlocked INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, PRIMARY KEY (gift_id, who));
CREATE INDEX IF NOT EXISTS attempts_who ON gift_attempts(who, locked);

-- "Maybe for you" cards the user dismissed. k = per-user keyed hash of the gift id (not the id).
CREATE TABLE IF NOT EXISTS maybe_dismissed (user_id TEXT NOT NULL, k TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, k));
