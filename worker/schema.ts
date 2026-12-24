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
  `CREATE TABLE IF NOT EXISTS gift_links (h TEXT PRIMARY KEY, gift_id TEXT NOT NULL)`,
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
  // ---- migrations/0004_feed.sql ----
  // Public feed. Plain text only (no photos, files or links, see lib/safety.ts). Posts are public on purpose, so they are not encrypted.
  // hidden = 1 after 3 different people report it. Counts (hearts, comments) are computed, not stored, so they can't drift.
  `CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'text', caption TEXT NOT NULL DEFAULT '', body TEXT NOT NULL,
    hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS posts_feed ON posts(hidden, created_at)`,
  `CREATE INDEX IF NOT EXISTS posts_user ON posts(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS post_hearts (post_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (post_id, user_id))`,
  `CREATE INDEX IF NOT EXISTS hearts_user ON post_hearts(user_id)`,
  `CREATE TABLE IF NOT EXISTS post_comments (
    id TEXT PRIMARY KEY, post_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS comments_post ON post_comments(post_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS comments_user ON post_comments(user_id)`,
  // One row per (post, comment or '', reporter). Three different reporters hide the post or comment.
  `CREATE TABLE IF NOT EXISTS post_reports (
    post_id TEXT NOT NULL, comment_id TEXT NOT NULL DEFAULT '', who TEXT NOT NULL, reason TEXT NOT NULL, created_at INTEGER NOT NULL,
    PRIMARY KEY (post_id, comment_id, who))`,
  // ---- migrations/0005_stories.sql ----
  // Stories: a title plus 1-30 text pages (book style). Public on purpose, so not encrypted. Hearts and comment counts are computed.
  `CREATE TABLE IF NOT EXISTS stories (
    id TEXT PRIMARY KEY, author_id TEXT NOT NULL, title TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS stories_feed ON stories(hidden, created_at)`,
  `CREATE INDEX IF NOT EXISTS stories_author ON stories(author_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS story_pages (story_id TEXT NOT NULL, page_number INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY (story_id, page_number))`,
  `CREATE TABLE IF NOT EXISTS story_hearts (story_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (story_id, user_id))`,
  `CREATE INDEX IF NOT EXISTS story_hearts_user ON story_hearts(user_id)`,
  `CREATE TABLE IF NOT EXISTS story_comments (
    id TEXT PRIMARY KEY, story_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS story_comments_story ON story_comments(story_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS story_comments_user ON story_comments(user_id)`,
  `CREATE TABLE IF NOT EXISTS story_reports (
    story_id TEXT NOT NULL, who TEXT NOT NULL, reason TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (story_id, who))`,
  // ---- migrations/0006_social_media.sql ----
  // Follows: one row per (follower, followed person). The primary key makes a double follow impossible.
  `CREATE TABLE IF NOT EXISTS follows (follower_id TEXT NOT NULL, followee_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (follower_id, followee_id))`,
  `CREATE INDEX IF NOT EXISTS follows_followee ON follows(followee_id, created_at)`,
  // Ultimate Gift media (photos, videos, voice recordings). D1 has no big-file storage, so every file is cut into base64 chunks
  // (about 500 KB each) in media_chunks. gift_id stays NULL until the gift is created (upload first, attach on send).
  `CREATE TABLE IF NOT EXISTS media (
    id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, gift_id TEXT, kind TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL,
    chunks INTEGER NOT NULL, got INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS media_gift ON media(gift_id)`,
  `CREATE INDEX IF NOT EXISTS media_owner ON media(owner_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS media_chunks (media_id TEXT NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (media_id, n))`,
  // ---- migrations/0007_owner.sql ----
  // One row per pending owner login: a keyed hash of the emailed 6-digit code (never the code), a try counter and an expiry.
  `CREATE TABLE IF NOT EXISTS owner_otp (ticket_hash TEXT PRIMARY KEY, code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, expires_at INTEGER NOT NULL)`,
];

/**
 * Columns added after the first release. SQLite has no "ADD COLUMN IF NOT EXISTS", so the Worker checks
 * pragma_table_info and adds what is missing (see ensureSchema in lib/api.ts). Same SQL as migrations/0003.
 */
export const COLUMNS: { table: string; column: string; ddl: string }[] = [
  { table: "users", column: "profile_enc", ddl: "ALTER TABLE users ADD COLUMN profile_enc TEXT NOT NULL DEFAULT ''" },
  // Profile photo and cover photo: small JPEGs (resized in the browser) kept as base64, shown only to their owner. photo_v changes on every edit.
  { table: "users", column: "avatar_b64", ddl: "ALTER TABLE users ADD COLUMN avatar_b64 TEXT NOT NULL DEFAULT ''" },
  { table: "users", column: "cover_b64", ddl: "ALTER TABLE users ADD COLUMN cover_b64 TEXT NOT NULL DEFAULT ''" },
  { table: "users", column: "photo_v", ddl: "ALTER TABLE users ADD COLUMN photo_v INTEGER NOT NULL DEFAULT 0" },
  { table: "gifts", column: "pw_type_enc", ddl: "ALTER TABLE gifts ADD COLUMN pw_type_enc TEXT NOT NULL DEFAULT ''" },
  { table: "gifts", column: "pw_hint_enc", ddl: "ALTER TABLE gifts ADD COLUMN pw_hint_enc TEXT NOT NULL DEFAULT ''" },
  { table: "gifts", column: "pw_hash", ddl: "ALTER TABLE gifts ADD COLUMN pw_hash TEXT NOT NULL DEFAULT ''" },
  { table: "gifts", column: "pw_salt", ddl: "ALTER TABLE gifts ADD COLUMN pw_salt TEXT NOT NULL DEFAULT ''" },
  // ---- migrations/0006_social_media.sql ----
  // kind: 'card' (a Confession / Gift) or 'ultimate' (an Ultimate Gift). pages_enc: AES-GCM JSON of an Ultimate Gift's pages.
  { table: "gifts", column: "kind", ddl: "ALTER TABLE gifts ADD COLUMN kind TEXT NOT NULL DEFAULT 'card'" },
  { table: "gifts", column: "intro", ddl: "ALTER TABLE gifts ADD COLUMN intro TEXT NOT NULL DEFAULT ''" },
  { table: "gifts", column: "pages_enc", ddl: "ALTER TABLE gifts ADD COLUMN pages_enc TEXT NOT NULL DEFAULT ''" },
  // Time of the last edit (0 = never edited). Shown as "Edited" next to the nickname.
  { table: "posts", column: "edited_at", ddl: "ALTER TABLE posts ADD COLUMN edited_at INTEGER NOT NULL DEFAULT 0" },
  { table: "stories", column: "edited_at", ddl: "ALTER TABLE stories ADD COLUMN edited_at INTEGER NOT NULL DEFAULT 0" },
];
