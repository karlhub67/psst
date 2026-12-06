// Psst! API. Plain Request -> Response so it can be tested outside Cloudflare.
import { SCHEMA } from "../schema";
import { decrypt, encrypt, hashPassword, hmacHex, randomCode, randomToken, safeEqual, sha256Hex, verifyPassword } from "./crypto";

export type Env = {
  DB: D1Database;
  APP_ENCRYPTION_KEY: string;
  SEARCH_HMAC_KEY: string;
  SESSION_SECRET: string;
  ADMIN_ACCESS_SECRET?: string;
};

type Role = "recipient" | "sender";
type UserRow = { id: string; username: string; display_name: string; bio: string; socials_enc: string; show_links: number };
type GiftRow = {
  id: string; sender_id: string | null; recipient_user_id: string | null; design: string; category: string; delivery: string;
  searchable: number; meta_enc: string; title_enc: string; message_enc: string; hint_enc: string; status: string;
  closed: number; blocked: number; r_seen: number; s_seen: number; created_at: number; opened_at: number | null;
};

const DESIGNS = ["pink-box", "purple-box", "white-envelope", "heart-envelope", "rose-letter", "mystery-package"];
const CATEGORIES = ["Secret Crush", "Unspoken Words", "Birthday Surprise", "Just Because", "Friendship", "Appreciation", "Mystery Message"];
const REACTIONS = ["❤️", "😊", "🥹", "😳", "🎉"];
const REPORT_REASONS = ["Harassment or threats", "Doxxing or blackmail", "Impersonation", "Sexual content or minors", "Spam or malicious links", "Other"];
const HOSTS = { facebook: ["facebook.com", "fb.com"], instagram: ["instagram.com"], tiktok: ["tiktok.com"] } as const;
type Site = keyof typeof HOSTS;
const SESSION_MS = 30 * 24 * 3600 * 1000;
const COOKIE = "psst_session";

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
const bad = (m: string) => new HttpError(400, m);

export function validSocialUrl(value: string, site: Site): boolean {
  const v = value.trim();
  if (!v) return true;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    return HOSTS[site].some((d) => host === d || host.endsWith("." + d));
  } catch { return false; }
}
const FOLD: Record<string, string> = { "ß": "ss", "æ": "ae", "œ": "oe", "ø": "o", "đ": "d", "ł": "l", "ð": "d", "þ": "th", "ı": "i" };
/** Lower-case, strip accents (José -> jose), ignore punctuation and extra spaces, drop duplicates. */
export function tokenize(input: string): string[] {
  const folded = input.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[ßæœøđłðþı]/g, (c) => FOLD[c]);
  return Array.from(new Set(folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean)));
}

// ---------- search index ----------
const MIN_PREFIX = 3;
const MAX_WORD = 30;
type Term = { h: string; kind: "w" | "p"; src: "n" | "k" };

/** Whole-word hash keeps the v1 format so gifts indexed before the migration still match. */
const wordHash = (env: Env, w: string) => hmacHex(env.SEARCH_HMAC_KEY, w);
const prefixHash = (env: Env, p: string) => hmacHex(env.SEARCH_HMAC_KEY, "p:" + p);

async function buildTerms(env: Env, groups: { words: string[]; src: "n" | "k" }[]): Promise<Term[]> {
  const cache = new Map<string, string>();
  const hash = async (key: string, fn: (e: Env, v: string) => Promise<string>, v: string) => {
    let h = cache.get(key);
    if (!h) { h = await fn(env, v); cache.set(key, h); }
    return h;
  };
  const out: Term[] = [];
  const seen = new Set<string>();
  for (const { words, src } of groups) {
    for (const w of words) {
      const chars = Array.from(w);
      if (chars.length < MIN_PREFIX || chars.length > MAX_WORD) continue;
      const add = async (kind: "w" | "p", value: string) => {
        const id = `${src}:${kind}:${value}`;
        if (seen.has(id)) return;
        seen.add(id);
        out.push({ h: await hash(`${kind}:${value}`, kind === "w" ? wordHash : prefixHash, value), kind, src });
      };
      await add("w", w);
      for (let n = MIN_PREFIX; n < chars.length; n++) await add("p", chars.slice(0, n).join(""));
    }
  }
  return out;
}

type SearchInput = { tokens: string[]; topic: string[]; category: string; design: string };
type Hit = { id: string; design: string };
const SEARCH_MAX_RESULTS = 10;

