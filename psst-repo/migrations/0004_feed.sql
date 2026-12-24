-- Public feed: text posts and notes, hearts, comments, reports. Mirrors worker/schema.ts.
-- You do NOT need to run this by hand: the Worker creates the tables on its first request (CREATE ... IF NOT EXISTS, safe to repeat).

-- Plain text only: no photos, files or links (worker/lib/safety.ts). Public on purpose, so not encrypted.
-- kind: 'text' or 'note'. hidden = 1 after 3 different people report it. Hearts and comment counts are computed, not stored.
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'text', caption TEXT NOT NULL DEFAULT '', body TEXT NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS posts_feed ON posts(hidden, created_at);
CREATE INDEX IF NOT EXISTS posts_user ON posts(user_id, created_at);

-- One heart per person per post (the primary key enforces it). Heart is the only reaction.
CREATE TABLE IF NOT EXISTS post_hearts (post_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (post_id, user_id));
CREATE INDEX IF NOT EXISTS hearts_user ON post_hearts(user_id);

CREATE TABLE IF NOT EXISTS post_comments (
  id TEXT PRIMARY KEY, post_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS comments_post ON post_comments(post_id, created_at);
CREATE INDEX IF NOT EXISTS comments_user ON post_comments(user_id);

-- One row per (post, comment or '', reporter). Three different reporters hide the post or comment.
CREATE TABLE IF NOT EXISTS post_reports (
  post_id TEXT NOT NULL, comment_id TEXT NOT NULL DEFAULT '', who TEXT NOT NULL, reason TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, comment_id, who));
