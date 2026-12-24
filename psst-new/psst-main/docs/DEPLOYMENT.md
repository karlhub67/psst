# Deployment (Cloudflare, free, no card)

Psst! runs on Cloudflare Workers + D1. The Workers free plan and D1 free tier do not need a card.
Everything (website, API, database) is one Worker. Tables are created automatically on the first request.

## Easiest: "Deploy to Cloudflare" button (works from a phone)
1. Make sure the repo (`karlhub67/psst`) is **public** and has this code pushed.
2. Open: https://deploy.workers.cloudflare.com/?url=https://github.com/karlhub67/psst
3. Log in to Cloudflare (free account). It copies the repo into your GitHub, creates the D1 database
   `psst-db`, and asks for the secrets from `.dev.vars.example`. Enter a long random value (32+ characters)
   for `APP_ENCRYPTION_KEY`, `SEARCH_HMAC_KEY`, `SESSION_SECRET`. Leave `ADMIN_ACCESS_SECRET` as it is, or set a random one to read reports.
   Keep a copy of these three secrets somewhere safe. If you lose `APP_ENCRYPTION_KEY`, existing messages can't be decrypted.
4. Deploy. Open the `https://psst.<your-name>.workers.dev` address it gives you.

## Alternative: import your repo by hand
Cloudflare dashboard -> Workers & Pages -> Create application -> Import a repository -> pick `psst`.
- Build command: `npm run build`   Deploy command: `npx wrangler deploy`
- The Worker name in the dashboard must be `psst` (same as `wrangler.jsonc`).
- After the first deploy: Worker -> Settings -> Variables and Secrets -> add the three secrets above (type: Secret), then redeploy.
- If the D1 database wasn't created automatically: Storage & databases -> D1 -> Create `psst-db`, then add
  `"database_id": "<its id>"` to the `d1_databases` entry in `wrangler.jsonc` and push.

## Owner account (optional)
The owner logs in on the normal Log In page, then types a 6-digit code that is emailed to them. After that, Settings shows an
**Owner** section with every gift ever sent, and any of them can be edited (title, message, hint, category, design, the words of each
Ultimate Gift page). Photos, videos, voice notes and the song can't be changed. Nothing about the owner is stored in the repo: it all
comes from four Worker secrets (Worker -> Settings -> Variables and Secrets, type: Secret, then redeploy):

| Secret | What it is |
| --- | --- |
| `OWNER_USERNAME` | The owner's username. Nobody else can register it. |
| `OWNER_PASSWORD` | The owner's password, 10+ characters. Use something that is not the username. |
| `OWNER_EMAIL` | Where the code is sent. It is never sent to the browser. |
| `RESEND_API_KEY` | A free key from resend.com, used to send the code. |

With a fresh Resend account and no domain, Resend only delivers to the email you signed up to Resend with, from `onboarding@resend.dev`.
So sign up to Resend with the same address as `OWNER_EMAIL`. To send from your own domain, verify it in Resend and add the secret
`MAIL_FROM` (for example `Psst! <no-reply@yourdomain.com>`).
If any of the four is missing, the owner login simply doesn't exist (it never skips the email step). Owner logins last 12 hours,
a code works once for 10 minutes with 5 tries, and the owner account can't be deleted or recovered with a recovery code.
The owner can read the text of every gift, so keep the password and the email account private.

## Test it
1. Open the site, Register (save the recovery code), Send a Secret to yourself using "A registered Psst! user", then open Inbox.
2. Send a gift with a private link, open that link in a private tab, open the gift and reply. Your "private page" link shows the reply.

## Reading reports (optional)
If you set `ADMIN_ACCESS_SECRET` (16+ characters), `GET /api/admin/reports` with header `Authorization: Bearer <secret>` returns recent reports with the reported conversation.

## Not built yet
Turnstile bot check, 180-day auto-delete, the Archive page, "Reveal me", and a proper admin screen.
The built-in rate limits (per IP) are the only anti-abuse measure for now, so don't share the site widely before adding Turnstile.
