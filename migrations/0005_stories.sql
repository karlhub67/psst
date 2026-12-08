-- Stories: book-style posts (a title plus 1-30 text pages), hearts, comments, reports. Mirrors worker/schema.ts.
-- You do NOT need to run this by hand: the Worker creates the tables on its first request (CREATE ... IF NOT EXISTS, safe to repeat).

CREATE TABLE IF NOT EXISTS stories (
  id TEXT PRIMARY KEY, author_id TEXT NOT NULL, title TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS stories_feed ON stories(hidden, created_at);
CREATE INDEX IF NOT EXISTS stories_author ON stories(author_id, created_at);
CREATE TABLE IF NOT EXISTS story_pages (story_id TEXT NOT NULL, page_number INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY (story_id, page_number));
CREATE TABLE IF NOT EXISTS story_hearts (story_id TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (story_id, user_id));
CREATE INDEX IF NOT EXISTS story_hearts_user ON story_hearts(user_id);
CREATE TABLE IF NOT EXISTS story_comments (
  id TEXT PRIMARY KEY, story_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS story_comments_story ON story_comments(story_id, created_at);
CREATE INDEX IF NOT EXISTS story_comments_user ON story_comments(user_id);
CREATE TABLE IF NOT EXISTS story_reports (
  story_id TEXT NOT NULL, who TEXT NOT NULL, reason TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (story_id, who));
