# Security notes

Status: backend built (accounts, gifts, replies, search, reports). Not independently audited.

Implemented: AES-256-GCM encryption of message content, HMAC search index (whole-word and prefix hashes), hashed access tokens and codes,
PBKDF2 password hashing, HttpOnly + Secure + SameSite=Lax session cookie, JSON-only API with Origin check (CSRF),
per-IP rate limits on login, register, search, claim codes, messages and reports, no stack traces to clients.
Added in migration 0003: keyed-hash social-handle search filter, optional card passwords (salted PBKDF2, server-side attempt
counting and locking), "Maybe for you" in the inbox, encrypted profile fields, a daily limit on display-name changes.

Owner account (migration 0007, optional): password from a Worker secret, then a 6-digit code emailed to the owner (hashed with a server key,
10 minutes, 5 tries, one use, rate-limited per IP and overall). The owner's email is a secret and is never sent to the browser. The session
lasts 12 hours. The owner API answers 404 to everyone else. The owner can read and edit the text of every gift.

Not yet: Turnstile, automatic message deletion, account lockout alerts, an admin UI.

Secrets live only in Cloudflare Worker Secrets (production) or `.dev.vars` (local, git-ignored):
APP_ENCRYPTION_KEY, SEARCH_HMAC_KEY, SESSION_SECRET, optional ADMIN_ACCESS_SECRET, optional OWNER_USERNAME / OWNER_PASSWORD / OWNER_EMAIL / RESEND_API_KEY.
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
- Facebook, Instagram, TikTok or any other social link or handle (the links stay AES-encrypted; the handle filter only compares keyed hashes and never returns them);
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

**Filters** (category, design, a hobby/topic word the sender added, and a social handle) only narrow a name or keyword search.
They can't be used on their own to list gifts: a search always needs at least one name or keyword word of 3+ letters (the API answers 400 otherwise).

### Social handle filter

The search page has an optional "social media handle" filter (Facebook, Instagram or TikTok). It is built so that it can confirm a handle you
already know, and nothing else:

