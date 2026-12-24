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

## Migration 0004 (`migrations/0004_feed.sql`)

The public Home feed. All tables are created by `ensureSchema` on the first request, like the others.

| Table | Columns | Notes |
|---|---|---|
| `posts` | `id` (`p_…`), `user_id`, `kind` (`text` or `note`), `caption`, `body`, `hidden`, `created_at` | Public by design, stored as plain text (not encrypted). |
| `post_hearts` | `post_id`, `user_id` (primary key together) | One heart per person per post. Counts are computed, not stored. |
| `post_comments` | `id` (`c_…`), `post_id`, `user_id`, `body`, `hidden`, `created_at` | Max 300 per post. |
| `post_reports` | `post_id`, `comment_id`, `who`, `reason`, `created_at` | One report per person per item. 3 different reporters hide it. |

Usernames: unique, 8-20 characters, `a-z` and `0-9` only, starting with a letter, stored lowercase. Nicknames (`users.display_name`): 8-20 characters. Older, shorter names keep working; the new rules apply to new accounts and to nickname changes.

## Migration 0006 (`migrations/0006_social_media.sql`)

Follows, the Ultimate Gift, and post / story edits. Everything only **adds** tables or columns, so nothing existing breaks. The Worker creates
them itself on its first request (`ensureSchema`), you do not have to run the file.

| Table / column | Notes |
|---|---|
| `follows` (`follower_id`, `followee_id`, `created_at`) | One row per follow. The primary key makes a double follow impossible. Deleted with the account. |
| `media` (`id` `m_…`, `owner_id`, `gift_id`, `kind`, `mime`, `size`, `chunks`, `got`, `created_at`) | A photo, video or voice note of an Ultimate Gift. `gift_id` stays `NULL` until the gift is sent; unattached uploads older than a day are deleted on the next upload. |
| `media_chunks` (`media_id`, `n`, `data`) | The file in ~384 KB pieces, stored as base64 text. D1 has no file storage and R2 needs a card, so the pieces live here. The browser rejoins them to play them. |
| `gifts.kind` | `card` (a Confession / Gift) or `ultimate`. |
| `gifts.pages_enc` | AES-GCM encrypted JSON `{ v: 2, pages: [{ t, c, l, m }], cover: { c }, end: { t, x, c } }`: each page's words, color, photo style and file list, the first page's color, and the last page's title, words and color. Older gifts store just the list of pages; both are read. Same key as the rest of the gift. |
| `posts.edited_at`, `stories.edited_at` | `0` = never edited. Drives the "- Edited" mark next to the nickname. |

Limits (all in `worker/lib/api.ts`): 2 to 200 pages, 600 characters per page, 4 files per page, 40 files and 60 MB per gift, 300 MB per account.
One photo up to 1.5 MB (the browser shrinks it first), one voice note up to 3 MB (about 90 s), one video up to 15 MB.
Photos, videos and voice notes are **not** encrypted at rest (only the pages are); they are only handed out through `/api/ref/<ref>/media`,
which runs the same link and password checks as the gift itself.
