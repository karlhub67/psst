// Created automatically on the first request (CREATE TABLE IF NOT EXISTS), so no CLI step is needed.
// The same SQL lives in migrations/0001_init.sql for reference.
export const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, username TEXT NOT NULL, username_lc TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT '', pw_hash TEXT NOT NULL, pw_salt TEXT NOT NULL, recovery_hash TEXT NOT NULL,
    socials_enc TEXT NOT NULL DEFAULT '', show_links INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS gifts (
    id TEXT PRIMARY KEY, sender_id TEXT, recipient_user_id TEXT, access_hash TEXT NOT NULL UNIQUE,
    sender_hash TEXT NOT NULL UNIQUE, claim_hash TEXT, design TEXT NOT NULL, category TEXT NOT NULL,
    delivery TEXT NOT NULL, searchable INTEGER NOT NULL DEFAULT 0, meta_enc TEXT NOT NULL,
    title_enc TEXT NOT NULL, message_enc TEXT NOT NULL, hint_enc TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'sealed', closed INTEGER NOT NULL DEFAULT 0, blocked INTEGER NOT NULL DEFAULT 0,
    r_seen INTEGER NOT NULL DEFAULT 0, s_seen INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL, opened_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS gifts_sender ON gifts(sender_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS gifts_recipient ON gifts(recipient_user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS gifts_claim ON gifts(claim_hash)`,
  `CREATE TABLE IF NOT EXISTS gift_keywords (gift_id TEXT NOT NULL, h TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS kw_h ON gift_keywords(h)`,
  // Search index v2 (migrations/0002_search_index.sql). kind: 'w' = whole word, 'p' = prefix (3+ letters).
  // src: 'n' = recipient name, 'k' = sender keywords (hobbies / description). h is always a keyed HMAC, never the word.
  `CREATE TABLE IF NOT EXISTS gift_terms (gift_id TEXT NOT NULL, h TEXT NOT NULL, kind TEXT NOT NULL, src TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS terms_h ON gift_terms(h, kind)`,
  `CREATE INDEX IF NOT EXISTS terms_gift ON gift_terms(gift_id)`,
  // Gifts indexed before v2 only have whole-word hashes (same hash as the new 'w' rows). Copy them once.
  `INSERT INTO gift_terms(gift_id,h,kind,src) SELECT gift_id,h,'w','k' FROM gift_keywords WHERE gift_id NOT IN (SELECT DISTINCT gift_id FROM gift_terms)`,
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, gift_id TEXT NOT NULL, from_role TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'text',
    body_enc TEXT NOT NULL, reaction TEXT, deleted INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS msg_gift ON messages(gift_id, id)`,
  `CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT, gift_id TEXT NOT NULL, from_role TEXT NOT NULL, reason TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS rate (k TEXT PRIMARY KEY, win INTEGER NOT NULL, n INTEGER NOT NULL)`,
  // ---- migrations/0003_profile_password_social.sql ----
  // Keyed HMAC of a normalized social handle (never the handle itself). Only written for searchable gifts.
  `CREATE TABLE IF NOT EXISTS gift_socials (gift_id TEXT NOT NULL, platform TEXT NOT NULL, h TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS socials_h ON gift_socials(platform, h)`,
  `CREATE INDEX IF NOT EXISTS socials_gift ON gift_socials(gift_id)`,
  // Card-password attempts, one row per (gift, receiver). who = 'u:<user id>' or 'd:<hash of device cookie>'.
  `CREATE TABLE IF NOT EXISTS gift_attempts (
    gift_id TEXT NOT NULL, who TEXT NOT NULL, fails INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0,
    unlocked INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, PRIMARY KEY (gift_id, who))`,
  `CREATE INDEX IF NOT EXISTS attempts_who ON gift_attempts(who, locked)`,
  // "Maybe for you" cards a user dismissed. k is a per-user keyed hash, not a gift id.
  `CREATE TABLE IF NOT EXISTS maybe_dismissed (user_id TEXT NOT NULL, k TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, k))`,
];

/**
 * Columns added after the first release. SQLite has no "ADD COLUMN IF NOT EXISTS", so the Worker checks
 * pragma_table_info and adds what is missing (see ensureSchema in lib/api.ts). Same SQL as migrations/0003.
 */
export const COLUMNS: { table: string; column: string; ddl: string }[] = [
  { table: "users", column: "profile_enc", ddl: "ALTER TABLE users ADD COLUMN profile_enc TEXT NOT NULL DEFAULT ''" },
  { table: "gifts", column: "pw_type_enc", ddl: "ALTER TABLE gifts ADD COLUMN pw_type_enc TEXT NOT NULL DEFAULT ''" },
  { table: "gifts", column: "pw_hint_enc", ddl: "ALTER TABLE gifts ADD COLUMN pw_hint_enc TEXT NOT NULL DEFAULT ''" },
  { table: "gifts", column: "pw_hash", ddl: "ALTER TABLE gifts ADD COLUMN pw_hash TEXT NOT NULL DEFAULT ''" },
  { table: "gifts", column: "pw_salt", ddl: "ALTER TABLE gifts ADD COLUMN pw_salt TEXT NOT NULL DEFAULT ''" },
];
