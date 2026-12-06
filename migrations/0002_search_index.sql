-- Search index v2: whole-word + prefix hashes so "car" can find "carl". Mirrors worker/schema.ts.
-- h is an HMAC (key: SEARCH_HMAC_KEY) of the word or of "p:" + the prefix. Words are never stored.
CREATE TABLE IF NOT EXISTS gift_terms (gift_id TEXT NOT NULL, h TEXT NOT NULL, kind TEXT NOT NULL, src TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS terms_h ON gift_terms(h, kind);
CREATE INDEX IF NOT EXISTS terms_gift ON gift_terms(gift_id);
-- Older gifts only have whole-word hashes (identical to the new 'w' hashes). Prefix search needs the original
-- words, which we don't have, so those gifts stay findable by whole word only.
INSERT INTO gift_terms(gift_id,h,kind,src) SELECT gift_id,h,'w','k' FROM gift_keywords WHERE gift_id NOT IN (SELECT DISTINCT gift_id FROM gift_terms);