/** Every token must match (AND). prefix=false only accepts whole words. Hidden gifts are excluded in SQL. */
async function findGifts(env: Env, q: SearchInput, prefix: boolean): Promise<Hit[]> {
  const where = ["g.searchable = 1", "g.closed = 0", "g.blocked = 0"];
  const args: unknown[] = [];
  const need = async (t: string, src: "n" | "k" | null) => {
    const srcSql = src ? " AND x.src = 'k'" : "";
    if (prefix) {
      where.push(`EXISTS (SELECT 1 FROM gift_terms x WHERE x.gift_id = g.id AND ((x.kind = 'w' AND x.h = ?) OR (x.kind = 'p' AND x.h = ?))${srcSql})`);
      args.push(await wordHash(env, t), await prefixHash(env, t));
    } else {
      where.push(`EXISTS (SELECT 1 FROM gift_terms x WHERE x.gift_id = g.id AND x.kind = 'w' AND x.h = ?${srcSql})`);
      args.push(await wordHash(env, t));
    }
  };
  for (const t of q.tokens) await need(t, null);
  for (const t of q.topic) await need(t, "k");
  if (q.category) { where.push("g.category = ?"); args.push(q.category); }
  if (q.design) { where.push("g.design = ?"); args.push(q.design); }
  const sql = `SELECT g.id AS id, g.design AS design FROM gifts g WHERE ${where.join(" AND ")} ORDER BY g.created_at DESC LIMIT ${SEARCH_MAX_RESULTS}`;
  return (await env.DB.prepare(sql).bind(...args).all<Hit>()).results;
}

/** Search words: ignore words shorter than 3 letters ("de", "j"), but at least one real word is required. */
function searchWords(raw: string, label: string, required: boolean): string[] {
  if (raw.length > 100) throw bad(`${label} is too long.`);
  const words = tokenize(raw).filter((t) => Array.from(t).length >= MIN_PREFIX);
  if (words.length === 0) { if (required) throw bad("Type at least 3 letters of a name or keyword."); return []; }
  if (words.length > 5) throw bad("Use up to 5 words.");
  if (words.some((t) => Array.from(t).length > MAX_WORD)) throw bad("One of those words is too long.");
  return words;
}

const str = (v: unknown, max: number, name: string, required = false): string => {
  const s = typeof v === "string" ? v.trim() : "";
  if (required && !s) throw bad(`${name} is required.`);
  if (s.length > max) throw bad(`${name} is too long.`);
  return s;
};

let ready: Promise<void> | null = null;
const ensureSchema = (env: Env) => (ready ??= env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s))).then(() => undefined).catch((e) => { ready = null; throw e; }));

function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra },
  });
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  if (!(req.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) throw new HttpError(415, "Send JSON.");
  const text = await req.text();
  if (text.length > 32_768) throw new HttpError(413, "That request is too big.");
  try {
    const v = JSON.parse(text || "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) throw 0;
    return v as Record<string, unknown>;
  } catch { throw bad("Invalid request."); }
}

const ipOf = (req: Request) => req.headers.get("cf-connecting-ip") || "local";

async function rateLimit(env: Env, req: Request, name: string, max: number, windowSec: number): Promise<void> {
  const k = `${name}:${(await hmacHex(env.SESSION_SECRET, "ip:" + ipOf(req))).slice(0, 24)}`;
  const win = Math.floor(Date.now() / (windowSec * 1000));
  const row = await env.DB.prepare(
    "INSERT INTO rate(k,win,n) VALUES(?,?,1) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN win = excluded.win THEN n + 1 ELSE 1 END, win = excluded.win RETURNING n",
  ).bind(k, win).first<{ n: number }>();
  if ((row?.n ?? 0) > max) throw new HttpError(429, "Too many tries. Please wait a few minutes.");
}

function cookieOf(req: Request, name: string): string {
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}
const sessionCookie = (token: string, maxAge: number) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

async function currentUser(env: Env, req: Request): Promise<UserRow | null> {
  const tok = cookieOf(req, COOKIE);
  if (!tok) return null;
  return env.DB.prepare(
    "SELECT u.id,u.username,u.display_name,u.bio,u.socials_enc,u.show_links FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
  ).bind(await sha256Hex(tok), Date.now()).first<UserRow>();
}

async function newSession(env: Env, userId: string): Promise<string> {
  const token = randomToken("sess", 32);
  const now = Date.now();
  await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)").bind(await sha256Hex(token), userId, now, now + SESSION_MS).run();
  return token;
}

