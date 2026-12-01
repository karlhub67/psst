# Security notes

Status: Phase 0. No security features are implemented yet.

Planned (later phases): AES-256-GCM field encryption, HMAC search indexes, hashed access tokens,
password hashing, HttpOnly sessions, Turnstile, rate limits.

Secrets live only in Cloudflare Worker Secrets (production) or `.dev.vars` (local, git-ignored):
APP_ENCRYPTION_KEY, SEARCH_HMAC_KEY, SESSION_SECRET, TURNSTILE_SECRET_KEY, ADMIN_ACCESS_SECRET.

This will be server-side application encryption, not end-to-end encryption.