- **Stored as a keyed hash only.** When a sender makes a *searchable* gift and enters the recipient's social links, the Worker normalizes each link
  (URL, `@` and letter case removed: `https://www.facebook.com/Carl.Madrid/?ref=x`, `@Carl.Madrid` and `carl.madrid` all become `carl.madrid`;
  `profile.php?id=123` becomes `id:123`) and stores `HMAC-SHA256(SEARCH_HMAC_KEY, "social:<platform>:<handle>")` in `gift_socials`.
  The handle and the URL are never written to that table. (The links stay AES-encrypted inside the gift's `meta_enc`, as before.)
  Gifts that aren't searchable get no rows at all.
- **Exact match only.** The search hashes what you typed the same way and compares hashes. "zelda" does not match "zelda.handle", and an
  Instagram handle never matches a TikTok one (the platform is part of the hash input).
- **Domain-separated.** The hash input starts with `social:`, which a word hash can never have (words contain no `:`), so a handle hash can't
  be confused with a name or keyword hash.
- **Never alone.** A name or keyword is still required, so a handle can't be used to list or look up gifts by itself.
  Both must match the same gift.
- **Never shown.** Results are still only the design and a count. No handle, link or platform is returned in any response, including errors
  (error messages don't repeat the input).
- **Same limits.** It goes through the same per-IP rate limits as every search (20/min overall, 10/min for partial-word matches).

What it does add: someone who already knows a person's handle *and* part of their name can confirm that a searchable gift for that person exists.
That's the same kind of confirmation a name-only search gives, with one more thing they had to know.
As with the rest of search, keep `SEARCH_HMAC_KEY` secret. A leaked index plus the key would let an attacker test guessed handles offline.

### Card passwords

A sender can protect a card with a password: a *type* ("Your birthday!"), a *hint* and the *answer*. The receiver sees the type and hint on a
password screen before the card opens.

- **Stored.** Type and hint are AES-256-GCM encrypted. The answer is **never stored**. It is normalized (below), keyed with
  `HMAC-SHA256(SESSION_SECRET, "card-pw:<gift id>:<normalized answer>")`, then hashed with the existing salted PBKDF2-SHA256 helper
  (`hashPassword`, random 16-byte salt). Keying first means a stolen database alone can't be used to guess short answers (dates have only
  a few tens of thousands of possibilities); an attacker would need the Worker secret too. The API never returns the answer or its hash.
- **Forgiving checking.** Case, accents, spaces and punctuation are ignored ("Reading, Books!" = "reading books"). Dates compare by value:
  "January 9 2000", "Jan 9, 2000", "9th of January 2000", "01/09/2000", "1-9-2000" and "2000-01-09" are the same date.
  Numeric dates are MM/DD/YYYY; DD/MM is accepted only when the first number is above 12 (so "25/12/2000" works but "09/01/2000" is
  September 1 versus "01/09/2000" January 9). Four-digit years only. Impossible dates (Feb 30) are compared as plain text.
  Word order still matters. The trade-off: a more forgiving check means a slightly smaller space to guess in, which is why attempts are limited.
- **Five wrong tries, counted on the server**, per card and per receiver: per account for logged-in people, per device cookie for guests
  (`psst_device`, HttpOnly, Secure, SameSite=Lax; only a SHA-256 of it is stored). The attempt is reserved with one atomic SQL update *before*
  the answer is checked, so parallel requests can't squeeze in extra tries.
- **On the 5th wrong answer the card is locked** for that account or device: it disappears from their inbox, search results and
  "Maybe for you", the link shows "This card is locked", and even the correct answer no longer works for them.
  The sender sees it (the sent list and chat show "Card locked").
- **The link is not enough.** For a protected card, opening it, reading the thread, replying, reacting, ending or blocking all require this
  receiver to have unlocked it first (reporting stays allowed). Once an account/device unlocks, it stays unlocked.
- **Rate limits.** Password tries: 30 per 10 minutes per IP, and 10 per hour per IP per card.

Known limits: guests are counted per device cookie, so someone who clears cookies gets a fresh 5 tries on a new "device". The per-IP-per-card
limit (10/hour) caps that, but not an attacker with many IPs. Accounts are counted per account, but a determined person could register
several accounts (registration is limited to 10/hour per IP). Pick answers that can't be guessed from public information. Turnstile would help.

### "Maybe for you" (inbox)

Shows a logged-in user searchable gifts that might be meant for them, using the same hashed index (no new plain-text data):

- A gift qualifies only if **every** word of the user's display name (3+ letters) is a **whole word** of the recipient name the sender typed.
  No partial words. Hobbies don't qualify a gift by themselves; they only move matching gifts higher.
- Shows only the design and "A card might be for you". It never shows the sender, name, message, hint, category, keywords or the gift id.
  Each card has an opaque per-user key (a keyed hash that's different for every user) so it can be dismissed. Opening still needs the
  claim code, and then the card password if there is one.
- At most 10, whole-word only, dismissed cards stay dismissed (at most 200 dismissals are kept per user), and a user's own gifts and cards
  they already tried or locked are left out. Rate limit: 30 requests/min per IP.
- **Display-name changes are limited to 3 per day** per account, so nobody can cycle names to see which cards appear. This sits on top of the
  registration limit (10/hour per IP). It doesn't give more than search already does: a name search shows the same "a gift exists" fact, and
  search has its own rate limits.

### Profiles

Gender and hobbies are AES-256-GCM encrypted (`users.profile_enc`); the bio and display name are stored as before and social links stay
encrypted. The profile is visible only to its owner: the only endpoint that returns profile data is `GET/PATCH /api/me`, for the logged-in
account. There is no public profile endpoint. Updates that leave a field out keep its current value.

### Messages

The other person in a conversation is always shown as "User001" (or "User000" if the conversation is blocked), to both sides.

**Rate limits (per IP).** All searches (including handle searches): 20 per minute. Searches where partial matching found something a whole-word
match didn't: 10 per minute. Claim codes: 10 per 10 minutes. Card passwords: 30 per 10 minutes, and 10 per hour per card. "Maybe for you": 30 per
minute. Display-name changes: 3 per day per account. A search returns at most 10 results.
These limits are per IP, so they slow down guessing but won't stop a determined attacker with many IPs. Turnstile (listed above as "Not yet") would help.

### Public feed (Home)

- Posts, captions, comments, usernames and nicknames on the feed are **public on purpose** and are not encrypted. Gifts and chats are unaffected.
- Text only. The server rejects links, domains, file names, markup, `@handles`, phone numbers, threats and disturbing or sexual words (`worker/lib/safety.ts`, accents, leetspeak and spaced-out letters included). The filter is best effort; reports are the backstop.
- Reports: logged-in users only, 20 per hour each. Three different reporters hide a post or comment automatically.
- Limits: 30 post attempts per IP per hour, 10 saved posts and 30 saved comments per user per hour, one identical post per 10 minutes.
- The feed API returns only `username` and `nickname` for authors, never user ids.
- Anyone can read the feed. Posting, hearting, commenting and reporting need an account.
- Link-only gifts: crawlers (WhatsApp, Facebook, Telegram…) get a generic gift preview image with no database lookup, so nothing about the gift leaks.
- The gift draft is kept only in this browser (`localStorage`). The password answer is never saved. It is cleared when the gift is sent and on log out.

### Song on a card

- A card can carry one Spotify song clip: track id, start, end and a title (max 80 characters, no `<` `>`). It is saved inside the encrypted gift details and only returned when the recipient opens the gift.
- The server rejects a clip longer than 45 seconds, a bad track id or a reversed range. The app stores only a link, never audio.
- Playing uses Spotify's own embedded player (loaded from `open.spotify.com` when a gift with a song is opened). Spotify decides what is audible: logged-out listeners may only get previews.
