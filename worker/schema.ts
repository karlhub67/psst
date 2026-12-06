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
  `CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, gift_id TEXT NOT NULL, from_role TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'text',
    body_enc TEXT NOT NULL, reaction TEXT, deleted INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS msg_gift ON messages(gift_id, id)`,
  `CREATE TABLE IF NOT EXISTS reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT, gift_id TEXT NOT NULL, from_role TEXT NOT NULL, reason TEXT NOT NULL, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS rate (k TEXT PRIMARY KEY, win INTEGER NOT NULL, n INTEGER NOT NULL)`,
];
