# Database

Cloudflare D1 (SQLite). The Worker creates the tables itself on first request: see `worker/schema.ts`
(`migrations/0001_init.sql` is a reference copy).

Tables: users, sessions, gifts, gift_terms, gift_socials, gift_attempts, maybe_dismissed, gift_keywords (old, read-only), messages, reports, rate.

Encrypted with AES-256-GCM (key: APP_ENCRYPTION_KEY): gift title, message, hint, recipient details, chat messages, users' social links.
Not stored in plain text: passwords (PBKDF2-SHA256), session tokens, gift links, sender links, claim codes, recovery codes (all hashed).
Search keywords are stored only as HMAC hashes (key: SEARCH_HMAC_KEY), so search works without keeping the words readable.
`gift_terms` holds one hash per whole word (`kind='w'`) and one per prefix of 3+ letters (`kind='p'`, hashed as `p:<prefix>`), tagged with where the word came from (`src='n'` recipient name, `src='k'` sender keywords).
Migration `0002_search_index.sql` creates it and copies old whole-word hashes from `gift_keywords`, which is no longer written to.

## Migration 0003 (`migrations/0003_profile_password_social.sql`)

Profile fields, card passwords, the social-handle filter and "Maybe for you". Like the others it is mirrored in `worker/schema.ts`.
You don't have to run it: on its first request the Worker creates the new tables and adds the missing columns itself
(`COLUMNS` in `worker/schema.ts`, checked with `pragma_table_info`, because SQLite has no `ADD COLUMN IF NOT EXISTS`).
Running the `ALTER TABLE` lines by hand after the Worker has already done it fails with "duplicate column name", which is harmless.

New columns:
- `users.profile_enc`: AES-GCM JSON `{"gender","hobbies"}`.
- `gifts.pw_type_enc`, `gifts.pw_hint_enc`: AES-GCM card-password type and hint. Empty string = no password.
- `gifts.pw_hash`, `gifts.pw_salt`: PBKDF2-SHA256 hash and salt of the keyed, normalized answer. The answer is never stored.

New tables:
- `gift_socials(gift_id, platform, h)`: `h` = HMAC (key: SEARCH_HMAC_KEY) of `social:<platform>:<normalized handle>`. Only for searchable gifts. No handle or URL is stored here.
- `gift_attempts(gift_id, who, fails, locked, unlocked, updated_at)`, primary key `(gift_id, who)`: wrong-password counting. `who` is `u:<user id>`
  for accounts or `d:<first 32 hex of SHA-256 of the device cookie>` for guests. `locked=1` after 5 wrong answers; `unlocked=1` after a correct one.
- `maybe_dismissed(user_id, k, created_at)`: cards dismissed in "Maybe for you". `k` is a per-user keyed hash of the gift id, not the id (max 200 per user).

Deleting an account also deletes its `gift_attempts` and `maybe_dismissed` rows. The `rate` table is reused for the display-name limit (`name:<user id>`),
password tries (`pw:<ip>`, `pwg:<gift>:<ip>`) and "Maybe for you" (`maybe:<ip>`).
