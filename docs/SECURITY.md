# Security notes

Status: backend built (accounts, gifts, replies, search, reports). Not independently audited.

Implemented: AES-256-GCM encryption of message content, HMAC search index (whole-word and prefix hashes), hashed access tokens and codes,
PBKDF2 password hashing, HttpOnly + Secure + SameSite=Lax session cookie, JSON-only API with Origin check (CSRF),
per-IP rate limits on login, register, search, claim codes, messages and reports, no stack traces to clients.

Not yet: Turnstile, automatic message deletion, account lockout alerts, an admin UI.

Secrets live only in Cloudflare Worker Secrets (production) or `.dev.vars` (local, git-ignored):
APP_ENCRYPTION_KEY, SEARCH_HMAC_KEY, SESSION_SECRET, optional ADMIN_ACCESS_SECRET.
The server refuses to run if a required secret is missing or shorter than 16 characters.

This is server-side application encryption, not end-to-end encryption: the operator's Worker can decrypt messages
(needed so reports can be reviewed). Anyone with a gift's private link can open it, so links must be shared privately.

## What search reveals, and what it doesn't

Search is the main way to find a gift. It only covers gifts the sender chose to send as "searchable", and never ones
that are blocked or closed.

**A search result shows:**
- the gift's design (the picture), and how many results there are (at most 10).

**A search result never shows:**
- the sender, the recipient's name, the message, title or hint, the category, or the sender's keywords;
- Facebook, Instagram, TikTok or any other social link (these stay AES-encrypted and are never indexed, searched or filtered on);
- gift ids, links, claim codes, or a total number of matches (there is no pagination, offset or cursor).

**What a searcher can still learn.** Someone who types a name and sees a result learns that *a searchable gift exists
whose name or keywords contain those letters*. That is the point of the feature, but it means a name can be probed.
It does not tell them who sent it or what it says, and they can't open it without the claim code, the private link,
or the account it was sent to. Senders opt in per gift, and the recipient can block a gift, which removes it from search.

**How matching works.**
- Words are lower-cased, accents are removed (José = jose), punctuation and extra spaces are ignored. Every word must match (AND).
- Words under 3 letters are ignored. A search with no word of 3+ letters is rejected with a 400.
- Partial words match from the start of a word ("car" finds "carl", but "arl" does not). Max 5 words per search.
- The index (`gift_terms`) holds only HMAC hashes (key: `SEARCH_HMAC_KEY`) of each word and of each prefix of 3+ letters. The words themselves are not stored.
  Prefix hashes mean more rows per gift and make a leaked index easier to attack with a dictionary, so keep `SEARCH_HMAC_KEY` secret and never log it.
- Gifts indexed before this change have whole-word hashes only, so they're found by whole word but not by partial word (the original words can't be recovered from hashes).

**Filters** (category, design, and a hobby/topic word the sender added) only narrow a name or keyword search.
They can't be used on their own to list gifts, and there is no filter for social links.

**Rate limits (per IP).** All searches: 20 per minute. Searches where partial matching found something a whole-word
match didn't: 10 per minute. Claim codes: 10 per 10 minutes. A search returns at most 10 results.
These limits are per IP, so they slow down guessing but won't stop a determined attacker with many IPs. Turnstile (listed above as "Not yet") would help.
