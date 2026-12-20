-- Follows, Ultimate Gift (pages + media), post/story edits. Mirrors worker/schema.ts. All changes only ADD things.
-- You do NOT need to run this by hand: the Worker creates the tables and adds the missing columns on its first request.
-- (SQLite has no "ADD COLUMN IF NOT EXISTS", so running the ALTER lines twice fails with "duplicate column name", which is harmless.)

CREATE TABLE IF NOT EXISTS follows (follower_id TEXT NOT NULL, followee_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (follower_id, followee_id));
CREATE INDEX IF NOT EXISTS follows_followee ON follows(followee_id, created_at);

-- Media is stored in D1 as base64 chunks (about 500 KB each). gift_id is NULL until the Ultimate Gift is sent.
CREATE TABLE IF NOT EXISTS media (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, gift_id TEXT, kind TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, chunks INTEGER NOT NULL, got INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS media_gift ON media(gift_id);
CREATE INDEX IF NOT EXISTS media_owner ON media(owner_id, created_at);
CREATE TABLE IF NOT EXISTS media_chunks (media_id TEXT NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (media_id, n));

ALTER TABLE gifts ADD COLUMN kind TEXT NOT NULL DEFAULT 'card';      -- 'card' | 'ultimate'
ALTER TABLE gifts ADD COLUMN pages_enc TEXT NOT NULL DEFAULT '';     -- AES-GCM JSON of the Ultimate Gift pages
ALTER TABLE posts ADD COLUMN edited_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE stories ADD COLUMN edited_at INTEGER NOT NULL DEFAULT 0;