async function publicUser(env: Env, u: UserRow) {
  let s: Record<string, string> = {};
  try { s = JSON.parse(await decrypt(env.APP_ENCRYPTION_KEY, u.socials_enc) || "{}"); } catch { /* ignore */ }
  return { id: u.id, username: u.username, displayName: u.display_name, bio: u.bio, facebook: s.facebook ?? "", instagram: s.instagram ?? "", tiktok: s.tiktok ?? "", showLinks: !!u.show_links };
}

async function socials(body: Record<string, unknown>) {
  const out: Record<string, string> = {};
  for (const site of Object.keys(HOSTS) as Site[]) {
    const v = str(body[site], 200, site);
    if (!validSocialUrl(v, site)) throw bad(`Use an https:// link on ${HOSTS[site][0]}.`);
    out[site] = v;
  }
  return out;
}

async function recoveryHash(env: Env, code: string) { return hmacHex(env.SESSION_SECRET, "recovery:" + code.trim().toUpperCase()); }

// ---------- gifts ----------
const giftById = (env: Env, id: string) => env.DB.prepare("SELECT * FROM gifts WHERE id = ?").bind(id).first<GiftRow>();

async function resolveRef(env: Env, user: UserRow | null, rawRef: string): Promise<{ gift: GiftRow; role: Role } | null> {
  let ref: string;
  try { ref = decodeURIComponent(rawRef); } catch { return null; }
  if (ref.startsWith("r_")) {
    const g = await env.DB.prepare("SELECT * FROM gifts WHERE access_hash = ?").bind(await hmacHex(env.SESSION_SECRET, "access:" + ref)).first<GiftRow>();
    return g ? { gift: g, role: "recipient" } : null;
  }
  if (ref.startsWith("s_")) {
    const g = await env.DB.prepare("SELECT * FROM gifts WHERE sender_hash = ?").bind(await hmacHex(env.SESSION_SECRET, "sender:" + ref)).first<GiftRow>();
    return g ? { gift: g, role: "sender" } : null;
  }
  if (ref.startsWith("c.")) {
    const [, id, exp, sig] = ref.split(".");
    if (!id || !exp || !sig || Number(exp) < Date.now()) return null;
    const want = (await hmacHex(env.SESSION_SECRET, `claim:${id}:${exp}`)).slice(0, 32);
    if (!safeEqual(want, sig)) return null;
    const g = await giftById(env, id);
    return g ? { gift: g, role: "recipient" } : null;
  }
  if (ref.startsWith("g_") && user) {
    const g = await giftById(env, ref);
    if (!g) return null;
    if (g.recipient_user_id === user.id) return { gift: g, role: "recipient" };
    if (g.sender_id === user.id) return { gift: g, role: "sender" };
  }
  return null;
}

const giftName = async (env: Env, g: GiftRow): Promise<string> => {
  try { return (JSON.parse(await decrypt(env.APP_ENCRYPTION_KEY, g.meta_enc)) as { name?: string }).name || "Someone"; } catch { return "Someone"; }
};

