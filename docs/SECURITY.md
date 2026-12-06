# Security notes

Status: backend built (accounts, gifts, replies, search, reports). Not independently audited.

Implemented: AES-256-GCM encryption of message content, HMAC search index, hashed access tokens and codes,
PBKDF2 password hashing, HttpOnly + Secure + SameSite=Lax session cookie, JSON-only API with Origin check (CSRF),
per-IP rate limits on login, register, search, claim codes, messages and reports, no stack traces to clients.

Not yet: Turnstile, automatic message deletion, account lockout alerts, an admin UI.

Secrets live only in Cloudflare Worker Secrets (production) or `.dev.vars` (local, git-ignored):
APP_ENCRYPTION_KEY, SEARCH_HMAC_KEY, SESSION_SECRET, optional ADMIN_ACCESS_SECRET.
The server refuses to run if a required secret is missing or shorter than 16 characters.

This is server-side application encryption, not end-to-end encryption: the operator's Worker can decrypt messages
(needed so reports can be reviewed). Anyone with a gift's private link can open it, so links must be shared privately.
