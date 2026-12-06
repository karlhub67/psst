# Database

Cloudflare D1 (SQLite). The Worker creates the tables itself on first request: see `worker/schema.ts`
(`migrations/0001_init.sql` is a reference copy).

Tables: users, sessions, gifts, gift_terms, gift_keywords (old, read-only), messages, reports, rate.

Encrypted with AES-256-GCM (key: APP_ENCRYPTION_KEY): gift title, message, hint, recipient details, chat messages, users' social links.
Not stored in plain text: passwords (PBKDF2-SHA256), session tokens, gift links, sender links, claim codes, recovery codes (all hashed).
Search keywords are stored only as HMAC hashes (key: SEARCH_HMAC_KEY), so search works without keeping the words readable.
`gift_terms` holds one hash per whole word (`kind='w'`) and one per prefix of 3+ letters (`kind='p'`, hashed as `p:<prefix>`), tagged with where the word came from (`src='n'` recipient name, `src='k'` sender keywords).
Migration `0002_search_index.sql` creates it and copies old whole-word hashes from `gift_keywords`, which is no longer written to.