// ---------- router ----------
export async function handleApi(req: Request, env: Env): Promise<Response> {
  try {
    for (const k of ["APP_ENCRYPTION_KEY", "SEARCH_HMAC_KEY", "SESSION_SECRET"] as const) {
      if (!env[k] || env[k].length < 16) throw new HttpError(500, "The server isn't set up yet (missing secrets).");
    }
    if (!env.DB) throw new HttpError(500, "The server isn't set up yet (missing database).");
    await ensureSchema(env);

    const url = new URL(req.url);
    const p = url.pathname.replace(/(.)\/+$/, "$1");
    const method = req.method;
    if (method !== "GET" && method !== "HEAD") {
      const origin = req.headers.get("origin");
      if (origin && origin !== url.origin) throw new HttpError(403, "Not allowed.");
    }
    const user = await currentUser(env, req);
    const need = (): UserRow => { if (!user) throw new HttpError(401, "Please log in."); return user; };
    let m: RegExpMatchArray | null;

    if (p === "/api/health") return json({ ok: true, service: "psst" });

    // ----- auth -----
    if (p === "/api/auth/register" && method === "POST") {
      await rateLimit(env, req, "register", 10, 3600);
      const b = await readJson(req);
      const username = str(b.username, 20, "Username", true);
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) throw bad("Username: 3-20 letters, numbers, or underscores.");
      const displayName = str(b.displayName, 40, "Display name", true);
      const password = typeof b.password === "string" ? b.password : "";
      if (password.length < 10 || password.length > 200) throw bad("Use a password of at least 10 characters.");
      if (b.age !== true) throw bad("You must confirm you are 18 or older.");
      const soc = await socials(b);
      if (await env.DB.prepare("SELECT 1 FROM users WHERE username_lc = ?").bind(username.toLowerCase()).first()) throw new HttpError(409, "That username is taken.");
      const { hash, salt } = await hashPassword(password);
      const code = randomCode(4);
      const id = randomToken("u", 16);
      try {
        await env.DB.prepare("INSERT INTO users(id,username,username_lc,display_name,pw_hash,pw_salt,recovery_hash,socials_enc,show_links,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
          .bind(id, username, username.toLowerCase(), displayName, hash, salt, await recoveryHash(env, code), await encrypt(env.APP_ENCRYPTION_KEY, JSON.stringify(soc)), b.showLinks === false ? 0 : 1, Date.now()).run();
      } catch { throw new HttpError(409, "That username is taken."); }
      const token = await newSession(env, id);
      return json({ recoveryCode: code }, 201, { "set-cookie": sessionCookie(token, SESSION_MS / 1000) });
    }
    if (p === "/api/auth/login" && method === "POST") {
      await rateLimit(env, req, "login", 15, 900);
      const b = await readJson(req);
      const row = await env.DB.prepare("SELECT id,pw_hash,pw_salt FROM users WHERE username_lc = ?").bind(str(b.username, 20, "Username").toLowerCase()).first<{ id: string; pw_hash: string; pw_salt: string }>();
      const password = typeof b.password === "string" ? b.password.slice(0, 200) : "";
      // Always do the same work so timing doesn't reveal whether the username exists.
      const ok = row ? await verifyPassword(password, row.pw_hash, row.pw_salt) : (await hashPassword(password), false);
      if (!row || !ok) throw new HttpError(401, "That username and password don't match.");
      const token = await newSession(env, row.id);
      return json({ ok: true }, 200, { "set-cookie": sessionCookie(token, SESSION_MS / 1000) });
    }
    if (p === "/api/auth/recover" && method === "POST") {
      await rateLimit(env, req, "recover", 8, 3600);
      const b = await readJson(req);
      const password = typeof b.password === "string" ? b.password : "";
      if (password.length < 10 || password.length > 200) throw bad("Use a new password of at least 10 characters.");
      const row = await env.DB.prepare("SELECT id,recovery_hash FROM users WHERE username_lc = ?").bind(str(b.username, 20, "Username").toLowerCase()).first<{ id: string; recovery_hash: string }>();
      const given = await recoveryHash(env, typeof b.code === "string" ? b.code : "");
      if (!row || !safeEqual(row.recovery_hash, given)) throw new HttpError(401, "That username and recovery code don't match.");
      const { hash, salt } = await hashPassword(password);
      const code = randomCode(4);
      await env.DB.batch([
        env.DB.prepare("UPDATE users SET pw_hash=?, pw_salt=?, recovery_hash=? WHERE id=?").bind(hash, salt, await recoveryHash(env, code), row.id),
        env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(row.id),
      ]);
      const token = await newSession(env, row.id);
      return json({ recoveryCode: code }, 200, { "set-cookie": sessionCookie(token, SESSION_MS / 1000) });
    }
    if (p === "/api/auth/logout" && method === "POST") {
      const tok = cookieOf(req, COOKIE);
      if (tok) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await sha256Hex(tok)).run();
      return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
    }

    // ----- me -----
    if (p === "/api/me" && method === "GET") return json({ user: user ? await publicUser(env, user) : null });
    if (p === "/api/me" && method === "PATCH") {
      const u = need();
      const b = await readJson(req);
      const soc = await socials(b);
      await env.DB.prepare("UPDATE users SET display_name=?, bio=?, socials_enc=?, show_links=? WHERE id=?")
        .bind(str(b.displayName, 40, "Display name", true), str(b.bio, 160, "Bio"), await encrypt(env.APP_ENCRYPTION_KEY, JSON.stringify(soc)), b.showLinks === false ? 0 : 1, u.id).run();
      const fresh = await currentUser(env, req);
      return json({ user: fresh ? await publicUser(env, fresh) : null });
    }
    if (p === "/api/me" && method === "DELETE") {
      const u = need();
      const b = await readJson(req);
      if (b.confirm !== "DELETE") throw bad("Type DELETE to confirm.");
      await env.DB.batch([
        env.DB.prepare("UPDATE gifts SET sender_id=NULL WHERE sender_id=?").bind(u.id),
        env.DB.prepare("UPDATE gifts SET recipient_user_id=NULL WHERE recipient_user_id=?").bind(u.id),
        env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(u.id),
        env.DB.prepare("DELETE FROM users WHERE id=?").bind(u.id),
      ]);
      return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
    }
    if (p === "/api/me/recovery" && method === "POST") {
      const u = need();
      await rateLimit(env, req, "recovery-new", 8, 3600);
      const b = await readJson(req);
      const row = await env.DB.prepare("SELECT pw_hash,pw_salt FROM users WHERE id=?").bind(u.id).first<{ pw_hash: string; pw_salt: string }>();
      if (!row || !(await verifyPassword(typeof b.password === "string" ? b.password.slice(0, 200) : "", row.pw_hash, row.pw_salt))) throw new HttpError(401, "That password isn't right.");
      const code = randomCode(4);
      await env.DB.prepare("UPDATE users SET recovery_hash=? WHERE id=?").bind(await recoveryHash(env, code), u.id).run();
      return json({ recoveryCode: code });
    }

    // ----- create a gift -----
    if (p === "/api/gifts" && method === "POST") {
      await rateLimit(env, req, "gift", user ? 20 : 10, 3600);
      const b = await readJson(req);
      const name = str(b.name, 80, "Recipient's name", true);
      const message = str(b.message, 1500, "Message", true);
      const title = str(b.title, 60, "Title");
      const hint = str(b.hint, 120, "Hint");
      const hobbies = str(b.hobbies, 120, "Hobbies");
      const description = str(b.description, 120, "Description");
      const design = str(b.design, 40, "Design", true);
      const category = str(b.category, 40, "Category", true);
      if (!DESIGNS.includes(design)) throw bad("Pick a gift design.");
      if (!CATEGORIES.includes(category)) throw bad("Pick a category.");
      const delivery = str(b.delivery, 10, "Delivery", true);
      if (!["link", "user", "search"].includes(delivery)) throw bad("Pick how to deliver it.");
      if (b.agree !== true) throw bad("Please confirm your message follows the guidelines.");
      const soc = await socials(b);
      const birthday = str(b.birthday, 10, "Birthday");

      let recipientId: string | null = null;
      if (delivery === "user") {
        const uname = str(b.username, 20, "Username", true).toLowerCase();
        const r = await env.DB.prepare("SELECT id FROM users WHERE username_lc = ?").bind(uname).first<{ id: string }>();
        if (!r) throw bad("There's no Psst! user with that username.");
        recipientId = r.id;
      }
      const nameWords = delivery === "search" ? tokenize(name).slice(0, 8) : [];
      const topicWords = delivery === "search" ? tokenize(`${description} ${hobbies}`).slice(0, 20) : [];
      const terms = delivery === "search" ? await buildTerms(env, [{ words: nameWords, src: "n" }, { words: topicWords, src: "k" }]) : [];
      if (delivery === "search" && terms.length === 0) throw bad("Searchable gifts need at least one keyword of 3+ letters.");

      const id = randomToken("g", 24);
      const rToken = randomToken("r", 24);
      const sToken = randomToken("s", 24);
      const claimCode = delivery === "search" ? `PSST-${randomCode(2)}` : null;
      const K = env.APP_ENCRYPTION_KEY;
      const stmts = [
        env.DB.prepare("INSERT INTO gifts(id,sender_id,recipient_user_id,access_hash,sender_hash,claim_hash,design,category,delivery,searchable,meta_enc,title_enc,message_enc,hint_enc,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(id, user?.id ?? null, recipientId, await hmacHex(env.SESSION_SECRET, "access:" + rToken), await hmacHex(env.SESSION_SECRET, "sender:" + sToken),
            claimCode ? await hmacHex(env.SESSION_SECRET, "claim-code:" + claimCode) : null, design, category, delivery, delivery === "search" ? 1 : 0,
            await encrypt(K, JSON.stringify({ name, birthday, ...soc })), await encrypt(K, title), await encrypt(K, message), await encrypt(K, hint), Date.now()),
      ];
      // D1 allows 100 bound values per statement, so insert 40 rows (2 values each) at a time.
      for (let i = 0; i < terms.length; i += 40) {
        const chunk = terms.slice(i, i + 40);
        stmts.push(env.DB.prepare(`INSERT INTO gift_terms(gift_id,h,kind,src) VALUES ${chunk.map((t) => `(?,?,'${t.kind}','${t.src}')`).join(",")}`)
          .bind(...chunk.flatMap((t) => [id, t.h])));
      }
      await env.DB.batch(stmts);
      return json({
        id,
        recipientPath: delivery === "user" ? null : `/gift/${rToken}`,
        senderPath: `/chat/${sToken}`,
        claimCode,
      }, 201);
    }

    // ----- one gift / thread, by ref -----
    if ((m = p.match(/^\/api\/ref\/([^/]+)\/([a-z]+)(?:\/(\d+))?(?:\/([a-z]+))?$/))) {
      const [, rawRef, action, midRaw, sub] = m;
      const hit = await resolveRef(env, user, rawRef);
      if (!hit) throw new HttpError(404, "That gift isn't available. Check the link.");
      const { gift, role } = hit;
      await rateLimit(env, req, "ref", 240, 60);

      if (action === "meta" && method === "GET") return json({ role, design: gift.design, category: gift.category, status: gift.status, closed: !!gift.closed });

      if (action === "open" && method === "POST") {
        if (role !== "recipient") throw new HttpError(403, "Only the person it's for can open it.");
        const K = env.APP_ENCRYPTION_KEY;
        if (gift.status === "sealed") await env.DB.prepare("UPDATE gifts SET status='opened', opened_at=? WHERE id=?").bind(Date.now(), gift.id).run();
        return json({ title: await decrypt(K, gift.title_enc), message: await decrypt(K, gift.message_enc), hint: await decrypt(K, gift.hint_enc), category: gift.category, design: gift.design });
      }

      if (action === "thread" && method === "GET") {
        const rows = (await env.DB.prepare("SELECT id,from_role,kind,body_enc,reaction,deleted,created_at FROM messages WHERE gift_id=? ORDER BY id LIMIT 500").bind(gift.id).all<{ id: number; from_role: string; kind: string; body_enc: string; reaction: string | null; deleted: number; created_at: number }>()).results;
        const msgs = await Promise.all(rows.map(async (r) => ({ id: r.id, from: r.from_role === role ? "me" : "them", kind: r.kind, text: r.deleted ? "" : await decrypt(env.APP_ENCRYPTION_KEY, r.body_enc), reaction: r.reaction, deleted: !!r.deleted, time: r.created_at })));
        const last = rows.length ? rows[rows.length - 1].id : 0;
        await env.DB.prepare(`UPDATE gifts SET ${role === "recipient" ? "r_seen" : "s_seen"}=? WHERE id=?`).bind(last, gift.id).run();
        return json({ role, closed: !!gift.closed, opened: gift.status === "opened", partner: role === "recipient" ? "Anonymous Sender" : `To ${await giftName(env, gift)}`, messages: msgs });
      }

      if (action === "messages" && method === "POST" && !midRaw) {
        await rateLimit(env, req, "msg", 40, 60);
        if (gift.closed) throw new HttpError(409, "This conversation is closed.");
        if (role === "recipient" && gift.status !== "opened") throw new HttpError(409, "Open the gift first.");
        const b = await readJson(req);
        const kind = b.kind === "guess" || b.kind === "reaction" ? b.kind : "text";
        if (kind !== "text" && role !== "recipient") throw bad("Not allowed.");
        let text: string;
        if (kind === "reaction") { text = str(b.text, 8, "Reaction", true); if (!REACTIONS.includes(text)) throw bad("Pick one of the reactions."); }
        else if (kind === "guess") text = str(b.text, 60, "Guess", true);
        else text = str(b.text, 1000, "Message", true);
        const r = await env.DB.prepare("INSERT INTO messages(gift_id,from_role,kind,body_enc,created_at) VALUES(?,?,?,?,?) RETURNING id").bind(gift.id, role, kind, await encrypt(env.APP_ENCRYPTION_KEY, text), Date.now()).first<{ id: number }>();
        return json({ id: r?.id }, 201);
      }

      if (action === "messages" && midRaw && method === "POST") {
        const mid = Number(midRaw);
        if (sub === "delete") {
          await env.DB.prepare("UPDATE messages SET deleted=1, body_enc='', reaction=NULL WHERE id=? AND gift_id=? AND from_role=?").bind(mid, gift.id, role).run();
          return json({ ok: true });
        }
        if (sub === "react") {
          if (gift.closed) throw new HttpError(409, "This conversation is closed.");
          await env.DB.prepare("UPDATE messages SET reaction = CASE WHEN reaction IS NULL THEN '❤️' ELSE NULL END WHERE id=? AND gift_id=? AND deleted=0").bind(mid, gift.id).run();
          return json({ ok: true });
        }
      }

      if (action === "end" && method === "POST") { await env.DB.prepare("UPDATE gifts SET closed=1 WHERE id=?").bind(gift.id).run(); return json({ ok: true }); }
      if (action === "block" && method === "POST") {
        await env.DB.prepare(`UPDATE gifts SET closed=1${role === "recipient" ? ", blocked=1, searchable=0" : ""} WHERE id=?`).bind(gift.id).run();
        return json({ ok: true });
      }
      if (action === "report" && method === "POST") {
        await rateLimit(env, req, "report", 10, 3600);
        const b = await readJson(req);
        const reason = str(b.reason, 60, "Reason", true);
        if (!REPORT_REASONS.includes(reason)) throw bad("Pick a reason.");
        await env.DB.prepare("INSERT INTO reports(gift_id,from_role,reason,created_at) VALUES(?,?,?,?)").bind(gift.id, role, reason, Date.now()).run();
        return json({ ok: true }, 201);
      }
    }

    // ----- search & claim -----
    if (p === "/api/search" && method === "GET") {
      await rateLimit(env, req, "search", 20, 60);
      const sp = url.searchParams;
      const category = sp.get("category") || "";
      const design = sp.get("design") || "";
      if (category && !CATEGORIES.includes(category)) throw bad("Pick a category from the list.");
      if (design && !DESIGNS.includes(design)) throw bad("Pick a design from the list.");
      const input: SearchInput = { tokens: searchWords(sp.get("q") || "", "Search", true), topic: searchWords(sp.get("topic") || "", "Topic", false), category, design };
      // A "partial-match" query is one where prefix matching found something whole-word matching did not.
      // Those are what make guessing name prefixes possible, so they get a stricter per-IP limit.
      const whole = new Set((await findGifts(env, input, false)).map((r) => r.id));
      const wide = await findGifts(env, input, true);
      if (wide.some((r) => !whole.has(r.id))) await rateLimit(env, req, "search-partial", 10, 60);
      // Only the design. No total, no offset/cursor, no names, links, messages or ids.
      return json({ results: wide.map((r) => ({ design: r.design })), count: wide.length });
    }
    if (p === "/api/claim" && method === "POST") {
      await rateLimit(env, req, "claim", 10, 600);
      const b = await readJson(req);
      const code = str(b.code, 40, "Claim code", true).toUpperCase().replace(/\s+/g, "");
      const g = await env.DB.prepare("SELECT id FROM gifts WHERE claim_hash = ? AND closed = 0").bind(await hmacHex(env.SESSION_SECRET, "claim-code:" + code)).first<{ id: string }>();
      if (!g) throw new HttpError(404, "That code doesn't match. Check it with the sender.");
      const exp = Date.now() + 24 * 3600 * 1000;
      const sig = (await hmacHex(env.SESSION_SECRET, `claim:${g.id}:${exp}`)).slice(0, 32);
      return json({ ref: `c.${g.id}.${exp}.${sig}` });
    }

    // ----- dashboard lists -----
    if (p === "/api/inbox" && method === "GET") {
      const u = need();
      const rows = (await env.DB.prepare("SELECT * FROM gifts WHERE recipient_user_id = ? ORDER BY created_at DESC LIMIT 100").bind(u.id).all<GiftRow>()).results;
      const items = await Promise.all(rows.map(async (g) => {
        const sealed = g.status === "sealed";
        const msg = sealed ? "" : await decrypt(env.APP_ENCRYPTION_KEY, g.message_enc);
        return { id: g.id, design: g.design, unread: sealed, title: sealed ? "A Mystery Gift" : (await decrypt(env.APP_ENCRYPTION_KEY, g.title_enc)) || g.category, preview: sealed ? "Someone has a message for you…" : msg.slice(0, 80), time: g.created_at };
      }));
      return json({ items });
    }
    if (p === "/api/sent" && method === "GET") {
      const u = need();
      const rows = (await env.DB.prepare("SELECT g.*, (SELECT COUNT(*) FROM messages m WHERE m.gift_id = g.id AND m.from_role = 'recipient' AND m.deleted = 0) AS replies FROM gifts g WHERE g.sender_id = ? ORDER BY g.created_at DESC LIMIT 100").bind(u.id).all<GiftRow & { replies: number }>()).results;
      const items = await Promise.all(rows.map(async (g) => ({ id: g.id, to: await giftName(env, g), status: g.status === "opened" ? "Opened" : "Not opened yet", replies: g.replies, time: g.created_at, design: g.design, via: g.delivery === "link" ? "Private link" : g.delivery === "search" ? "Searchable gift" : "Psst! user" })));
      return json({ items });
    }
    if (p === "/api/chats" && method === "GET") {
      const u = need();
      const rows = (await env.DB.prepare("SELECT * FROM gifts g WHERE (g.sender_id = ? OR g.recipient_user_id = ?) AND EXISTS (SELECT 1 FROM messages m WHERE m.gift_id = g.id) ORDER BY g.created_at DESC LIMIT 100").bind(u.id, u.id).all<GiftRow>()).results;
      const items = await Promise.all(rows.map(async (g) => {
        const role: Role = g.recipient_user_id === u.id ? "recipient" : "sender";
        const last = await env.DB.prepare("SELECT body_enc,deleted,created_at FROM messages WHERE gift_id=? ORDER BY id DESC LIMIT 1").bind(g.id).first<{ body_enc: string; deleted: number; created_at: number }>();
        const seen = role === "recipient" ? g.r_seen : g.s_seen;
        const other = role === "recipient" ? "sender" : "recipient";
        const unread = (await env.DB.prepare("SELECT COUNT(*) AS n FROM messages WHERE gift_id=? AND from_role=? AND id>? AND deleted=0").bind(g.id, other, seen).first<{ n: number }>())?.n ?? 0;
        return { id: g.id, name: role === "recipient" ? "Anonymous Sender" : await giftName(env, g), last: last && !last.deleted ? (await decrypt(env.APP_ENCRYPTION_KEY, last.body_enc)).slice(0, 80) : "Message deleted", time: last?.created_at ?? g.created_at, unread };
      }));
      return json({ items });
    }

    // ----- moderation (optional): set ADMIN_ACCESS_SECRET to enable -----
    if (p === "/api/admin/reports" && method === "GET") {
      const given = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
      if (!env.ADMIN_ACCESS_SECRET || env.ADMIN_ACCESS_SECRET.length < 16 || !safeEqual(await sha256Hex(given), await sha256Hex(env.ADMIN_ACCESS_SECRET))) throw new HttpError(404, "Not found.");
      const reports = (await env.DB.prepare("SELECT * FROM reports ORDER BY id DESC LIMIT 50").all<{ id: number; gift_id: string; from_role: string; reason: string; created_at: number }>()).results;
      const out = await Promise.all(reports.map(async (r) => {
        const g = await giftById(env, r.gift_id);
        const msgs = (await env.DB.prepare("SELECT from_role,body_enc,deleted FROM messages WHERE gift_id=? ORDER BY id LIMIT 100").bind(r.gift_id).all<{ from_role: string; body_enc: string; deleted: number }>()).results;
        return { ...r, message: g ? await decrypt(env.APP_ENCRYPTION_KEY, g.message_enc) : null, thread: await Promise.all(msgs.map(async (x) => ({ from: x.from_role, text: x.deleted ? "" : await decrypt(env.APP_ENCRYPTION_KEY, x.body_enc) }))) };
      }));
      return json({ reports: out });
    }

    throw new HttpError(404, "Not found.");
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error("api error:", e instanceof Error ? e.message : "unknown");
    return json({ error: "Something went wrong. Try again." }, 500);
  }
}
