// Psst! API. Plain Request -> Response so it can be tested outside Cloudflare.
import { COLUMNS, SCHEMA } from "../schema";
import { normalizeAnswer } from "./answer";
import { checkPostText, checkProfileText, validNickname, validUsername } from "./safety";
import { decrypt, encrypt, hashPassword, hmacHex, randomCode, randomToken, safeEqual, sha256Hex, verifyPassword } from "./crypto";

export type Env = {
  DB: D1Database;
  APP_ENCRYPTION_KEY: string;
  SEARCH_HMAC_KEY: string;
  SESSION_SECRET: string;
  ADMIN_ACCESS_SECRET?: string;
  // Owner account. All four are Worker secrets (never in the repo): the owner's username and password, the email that gets the
  // login code, and a Resend API key used to send it. Without all four the owner login does not exist.
  OWNER_USERNAME?: string;
  OWNER_PASSWORD?: string;
  OWNER_EMAIL?: string;
  RESEND_API_KEY?: string;
  MAIL_FROM?: string; // optional, e.g. "Psst! <no-reply@yourdomain.com>"; defaults to Resend's test sender
};

type Role = "recipient" | "sender";
type UserRow = { id: string; username: string; display_name: string; bio: string; socials_enc: string; show_links: number; profile_enc: string };
type GiftRow = {
  id: string; sender_id: string | null; recipient_user_id: string | null; design: string; category: string; delivery: string;
  searchable: number; meta_enc: string; title_enc: string; message_enc: string; hint_enc: string; status: string;
  closed: number; blocked: number; r_seen: number; s_seen: number; created_at: number; opened_at: number | null;
  pw_type_enc: string; pw_hint_enc: string; pw_hash: string; pw_salt: string;
  kind: string; pages_enc: string;
};

const DESIGNS = ["pink-box", "purple-box", "white-envelope", "heart-envelope", "rose-letter", "mystery-package"];
const CATEGORIES = ["Secret Crush", "Unspoken Words", "Birthday Surprise", "Just Because", "Friendship", "Appreciation", "Mystery Message"];
const REACTIONS = ["❤️", "😊", "🥹", "😳", "🎉"];
const REPORT_REASONS = ["Harassment or threats", "Doxxing or blackmail", "Impersonation", "Sexual content or minors", "Spam or malicious links", "Other"];
const HOSTS = { facebook: ["facebook.com", "fb.com"], instagram: ["instagram.com"], tiktok: ["tiktok.com"] } as const;
type Site = keyof typeof HOSTS;
const GENDERS = ["Prefer not to say", "Female", "Male", "Non-binary", "Other"];
const SESSION_MS = 30 * 24 * 3600 * 1000;
const COOKIE = "psst_session";
const OWNER_ID = "u_owner";
const OWNER_SESSION_MS = 12 * 3600 * 1000; // the owner can read and edit every gift, so this login is short
const OWNER_CODE_MS = 10 * 60 * 1000;
const OWNER_CODE_TRIES = 5;
const DEVICE_COOKIE = "psst_device"; // random id so a guest's wrong card-password tries are counted per device
const MAX_PW_FAILS = 5;
const NAME_CHANGES_PER_DAY = 3;
const MAYBE_MAX = 10;
const MAX_SONG_SECONDS = 45;
const FEED_PAGE = 15;
const MAX_POST = 500;
const MAX_CAPTION = 100;
const MAX_COMMENT = 200;
const MAX_COMMENTS_PER_POST = 300;
const REPORTS_TO_HIDE = 3; // different people who must report a post or comment before it is hidden
const POST_KINDS = ["text", "note"];
const MAX_STORY_TITLE = 80;
const MAX_STORY_PAGE = 800;
const MAX_STORY_PAGES = 30;
const STORY_PAGE_SIZE = 6;
// Ultimate Gift (pages with photos, video and voice). "Unlimited" pages in practice means up to MAX_BIG_PAGES, because every page
// is kept in the database. Media lives in D1 as base64 chunks (there is no card-free file storage on Cloudflare's free plan).
const MIN_BIG_PAGES = 2;
const MAX_BIG_PAGES = 200;
const MAX_BIG_TEXT = 600;
const MAX_PAGE_MEDIA = 4;
const MAX_THEME = 11; // 12 page colors
const PAGE_LAYOUTS = ["classic", "polaroid", "booth", "romantic", "scrapbook"]; // how a page arranges its photos
const MAX_GIFT_MEDIA = 40;
const MAX_GIFT_MEDIA_BYTES = 60_000_000;
const MAX_USER_MEDIA_BYTES = 300_000_000;
const MEDIA_CHUNK = 384 * 1024; // raw bytes per chunk (about 512 KB as base64, well under D1's 2 MB row limit)
const MEDIA_LIMITS: Record<string, { max: number; mimes: string[] }> = {
  image: { max: 1_500_000, mimes: ["image/jpeg"] },
  audio: { max: 3_000_000, mimes: ["audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav", "audio/x-m4a", "audio/aac"] },
  video: { max: 15_000_000, mimes: ["video/mp4", "video/webm", "video/quicktime"] },
};
const USER_PAGE = 10;
const USER_MAX_PAGES = 5;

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
/**
 * Social handle -> canonical form used for the keyed hash. Accepts a profile URL, "@name" or "name".
 *   https://www.facebook.com/Carl.Madrid/?ref=x -> carl.madrid      https://tiktok.com/@Mad.Tok -> mad.tok
 *   https://facebook.com/profile.php?id=123     -> id:123           @carl_j                      -> carl_j
 * Returns "" when it isn't a plausible handle (or is a URL on some other site).
 */
export function normalizeHandle(site: Site, raw: string): string {
  let v = raw.trim().toLowerCase();
  if (!v || v.length > 300) return "";
  const hadProtocol = /^[a-z][a-z0-9+.-]*:\/\//.test(v);
  v = v.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  const hostEnd = v.search(/[/?#]/);
  const host = hostEnd === -1 ? v : v.slice(0, hostEnd);
  const onSite = HOSTS[site].some((d) => host === d || host.endsWith("." + d));
  let path = "";
  let query = "";
  if (onSite) {
    const rest = hostEnd === -1 ? "" : v.slice(hostEnd);
    [path, query = ""] = rest.replace(/#.*$/, "").split("?", 2) as [string, string?];
  } else if (hadProtocol || (hostEnd !== -1 && v[hostEnd] === "/")) {
    return ""; // a URL on another site (or a path that isn't a profile URL)
  } else {
    [path, query = ""] = v.replace(/#.*$/, "").split("?", 2) as [string, string?];
  }
  const seg = path.split("/").filter(Boolean);
  let h = seg[0] ?? "";
  if (onSite && h === "profile.php") {
    const id = new URLSearchParams(query).get("id") ?? "";
    return /^\d{5,30}$/.test(id) ? `id:${id}` : "";
  }
  if (onSite && site === "facebook" && h === "people") {
    const id = [...seg].reverse().find((x) => /^\d{5,30}$/.test(x));
    return id ? `id:${id}` : "";
  }
  h = h.replace(/^@+/, "").replace(/\.+$/, "");
  return /^[a-z0-9._-]{1,100}$/.test(h) ? h : "";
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

type SearchInput = { tokens: string[]; topic: string[]; category: string; design: string; handle: { platform: string; h: string } | null; who: string | null; connected: { nameWords: string[]; handles: { platform: string; h: string }[] } | null };
type Hit = { id: string; design: string; meta_enc: string; pw_hash: string; kind?: string };
const SEARCH_PAGE = 10;
const SEARCH_MAX_PAGES = 5; // 50 results at most per search, so the list can't be used to walk through every public gift

/**
 * A gift matches when ANY searched word matches a word of the recipient's name (or the sender's keywords), so "Aubrey" finds
 * "Aubrey Shane Mabait" and "Aubrey Mabait" still finds plain "Aubrey". Gifts matching more of the words come first, then newest.
 * prefix=false only accepts whole words. Hidden gifts are excluded in SQL. Returns one extra row so the caller knows if there is more.
 */
async function findGifts(env: Env, q: SearchInput, prefix: boolean, offset: number): Promise<Hit[]> {
  const where = ["g.searchable = 1", "g.closed = 0", "g.blocked = 0"];
  const args: unknown[] = [];
  const scoreParts: string[] = [];
  const scoreArgs: unknown[] = [];
  const hit = async (t: string, src: "n" | "k" | null) => {
    const srcSql = src ? " AND x.src = 'k'" : "";
    if (prefix) return { sql: `EXISTS (SELECT 1 FROM gift_terms x WHERE x.gift_id = g.id AND ((x.kind = 'w' AND x.h = ?) OR (x.kind = 'p' AND x.h = ?))${srcSql})`, args: [await wordHash(env, t), await prefixHash(env, t)] };
    return { sql: `EXISTS (SELECT 1 FROM gift_terms x WHERE x.gift_id = g.id AND x.kind = 'w' AND x.h = ?${srcSql})`, args: [await wordHash(env, t)] };
  };
  for (const t of q.tokens) { const h = await hit(t, null); scoreParts.push(`(CASE WHEN ${h.sql} THEN 1 ELSE 0 END)`); scoreArgs.push(...h.args); }
  for (const t of q.topic) { const h = await hit(t, "k"); where.push(h.sql); args.push(...h.args); }
  if (q.category) { where.push("g.category = ?"); args.push(q.category); }
  if (q.design) { where.push("g.design = ?"); args.push(q.design); }
  // Exact match on a keyed hash of the normalized handle. Never combined with "no name": q.tokens is always required.
  if (q.handle) { where.push("EXISTS (SELECT 1 FROM gift_socials s WHERE s.gift_id = g.id AND s.platform = ? AND s.h = ?)"); args.push(q.handle.platform, q.handle.h); }
  // A card this receiver locked with wrong passwords disappears for them.
  if (q.who) { where.push("NOT EXISTS (SELECT 1 FROM gift_attempts a WHERE a.gift_id = g.id AND a.who = ? AND a.locked = 1)"); args.push(q.who); }
  // "Connected" filter: only gifts whose recipient is this account: every word of its nickname is a whole word of the recipient's name
  // (same rule as "Maybe for you"), or one of the social handles on its profile equals a handle the sender entered.
  if (q.connected) {
    const ors: string[] = [];
    if (q.connected.nameWords.length) {
      const ands: string[] = [];
      for (const w of q.connected.nameWords) { ands.push("EXISTS (SELECT 1 FROM gift_terms c WHERE c.gift_id = g.id AND c.kind = 'w' AND c.src = 'n' AND c.h = ?)"); args.push(await wordHash(env, w)); }
      ors.push(`(${ands.join(" AND ")})`);
    }
    for (const hd of q.connected.handles) { ors.push("EXISTS (SELECT 1 FROM gift_socials cs WHERE cs.gift_id = g.id AND cs.platform = ? AND cs.h = ?)"); args.push(hd.platform, hd.h); }
    where.push(ors.length ? `(${ors.join(" OR ")})` : "0 = 1");
  }
  const sql = `SELECT * FROM (SELECT g.id AS id, g.design AS design, g.meta_enc AS meta_enc, g.pw_hash AS pw_hash, g.kind AS kind, g.created_at AS created_at, (${scoreParts.join(" + ")}) AS score FROM gifts g WHERE ${where.join(" AND ")}) WHERE score > 0 ORDER BY score DESC, created_at DESC LIMIT ${SEARCH_PAGE + 1} OFFSET ${offset}`;
  return (await env.DB.prepare(sql).bind(...scoreArgs, ...args).all<Hit>()).results;
}

/** A signed, 24-hour reference to one gift, handed out only for gifts the sender made searchable. Password gifts still need the password. */
async function publicRef(env: Env, giftId: string): Promise<string> {
  const exp = Date.now() + 24 * 3600 * 1000;
  const sig = (await hmacHex(env.SESSION_SECRET, `claim:${giftId}:${exp}`)).slice(0, 32);
  return `c.${giftId}.${exp}.${sig}`;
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
/** Adds columns introduced after release (SQLite can't ADD COLUMN IF NOT EXISTS). Safe to run on every cold start. */
async function addColumns(env: Env): Promise<void> {
  for (const c of COLUMNS) {
    const have = (await env.DB.prepare(`SELECT name FROM pragma_table_info('${c.table}')`).all<{ name: string }>()).results;
    if (have.some((r) => r.name === c.column)) continue;
    try { await env.DB.prepare(c.ddl).run(); }
    catch (e) { if (!/duplicate column/i.test(e instanceof Error ? e.message : String(e))) throw e; } // another isolate got there first
  }
}
const ensureSchema = (env: Env) => (ready ??= env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s))).then(() => addColumns(env)).catch((e) => { ready = null; throw e; }));

function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...extra },
  });
}

async function readJson(req: Request, max = 32_768): Promise<Record<string, unknown>> {
  if (!(req.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) throw new HttpError(415, "Send JSON.");
  const text = await req.text();
  if (text.length > max) throw new HttpError(413, "That request is too big.");
  try {
    const v = JSON.parse(text || "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) throw 0;
    return v as Record<string, unknown>;
  } catch { throw bad("Invalid request."); }
}

const ipOf = (req: Request) => req.headers.get("cf-connecting-ip") || "local";

const ipHash = async (env: Env, req: Request) => (await hmacHex(env.SESSION_SECRET, "ip:" + ipOf(req))).slice(0, 24);

async function rateLimit(env: Env, req: Request, name: string, max: number, windowSec: number): Promise<void> {
  return rateKey(env, `${name}:${await ipHash(env, req)}`, max, windowSec);
}

/** Fixed-window counter on any key (an IP, a user, a gift + IP...). */
async function rateKey(env: Env, k: string, max: number, windowSec: number, message = "Too many tries. Please wait a few minutes."): Promise<void> {
  const win = Math.floor(Date.now() / (windowSec * 1000));
  const row = await env.DB.prepare(
    "INSERT INTO rate(k,win,n) VALUES(?,?,1) ON CONFLICT(k) DO UPDATE SET n = CASE WHEN win = excluded.win THEN n + 1 ELSE 1 END, win = excluded.win RETURNING n",
  ).bind(k, win).first<{ n: number }>();
  if ((row?.n ?? 0) > max) throw new HttpError(429, message);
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
    "SELECT u.id,u.username,u.display_name,u.bio,u.socials_enc,u.show_links,u.profile_enc FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
  ).bind(await sha256Hex(tok), Date.now()).first<UserRow>();
}

async function newSession(env: Env, userId: string, ms = SESSION_MS): Promise<string> {
  const token = randomToken("sess", 32);
  const now = Date.now();
  await env.DB.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)").bind(await sha256Hex(token), userId, now, now + ms).run();
  return token;
}

// ---------- owner account ----------
/** The owner login exists only when every owner secret is set. */
const ownerReady = (env: Env) =>
  !!env.OWNER_USERNAME?.trim() && (env.OWNER_PASSWORD?.trim().length ?? 0) >= 10 && !!env.OWNER_EMAIL?.trim() && !!env.RESEND_API_KEY?.trim();
const isOwner = (env: Env, u: { id: string } | null) => !!u && u.id === OWNER_ID && ownerReady(env);
const isOwnerName = (env: Env, username: string) => ownerReady(env) && username.trim().toLowerCase() === (env.OWNER_USERNAME as string).trim().toLowerCase();

/** The owner is a normal account row (so sessions, the profile and sending gifts just work), created the first time the owner gets in.
 *  Its password and recovery code are random and unknown: the only way in is the owner login below. */
async function ensureOwnerUser(env: Env): Promise<void> {
  const name = (env.OWNER_USERNAME as string).trim().toLowerCase();
  const row = await env.DB.prepare("SELECT id FROM users WHERE username_lc = ?").bind(name).first<{ id: string }>();
  if (row) {
    if (row.id !== OWNER_ID) throw new HttpError(500, "The owner username is already used by another account.");
    return;
  }
  const { hash, salt } = await hashPassword(randomToken("x", 32));
  await env.DB.prepare("INSERT INTO users(id,username,username_lc,display_name,pw_hash,pw_salt,recovery_hash,socials_enc,show_links,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .bind(OWNER_ID, (env.OWNER_USERNAME as string).trim(), name, "Owner", hash, salt, randomToken("x", 32), await encrypt(env.APP_ENCRYPTION_KEY, "{}"), 0, Date.now()).run();
}

async function sendOwnerCode(env: Env, code: string): Promise<void> {
  let ok = false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { authorization: `Bearer ${env.RESEND_API_KEY?.trim()}`, "content-type": "application/json" },
      body: JSON.stringify({
        from: env.MAIL_FROM || "Psst! <onboarding@resend.dev>", to: [env.OWNER_EMAIL?.trim()], subject: "Your Psst! owner login code",
        text: `Your Psst! owner login code is ${code}\n\nIt works for 10 minutes. If you didn't try to log in, ignore this email.`,
      }),
    });
    ok = r.ok;
  } catch { /* handled below */ }
  if (!ok) throw new HttpError(502, "Couldn't send the verification email. Try again in a moment.");
}

/** Step 1 of the owner login: the password is right, so a 6-digit code goes to the owner's email. The address is never sent to the browser. */
async function ownerLogin(env: Env, req: Request, password: string): Promise<Response> {
  await rateLimit(env, req, "owner-login", 5, 900);
  await rateKey(env, "owner-login-all", 20, 3600); // whoever is guessing, they can't make many emails or many tries
  const same = safeEqual(await sha256Hex(password.trim()), await sha256Hex((env.OWNER_PASSWORD as string).trim()));
  if (!same) throw new HttpError(401, "That username and password don't match.");
  const ticket = randomToken("ot", 18);
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  const code = String(n).padStart(6, "0");
  const now = Date.now();
  await env.DB.prepare("DELETE FROM owner_otp WHERE expires_at < ?").bind(now).run();
  await env.DB.prepare("INSERT INTO owner_otp(ticket_hash,code_hash,attempts,expires_at) VALUES(?,?,0,?)")
    .bind(await sha256Hex(ticket), await hmacHex(env.SESSION_SECRET, `owner-otp:${ticket}:${code}`), now + OWNER_CODE_MS).run();
  try { await sendOwnerCode(env, code); }
  catch (e) { await env.DB.prepare("DELETE FROM owner_otp WHERE ticket_hash = ?").bind(await sha256Hex(ticket)).run(); throw e; }
  return json({ needCode: true, ticket });
}

async function socialsOf(env: Env, u: UserRow): Promise<Record<string, string>> {
  try { return JSON.parse(await decrypt(env.APP_ENCRYPTION_KEY, u.socials_enc) || "{}"); } catch { return {}; }
}
async function profileOf(env: Env, u: UserRow): Promise<{ gender: string; hobbies: string }> {
  try {
    const p = JSON.parse(await decrypt(env.APP_ENCRYPTION_KEY, u.profile_enc) || "{}") as { gender?: string; hobbies?: string };
    return { gender: typeof p.gender === "string" ? p.gender : "", hobbies: typeof p.hobbies === "string" ? p.hobbies : "" };
  } catch { return { gender: "", hobbies: "" }; }
}
async function publicUser(env: Env, u: UserRow) {
  const s = await socialsOf(env, u);
  const prof = await profileOf(env, u);
  const ph = await env.DB.prepare("SELECT (avatar_b64 != '') AS a, (cover_b64 != '') AS c, photo_v AS v FROM users WHERE id = ?").bind(u.id).first<{ a: number; c: number; v: number }>();
  // A bio or hobbies saved before the word filter existed is hidden (not deleted) if it breaks today's rules.
  const clean = (t: string) => (t && checkProfileText(t) ? "" : t);
  return {
    id: u.id, username: u.username, displayName: u.display_name, bio: clean(u.bio), gender: prof.gender, hobbies: clean(prof.hobbies),
    facebook: s.facebook ?? "", instagram: s.instagram ?? "", tiktok: s.tiktok ?? "", showLinks: !!u.show_links,
    avatar: ph?.a ? `/api/me/photo/avatar?v=${ph.v}` : "", cover: ph?.c ? `/api/me/photo/cover?v=${ph.v}` : "",
    isOwner: isOwner(env, u),
  };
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
    if (g) return { gift: g, role: "recipient" };
    // Extra links made when the owner saves a gift.
    const x = await env.DB.prepare("SELECT g.* FROM gift_links l JOIN gifts g ON g.id = l.gift_id WHERE l.h = ?").bind(await hmacHex(env.SESSION_SECRET, "access:" + ref)).first<GiftRow>();
    return x ? { gift: x, role: "recipient" } : null;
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

/** The other person in a chat is never named. Blocked chats show User000. */
const partnerName = (g: GiftRow) => (g.blocked ? "User000" : "User001");
const giftName = async (env: Env, g: GiftRow): Promise<string> => {
  try { return (JSON.parse(await decrypt(env.APP_ENCRYPTION_KEY, g.meta_enc)) as { name?: string }).name || "Someone"; } catch { return "Someone"; }
};

// ---------- card password ----------
type Attempt = { fails: number; locked: number; unlocked: number };

/** Who is trying a card password: the logged-in account, or (guests) a device cookie. Only hashes are stored. */
async function identOf(_env: Env, req: Request, user: UserRow | null, create: boolean): Promise<{ who: string | null; setCookie?: string }> {
  if (user) return { who: `u:${user.id}` };
  const dev = cookieOf(req, DEVICE_COOKIE);
  if (dev.length >= 20 && dev.length <= 80) return { who: "d:" + (await sha256Hex("device:" + dev)).slice(0, 32) };
  if (!create) return { who: null };
  const tok = randomToken("dev", 24);
  return { who: "d:" + (await sha256Hex("device:" + tok)).slice(0, 32), setCookie: `${DEVICE_COOKIE}=${tok}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000` };
}
const getAttempt = (env: Env, giftId: string, who: string) =>
  env.DB.prepare("SELECT fails,locked,unlocked FROM gift_attempts WHERE gift_id=? AND who=?").bind(giftId, who).first<Attempt>();
/** A guest who unlocked a card and then logs in (for example to send a message) keeps it unlocked: no second password prompt. */
async function adoptDeviceUnlock(env: Env, req: Request, user: UserRow, giftId: string): Promise<void> {
  const mine = await getAttempt(env, giftId, `u:${user.id}`);
  if (mine?.unlocked || mine?.locked) return;
  const dev = cookieOf(req, DEVICE_COOKIE);
  if (dev.length < 20 || dev.length > 80) return;
  const d = await getAttempt(env, giftId, "d:" + (await sha256Hex("device:" + dev)).slice(0, 32));
  if (!d?.unlocked) return;
  await env.DB.prepare("INSERT INTO gift_attempts(gift_id,who,fails,locked,unlocked,updated_at) VALUES(?,?,0,0,1,?) ON CONFLICT(gift_id,who) DO UPDATE SET unlocked = 1, updated_at = excluded.updated_at")
    .bind(giftId, `u:${user.id}`, Date.now()).run();
}
/** The answer is first keyed with a server secret, so a leaked database alone can't be used to guess short answers offline. */
const pwKey = (env: Env, giftId: string, normalized: string) => hmacHex(env.SESSION_SECRET, `card-pw:${giftId}:${normalized}`);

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
      // One person per username (UNIQUE in the database): 8-20 lowercase letters/numbers. Nickname: 8-20 characters, nothing disturbing.
      const un = validUsername(typeof b.username === "string" ? b.username : "");
      if (!un.ok) throw bad(un.error);
      const username = un.value;
      if (isOwnerName(env, username)) throw new HttpError(409, "That username is taken.");
      const nn = validNickname(typeof b.displayName === "string" ? b.displayName : "");
      if (!nn.ok) throw bad(nn.error);
      const displayName = nn.value;
      const password = typeof b.password === "string" ? b.password : "";
      if (password.length < 10 || password.length > 200) throw bad("Use a password of at least 10 characters.");
      if (b.age !== true) throw bad("You must confirm you are 18 or older.");
      const soc = await socials(b);
      if (await env.DB.prepare("SELECT 1 FROM users WHERE username_lc = ?").bind(username).first()) throw new HttpError(409, "That username is taken.");
      const { hash, salt } = await hashPassword(password);
      const code = randomCode(4);
      const id = randomToken("u", 16);
      try {
        await env.DB.prepare("INSERT INTO users(id,username,username_lc,display_name,pw_hash,pw_salt,recovery_hash,socials_enc,show_links,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
          .bind(id, username, username, displayName, hash, salt, await recoveryHash(env, code), await encrypt(env.APP_ENCRYPTION_KEY, JSON.stringify(soc)), b.showLinks === false ? 0 : 1, Date.now()).run();
      } catch { throw new HttpError(409, "That username is taken."); }
      const token = await newSession(env, id);
      return json({ recoveryCode: code }, 201, { "set-cookie": sessionCookie(token, SESSION_MS / 1000) });
    }
    if (p === "/api/auth/login" && method === "POST") {
      await rateLimit(env, req, "login", 15, 900);
      const b = await readJson(req);
      // The owner's username with a half-finished setup: say which secret is missing instead of a puzzling "don't match".
      if (!ownerReady(env) && env.OWNER_USERNAME && typeof b.username === "string" && b.username.trim().toLowerCase() === env.OWNER_USERNAME.trim().toLowerCase()) {
        const missing = [!env.OWNER_PASSWORD || env.OWNER_PASSWORD.length < 10 ? "OWNER_PASSWORD (missing or under 10 characters)" : "", !env.OWNER_EMAIL ? "OWNER_EMAIL" : "", !env.RESEND_API_KEY ? "RESEND_API_KEY" : ""].filter(Boolean);
        throw new HttpError(503, `Owner login isn't set up on the server yet. Missing: ${missing.join(", ")}.`);
      }
      if (isOwnerName(env, typeof b.username === "string" ? b.username : "")) return await ownerLogin(env, req, typeof b.password === "string" ? b.password.slice(0, 200) : "");
      const row = await env.DB.prepare("SELECT id,pw_hash,pw_salt FROM users WHERE username_lc = ?").bind(str(b.username, 20, "Username").toLowerCase()).first<{ id: string; pw_hash: string; pw_salt: string }>();
      const password = typeof b.password === "string" ? b.password.slice(0, 200) : "";
      // Always do the same work so timing doesn't reveal whether the username exists.
      const ok = row ? await verifyPassword(password, row.pw_hash, row.pw_salt) : (await hashPassword(password), false);
      if (!row || !ok) throw new HttpError(401, "That username and password don't match.");
      const token = await newSession(env, row.id);
      return json({ ok: true }, 200, { "set-cookie": sessionCookie(token, SESSION_MS / 1000) });
    }
    // Step 2 of the owner login: the emailed code. Five tries, ten minutes, one use.
    if (p === "/api/auth/owner/verify" && method === "POST") {
      if (!ownerReady(env)) throw new HttpError(404, "Not found.");
      await rateLimit(env, req, "owner-verify", 10, 900);
      const b = await readJson(req);
      const ticket = typeof b.ticket === "string" ? b.ticket.slice(0, 80) : "";
      const code = typeof b.code === "string" ? b.code.replace(/\s+/g, "") : "";
      const th = await sha256Hex(ticket);
      const row = await env.DB.prepare("SELECT code_hash,expires_at FROM owner_otp WHERE ticket_hash = ?").bind(th).first<{ code_hash: string; expires_at: number }>();
      if (!row || row.expires_at < Date.now()) throw new HttpError(401, "That code has expired. Log in again.");
      const tries = await env.DB.prepare("UPDATE owner_otp SET attempts = attempts + 1 WHERE ticket_hash = ? RETURNING attempts").bind(th).first<{ attempts: number }>();
      if (!tries || tries.attempts > OWNER_CODE_TRIES) {
        await env.DB.prepare("DELETE FROM owner_otp WHERE ticket_hash = ?").bind(th).run();
        throw new HttpError(401, "Too many wrong codes. Log in again.");
      }
      if (!/^\d{6}$/.test(code) || !safeEqual(row.code_hash, await hmacHex(env.SESSION_SECRET, `owner-otp:${ticket}:${code}`))) throw new HttpError(401, "That code isn't right.");
      await env.DB.prepare("DELETE FROM owner_otp WHERE ticket_hash = ?").bind(th).run();
      await ensureOwnerUser(env);
      const token = await newSession(env, OWNER_ID, OWNER_SESSION_MS);
      return json({ ok: true }, 200, { "set-cookie": sessionCookie(token, OWNER_SESSION_MS / 1000) });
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
      // Fields that aren't sent keep their current value, so small updates (like the links toggle) can't wipe the profile.
      const prof = await profileOf(env, u);
      const gender = b.gender === undefined ? prof.gender : str(b.gender, 20, "Gender");
      if (gender && !GENDERS.includes(gender)) throw bad("Pick a gender from the list.");
      const hobbies = b.hobbies === undefined ? prof.hobbies : str(b.hobbies, 120, "Hobbies");
      const bio = b.bio === undefined ? u.bio : str(b.bio, 160, "Bio");
      // Only text that changed is checked, so saving something else never fails because of an older bio.
      if (bio !== u.bio) { const why = checkProfileText(bio); if (why) throw bad(`Bio: ${why}`); }
      if (hobbies !== prof.hobbies) { const why = checkProfileText(hobbies); if (why) throw bad(`Hobbies: ${why}`); }
      const old = await socialsOf(env, u);
      const soc: Record<string, string> = {};
      for (const site of Object.keys(HOSTS) as Site[]) {
        const v = b[site] === undefined ? (old[site] ?? "") : str(b[site], 200, site);
        if (!validSocialUrl(v, site)) throw bad(`Use an https:// link on ${HOSTS[site][0]}.`);
        soc[site] = v;
      }
      const showLinks = b.showLinks === undefined ? u.show_links : b.showLinks === false ? 0 : 1;
      let displayName = u.display_name;
      if (b.displayName !== undefined) {
        const typed = typeof b.displayName === "string" ? b.displayName.normalize("NFKC").trim().replace(/\s+/g, " ") : "";
        if (!typed) throw bad("Nickname is required.");
        // Only a changed nickname is checked, so older, shorter nicknames keep working until their owner edits them.
        if (typed !== u.display_name) {
          const nn = validNickname(typed);
          if (!nn.ok) throw bad(nn.error);
          // Limits how fast someone can cycle names to see which "Maybe for you" cards appear.
          await rateKey(env, `name:${u.id}`, NAME_CHANGES_PER_DAY, 86400, `You can change your nickname ${NAME_CHANGES_PER_DAY} times a day. Try again tomorrow.`);
          displayName = nn.value;
        }
      }
      await env.DB.prepare("UPDATE users SET display_name=?, bio=?, socials_enc=?, show_links=?, profile_enc=? WHERE id=?")
        .bind(displayName, bio, await encrypt(env.APP_ENCRYPTION_KEY, JSON.stringify(soc)), showLinks, await encrypt(env.APP_ENCRYPTION_KEY, JSON.stringify({ gender, hobbies })), u.id).run();
      const fresh = await currentUser(env, req);
      return json({ user: fresh ? await publicUser(env, fresh) : null });
    }
    // ----- profile photo and cover photo (shown only to their owner) -----
    if ((m = p.match(/^\/api\/me\/photo\/(avatar|cover)$/))) {
      const u = need();
      const col = m[1] === "avatar" ? "avatar_b64" : "cover_b64";
      if (method === "GET") {
        const row = await env.DB.prepare(`SELECT ${col} AS d FROM users WHERE id = ?`).bind(u.id).first<{ d: string }>();
        if (!row?.d) throw new HttpError(404, "No photo.");
        return new Response(Uint8Array.from(atob(row.d), (c) => c.charCodeAt(0)), {
          headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
        });
      }
      if (method === "POST") {
        await rateKey(env, `photo:${u.id}`, 20, 3600, "You changed your photo a lot. Try again in a little while.");
        const b = await readJson(req, 700_000);
        const raw = typeof b.data === "string" && b.data.startsWith("data:image/jpeg;base64,") ? b.data.slice(23) : "";
        const max = m[1] === "avatar" ? 160_000 : 420_000;
        if (!raw || raw.length > max || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) throw bad("That photo isn't usable. Pick another one.");
        // Real JPEG files start with FF D8 FF.
        const head = atob(raw.slice(0, 4));
        if (head.charCodeAt(0) !== 0xff || head.charCodeAt(1) !== 0xd8 || head.charCodeAt(2) !== 0xff) throw bad("Only photos (JPEG, PNG, WebP) can be used.");
        await env.DB.prepare(`UPDATE users SET ${col} = ?, photo_v = ? WHERE id = ?`).bind(raw, Date.now(), u.id).run();
        const fresh = await currentUser(env, req);
        return json({ user: fresh ? await publicUser(env, fresh) : null });
      }
      if (method === "DELETE") {
        await env.DB.prepare(`UPDATE users SET ${col} = '', photo_v = ? WHERE id = ?`).bind(Date.now(), u.id).run();
        const fresh = await currentUser(env, req);
        return json({ user: fresh ? await publicUser(env, fresh) : null });
      }
    }
    if (p === "/api/me" && method === "DELETE") {
      const u = need();
      if (isOwner(env, u)) throw new HttpError(403, "The owner account can't be deleted here.");
      const b = await readJson(req);
      if (b.confirm !== "DELETE") throw bad("Type DELETE to confirm.");
      await env.DB.batch([
        env.DB.prepare("UPDATE gifts SET sender_id=NULL WHERE sender_id=?").bind(u.id),
        env.DB.prepare("UPDATE gifts SET recipient_user_id=NULL WHERE recipient_user_id=?").bind(u.id),
        env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(u.id),
        env.DB.prepare("DELETE FROM gift_attempts WHERE who=?").bind(`u:${u.id}`),
        env.DB.prepare("DELETE FROM maybe_dismissed WHERE user_id=?").bind(u.id),
        // Feed: their posts (with everything under them), plus their hearts, comments and reports elsewhere.
        env.DB.prepare("DELETE FROM post_hearts WHERE post_id IN (SELECT id FROM posts WHERE user_id=?)").bind(u.id),
        env.DB.prepare("DELETE FROM post_comments WHERE post_id IN (SELECT id FROM posts WHERE user_id=?)").bind(u.id),
        env.DB.prepare("DELETE FROM post_reports WHERE post_id IN (SELECT id FROM posts WHERE user_id=?)").bind(u.id),
        env.DB.prepare("DELETE FROM posts WHERE user_id=?").bind(u.id),
        env.DB.prepare("DELETE FROM post_hearts WHERE user_id=?").bind(u.id),
        env.DB.prepare("DELETE FROM post_comments WHERE user_id=?").bind(u.id),
        env.DB.prepare("DELETE FROM post_reports WHERE who=?").bind(u.id),
        // Stories: theirs (with pages, hearts, comments, reports), plus their hearts, comments and reports on other stories.
        env.DB.prepare("DELETE FROM story_pages WHERE story_id IN (SELECT id FROM stories WHERE author_id=?)").bind(u.id),
        env.DB.prepare("DELETE FROM story_hearts WHERE story_id IN (SELECT id FROM stories WHERE author_id=?)").bind(u.id),
        env.DB.prepare("DELETE FROM story_comments WHERE story_id IN (SELECT id FROM stories WHERE author_id=?)").bind(u.id),
        env.DB.prepare("DELETE FROM story_reports WHERE story_id IN (SELECT id FROM stories WHERE author_id=?)").bind(u.id),
        env.DB.prepare("DELETE FROM stories WHERE author_id=?").bind(u.id),
        env.DB.prepare("DELETE FROM story_hearts WHERE user_id=?").bind(u.id),
        env.DB.prepare("DELETE FROM story_comments WHERE user_id=?").bind(u.id),
        env.DB.prepare("DELETE FROM story_reports WHERE who=?").bind(u.id),
        env.DB.prepare("DELETE FROM follows WHERE follower_id=? OR followee_id=?").bind(u.id, u.id),
        // Uploads that were never attached to a gift. Files inside gifts that were already sent stay, so the people who got them can still open them.
        env.DB.prepare("DELETE FROM media_chunks WHERE media_id IN (SELECT id FROM media WHERE owner_id=? AND gift_id IS NULL)").bind(u.id),
        env.DB.prepare("DELETE FROM media WHERE owner_id=? AND gift_id IS NULL").bind(u.id),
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

    if (p === "/api/me/stats" && method === "GET") {
      const u = need();
      const n = async (q: string, ...a: string[]) => (await env.DB.prepare(q).bind(...a).first<{ n: number }>())?.n ?? 0;
      return json({
        sent: await n("SELECT COUNT(*) AS n FROM gifts WHERE sender_id = ?", u.id),
        received: await n("SELECT COUNT(*) AS n FROM gifts WHERE recipient_user_id = ?", u.id),
        chats: await n("SELECT COUNT(*) AS n FROM gifts g WHERE (g.sender_id = ? OR g.recipient_user_id = ?) AND EXISTS (SELECT 1 FROM messages m WHERE m.gift_id = g.id)", u.id, u.id),
        following: await n("SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?", u.id),
        followers: await n("SELECT COUNT(*) AS n FROM follows WHERE followee_id = ?", u.id),
        stories: await n("SELECT (SELECT COUNT(*) FROM posts WHERE user_id = ? AND hidden = 0) + (SELECT COUNT(*) FROM stories WHERE author_id = ? AND hidden = 0) AS n", u.id, u.id),
      });
    }

    // ----- Ultimate Gift uploads: photo (JPEG, shrunk in the browser), video, voice note. Cut into chunks, kept in D1. -----
    if (p === "/api/media" && method === "POST") {
      const u = need();
      await rateKey(env, `media:${u.id}`, 80, 3600, "You added a lot of files. Try again in a little while.");
      const b = await readJson(req);
      const kind = typeof b.kind === "string" ? b.kind : "";
      const lim = MEDIA_LIMITS[kind];
      if (!lim) throw bad("Pick a photo, a video or a voice note.");
      const mime = (typeof b.mime === "string" ? b.mime : "").split(";")[0].trim().toLowerCase();
      if (!lim.mimes.includes(mime)) throw bad(kind === "image" ? "Photos must be JPEG." : kind === "video" ? "Use an MP4, WebM or MOV video." : "That voice note format isn't supported.");
      const size = Number(b.size);
      if (!Number.isInteger(size) || size < 1) throw bad("That file looks empty.");
      if (size > lim.max) throw bad(`That ${kind === "audio" ? "voice note" : kind} is too big (up to ${Math.round(lim.max / 1_000_000)} MB).`);
      // Uploads that never became part of a gift are removed after a day.
      const old = Date.now() - 86_400_000;
      await env.DB.batch([
        env.DB.prepare("DELETE FROM media_chunks WHERE media_id IN (SELECT id FROM media WHERE gift_id IS NULL AND created_at < ?)").bind(old),
        env.DB.prepare("DELETE FROM media WHERE gift_id IS NULL AND created_at < ?").bind(old),
      ]);
      const used = (await env.DB.prepare("SELECT COALESCE(SUM(size),0) AS n FROM media WHERE owner_id = ?").bind(u.id).first<{ n: number }>())?.n ?? 0;
      if (used + size > MAX_USER_MEDIA_BYTES) throw new HttpError(409, "You've used up your storage for photos, videos and voice notes.");
      const chunks = Math.ceil(size / MEDIA_CHUNK);
      const id = randomToken("m", 16);
      await env.DB.prepare("INSERT INTO media(id,owner_id,gift_id,kind,mime,size,chunks,got,created_at) VALUES(?,?,NULL,?,?,?,?,0,?)").bind(id, u.id, kind, mime, size, chunks, Date.now()).run();
      return json({ id, chunks, chunkSize: MEDIA_CHUNK }, 201);
    }
    if ((m = p.match(/^\/api\/media\/(m_[A-Za-z0-9_-]{10,40})(?:\/chunk\/(\d{1,3}))?$/))) {
      const u = need();
      const mid = m[1];
      const row = await env.DB.prepare("SELECT kind,size,chunks,got FROM media WHERE id = ? AND owner_id = ? AND gift_id IS NULL").bind(mid, u.id).first<{ kind: string; size: number; chunks: number; got: number }>();
      if (!row) throw new HttpError(404, "That upload isn't available.");
      if (m[2] === undefined && method === "DELETE") {
        await env.DB.batch([env.DB.prepare("DELETE FROM media_chunks WHERE media_id = ?").bind(mid), env.DB.prepare("DELETE FROM media WHERE id = ?").bind(mid)]);
        return json({ ok: true });
      }
      if (m[2] !== undefined && method === "POST") {
        const n = Number(m[2]);
        if (n >= row.chunks) throw bad("Unexpected part of the file.");
        await rateKey(env, `chunk:${u.id}`, 400, 3600, "You uploaded a lot. Try again in a little while.");
        const b = await readJson(req, 600_000);
        const d = typeof b.d === "string" ? b.d : "";
        if (!d || !/^[A-Za-z0-9+/]+={0,2}$/.test(d)) throw bad("That part of the file is damaged. Try again.");
        const bytes = Math.floor((d.length * 3) / 4) - (d.endsWith("==") ? 2 : d.endsWith("=") ? 1 : 0);
        const want = n === row.chunks - 1 ? row.size - MEDIA_CHUNK * (row.chunks - 1) : MEDIA_CHUNK;
        if (bytes !== want) throw bad("That part of the file has the wrong size. Try again.");
        if (n === 0) {
          // Real files start with known bytes. Stops someone storing arbitrary data under a photo's name.
          const head = Uint8Array.from(atob(d.slice(0, 16)), (c) => c.charCodeAt(0));
          const at = (i: number) => head[i] ?? 0;
          const ftyp = at(4) === 0x66 && at(5) === 0x74 && at(6) === 0x79 && at(7) === 0x70;
          const ok = row.kind === "image" ? at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff
            : row.kind === "video" ? ftyp || (at(0) === 0x1a && at(1) === 0x45 && at(2) === 0xdf && at(3) === 0xa3)
            : ftyp || (at(0) === 0x1a && at(1) === 0x45 && at(2) === 0xdf && at(3) === 0xa3) || (at(0) === 0x4f && at(1) === 0x67 && at(2) === 0x67) || (at(0) === 0x52 && at(1) === 0x49 && at(2) === 0x46)
              || (at(0) === 0x49 && at(1) === 0x44 && at(2) === 0x33) || (at(0) === 0xff && (at(1) & 0xe0) === 0xe0);
          if (!ok) throw bad("That file doesn't look like a real " + (row.kind === "audio" ? "voice note" : row.kind) + ".");
        }
        await env.DB.prepare("INSERT OR REPLACE INTO media_chunks(media_id,n,data) VALUES(?,?,?)").bind(mid, n, d).run();
        const got = (await env.DB.prepare("UPDATE media SET got = (SELECT COUNT(*) FROM media_chunks WHERE media_id = ?1) WHERE id = ?1 RETURNING got").bind(mid).first<{ got: number }>())?.got ?? 0;
        return json({ got, done: got === row.chunks });
      }
    }

    // ----- create a gift -----
    if (p === "/api/gifts" && method === "POST") {
      await rateLimit(env, req, "gift", user ? 20 : 10, 3600);
      const b = await readJson(req);
      const name = str(b.name, 80, "Recipient's name", true);
      // An Ultimate Gift is pages of text, photos, video and voice. Its intro message is optional, and it needs an account (storage and abuse limits).
      const ultimate = b.kind === "ultimate";
      if (ultimate) need();
      const message = str(b.message, 1500, "Message", !ultimate);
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
      // Optional card password: type + hint + answer, all or nothing.
      const pwType = str(b.pwType, 40, "Password type");
      const pwHint = str(b.pwHint, 120, "Password hint");
      const pwAnswer = str(b.pwAnswer, 80, "Password answer");
      const hasPw = !!(pwType || pwHint || pwAnswer);
      if (hasPw && !(pwType && pwHint && pwAnswer)) throw bad("For a card password, fill in the type, the hint and the answer (or leave all three empty).");
      const pwNorm = hasPw ? normalizeAnswer(pwAnswer) : "";
      if (hasPw && !pwNorm) throw bad("The password answer needs at least one letter or number.");
      // Public gifts can be found by anyone, so a password is required. Private (one person) and link-only gifts don't need one.
      if (delivery === "search" && !hasPw) throw bad("A public gift needs a password, so only the right person can open it.");

      // Ultimate Gift pages: text and/or up to 4 uploaded files per page. Files must be the caller's own, fully uploaded, and not used yet.
      type BigPage = { t: string; c: number; l: string; m: { id: string; k: string; mime: string; size: number; chunks: number }[] };
      const bigPages: BigPage[] = [];
      let attachIds: string[] = [];
      let bigExtras: { cover: { c: number }; end: { t: string; x: string; c: number } } = { cover: { c: 0 }, end: { t: "", x: "", c: 3 } };
      if (ultimate) {
        const owner = need();
        if (!Array.isArray(b.pages) || b.pages.length < MIN_BIG_PAGES) throw bad(`An Ultimate Gift needs at least ${MIN_BIG_PAGES} pages.`);
        if (b.pages.length > MAX_BIG_PAGES) throw bad(`An Ultimate Gift can have up to ${MAX_BIG_PAGES} pages.`);
        const wanted: string[] = [];
        const draft = b.pages.map((x: unknown, i: number) => {
          const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
          const t = str(o.text, MAX_BIG_TEXT, `Page ${i + 1} text`);
          const ids = Array.isArray(o.media) ? o.media.filter((v: unknown): v is string => typeof v === "string" && /^m_[A-Za-z0-9_-]{10,40}$/.test(v)) : [];
          if (ids.length > MAX_PAGE_MEDIA) throw bad(`Page ${i + 1} can have up to ${MAX_PAGE_MEDIA} photos, videos or voice notes.`);
          if (!t && ids.length === 0) throw bad(`Page ${i + 1} is empty.`);
          const theme = typeof o.theme === "number" && Number.isInteger(o.theme) ? Math.min(MAX_THEME, Math.max(0, o.theme)) : i % 8;
          const layout = typeof o.layout === "string" && PAGE_LAYOUTS.includes(o.layout) ? o.layout : "classic";
          wanted.push(...ids);
          return { t, c: theme, l: layout, ids };
        });
        if (new Set(wanted).size !== wanted.length) throw bad("A photo, video or voice note can only be used once.");
        if (wanted.length > MAX_GIFT_MEDIA) throw bad(`An Ultimate Gift can have up to ${MAX_GIFT_MEDIA} photos, videos and voice notes in total.`);
        const found = new Map<string, { id: string; kind: string; mime: string; size: number; chunks: number; got: number }>();
        if (wanted.length) {
          const rows = (await env.DB.prepare(`SELECT id,kind,mime,size,chunks,got FROM media WHERE owner_id = ? AND gift_id IS NULL AND id IN (${wanted.map(() => "?").join(",")})`)
            .bind(owner.id, ...wanted).all<{ id: string; kind: string; mime: string; size: number; chunks: number; got: number }>()).results;
          for (const r of rows) found.set(r.id, r);
        }
        let bytes = 0;
        for (const id of wanted) {
          const r = found.get(id);
          if (!r) throw bad("One of your uploads expired or isn't available. Add it again.");
          if (r.got !== r.chunks) throw bad("One of your uploads didn't finish. Add it again.");
          bytes += r.size;
        }
        if (bytes > MAX_GIFT_MEDIA_BYTES) throw bad("The photos, videos and voice notes are too big in total. Remove a few.");
        for (const d of draft) bigPages.push({ t: d.t, c: d.c, l: d.l, m: d.ids.map((id) => { const r = found.get(id)!; return { id, k: r.kind, mime: r.mime, size: r.size, chunks: r.chunks }; }) });
        attachIds = wanted;
        // The first page (colour; its title and words are the gift's title and message) and the last page (its own title, words and colour).
        const ci = (b.cover && typeof b.cover === "object" ? b.cover : {}) as Record<string, unknown>;
        const ei = (b.end && typeof b.end === "object" ? b.end : {}) as Record<string, unknown>;
        const themeOf = (v: unknown, d: number) => (typeof v === "number" && Number.isInteger(v) ? Math.min(MAX_THEME, Math.max(0, v)) : d);
        bigExtras = { cover: { c: themeOf(ci.theme, 0) }, end: { t: str(ei.title, 60, "Last page title"), x: str(ei.text, 200, "Last page words"), c: themeOf(ei.theme, 3) } };
      }

      // Optional song clip: a Spotify track id plus a start and end in seconds. The clip may be at most 45 seconds long.
      let song: { id: string; start: number; end: number; title: string; cover?: string; src?: "youtube" } | null = null;
      if (b.song !== undefined && b.song !== null) {
        const sg = b.song as Record<string, unknown>;
        const sid = typeof sg.id === "string" ? sg.id : "";
        const start = Number(sg.start), end = Number(sg.end);
        const yt = sg.src === "youtube";
        if (!(yt ? /^[A-Za-z0-9_-]{11}$/ : /^[A-Za-z0-9]{22}$/).test(sid)) throw bad("That doesn't look like a Spotify or YouTube song link.");
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > 14400 || end <= start) throw bad("Pick a start and an end for the song.");
        if (end - start > MAX_SONG_SECONDS) throw bad("The song clip can be at most 45 seconds.");
        // eslint-disable-next-line no-control-regex
        const stitle = (typeof sg.title === "string" ? sg.title : "").replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 80);
        // The cover picture comes from Spotify's own image host only (the page shows it in the song card).
        const cv = typeof sg.cover === "string" ? sg.cover.trim() : "";
        const cover = /^https:\/\/(?:[a-z0-9-]+\.)*(?:scdn\.co|spotifycdn\.com)\/image\/[A-Za-z0-9]{20,64}$/.test(cv) ? cv : "";
        song = { id: sid, start, end, title: stitle, ...(yt ? { src: "youtube" as const } : cover ? { cover } : {}) };
      }

      let recipientId: string | null = null;
      if (delivery === "user") {
        const uname = str(b.username, 20, "Username", true).toLowerCase();
        const r = await env.DB.prepare("SELECT id FROM users WHERE username_lc = ?").bind(uname).first<{ id: string }>();
        if (!r) throw bad("There's no Psst! user with that username.");
        if (user && r.id === user.id) throw bad("You can't send a gift to yourself.");
        recipientId = r.id;
      }
      const nameWords = delivery === "search" ? tokenize(name).slice(0, 8) : [];
      const topicWords = delivery === "search" ? tokenize(`${description} ${hobbies}`).slice(0, 20) : [];
      const terms = delivery === "search" ? await buildTerms(env, [{ words: nameWords, src: "n" }, { words: topicWords, src: "k" }]) : [];
      if (delivery === "search" && terms.length === 0) throw bad("Searchable gifts need at least one keyword of 3+ letters.");

      const id = randomToken("g", 24);
      const pw = hasPw ? await hashPassword(await pwKey(env, id, pwNorm)) : { hash: "", salt: "" };
      const rToken = randomToken("r", 24);
      const sToken = randomToken("s", 24);
            const K = env.APP_ENCRYPTION_KEY;
      const stmts = [
        env.DB.prepare("INSERT INTO gifts(id,sender_id,recipient_user_id,access_hash,sender_hash,claim_hash,design,category,delivery,searchable,meta_enc,title_enc,message_enc,hint_enc,created_at,pw_type_enc,pw_hint_enc,pw_hash,pw_salt,kind,pages_enc) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(id, user?.id ?? null, recipientId, await hmacHex(env.SESSION_SECRET, "access:" + rToken), await hmacHex(env.SESSION_SECRET, "sender:" + sToken),
            null, design, category, delivery, delivery === "search" ? 1 : 0,
            await encrypt(K, JSON.stringify({ name, birthday, ...soc, ...(song ? { song } : {}) })), await encrypt(K, title), await encrypt(K, message), await encrypt(K, hint), Date.now(),
            await encrypt(K, pwType), await encrypt(K, pwHint), pw.hash, pw.salt, ultimate ? "ultimate" : "card", ultimate ? await encrypt(K, JSON.stringify({ v: 2, pages: bigPages, ...bigExtras })) : ""),
      ];
      if (attachIds.length) stmts.push(env.DB.prepare(`UPDATE media SET gift_id = ? WHERE id IN (${attachIds.map(() => "?").join(",")})`).bind(id, ...attachIds));
      // Searchable gifts: keep only a keyed hash of each normalized social handle, for the exact-match search filter.
      if (delivery === "search") {
        for (const site of Object.keys(HOSTS) as Site[]) {
          const handle = normalizeHandle(site, soc[site]);
          if (handle) stmts.push(env.DB.prepare("INSERT INTO gift_socials(gift_id,platform,h) VALUES(?,?,?)").bind(id, site, await hmacHex(env.SEARCH_HMAC_KEY, `social:${site}:${handle}`)));
        }
      }
      // D1 allows 100 bound values per statement, so insert 40 rows (2 values each) at a time.
      for (let i = 0; i < terms.length; i += 40) {
        const chunk = terms.slice(i, i + 40);
        stmts.push(env.DB.prepare(`INSERT INTO gift_terms(gift_id,h,kind,src) VALUES ${chunk.map((t) => `(?,?,'${t.kind}','${t.src}')`).join(",")}`)
          .bind(...chunk.flatMap((t) => [id, t.h])));
      }
      await env.DB.batch(stmts);
      return json({
        id, kind: ultimate ? "ultimate" : "card",
        recipientPath: delivery === "user" ? null : `/gift/${rToken}`,
        senderPath: `/chat/${sToken}`,
      }, 201);
    }

    // ----- one gift / thread, by ref -----
    if ((m = p.match(/^\/api\/ref\/([^/]+)\/([a-z]+)(?:\/(\d+))?(?:\/([a-z0-9]+))?$/))) {
      const [, rawRef, action, midRaw, sub] = m;
      const hit = await resolveRef(env, user, rawRef);
      if (!hit) throw new HttpError(404, "That gift isn't available. Check the link.");
      const { gift, role } = hit;
      // The sender opening their own recipient link (pasted into their own browser, say) can look at the gift but can't talk to themselves through it.
      const owner = role === "recipient" && !!user && gift.sender_id === user.id;
      await rateLimit(env, req, "ref", 240, 60);

      if (role === "recipient" && gift.pw_hash && user) await adoptDeviceUnlock(env, req, user, gift.id);

      // A card with a password: the link alone is not enough. Everything except looking at the password screen
      // (meta), trying the password (unlock) and reporting needs this receiver to have unlocked it.
      if (role === "recipient" && gift.pw_hash && !["meta", "unlock", "report"].includes(action)) {
        const { who } = await identOf(env, req, user, false);
        const a = who ? await getAttempt(env, gift.id, who) : null;
        if (a?.locked) throw new HttpError(423, "This card is locked.");
        if (!a?.unlocked) throw new HttpError(403, "Enter the card password first.");
      }

      if (action === "meta" && method === "GET") {
        let passwordRequired = false, locked = false, attemptsLeft = MAX_PW_FAILS;
        let password: { type: string; hint: string } | null = null;
        let hdr: Record<string, string> = {};
        if (role === "recipient" && gift.pw_hash) {
          const id = await identOf(env, req, user, true);
          if (id.setCookie) hdr = { "set-cookie": id.setCookie };
          const a = id.who ? await getAttempt(env, gift.id, id.who) : null;
          locked = !!a?.locked;
          attemptsLeft = Math.max(0, MAX_PW_FAILS - (a?.fails ?? 0));
          if (!locked && !a?.unlocked) {
            passwordRequired = true;
            password = { type: await decrypt(env.APP_ENCRYPTION_KEY, gift.pw_type_enc), hint: await decrypt(env.APP_ENCRYPTION_KEY, gift.pw_hint_enc) };
          }
        }
        // The category is part of the card, so it stays hidden until the card is unlocked.
        return json({ role, owner, intro: (gift as GiftRow & { intro?: string }).intro ?? "", kind: gift.kind, design: gift.design, category: passwordRequired || locked ? "" : gift.category, status: gift.status, closed: !!gift.closed, passwordRequired, password, locked, attemptsLeft }, 200, hdr);
      }

      if (action === "unlock" && method === "POST") {
        if (role !== "recipient") throw new HttpError(403, "Only the person it's for can open it.");
        if (!gift.pw_hash) return json({ ok: true, locked: false, attemptsLeft: MAX_PW_FAILS });
        const id = await identOf(env, req, user, true);
        const who = id.who as string;
        const hdr: Record<string, string> = id.setCookie ? { "set-cookie": id.setCookie } : {};
        const cur = await getAttempt(env, gift.id, who);
        if (cur?.locked) return json({ ok: false, locked: true, attemptsLeft: 0 }, 200, hdr);
        if (cur?.unlocked) return json({ ok: true, locked: false, attemptsLeft: MAX_PW_FAILS }, 200, hdr);
        // Limits per IP overall, and per IP per card (so clearing cookies doesn't give unlimited tries).
        await rateLimit(env, req, "pw", 30, 600);
        await rateKey(env, `pwg:${gift.id}:${await ipHash(env, req)}`, 10, 3600);
        const b = await readJson(req);
        const norm = normalizeAnswer(typeof b.answer === "string" ? b.answer.slice(0, 200) : "");
        // Reserve the attempt first (atomic), so parallel requests can't squeeze in extra tries.
        await env.DB.prepare("INSERT OR IGNORE INTO gift_attempts(gift_id,who,fails,locked,unlocked,updated_at) VALUES(?,?,0,0,0,?)").bind(gift.id, who, Date.now()).run();
        const res = await env.DB.prepare("UPDATE gift_attempts SET fails = fails + 1, updated_at = ? WHERE gift_id = ? AND who = ? AND locked = 0 AND unlocked = 0 RETURNING fails")
          .bind(Date.now(), gift.id, who).first<{ fails: number }>();
        if (!res) { const now = await getAttempt(env, gift.id, who); return json({ ok: !!now?.unlocked, locked: !!now?.locked, attemptsLeft: 0 }, 200, hdr); }
        if (res.fails > MAX_PW_FAILS) {
          await env.DB.prepare("UPDATE gift_attempts SET locked = 1 WHERE gift_id = ? AND who = ?").bind(gift.id, who).run();
          return json({ ok: false, locked: true, attemptsLeft: 0 }, 200, hdr);
        }
        const good = norm !== "" && await verifyPassword(await pwKey(env, gift.id, norm), gift.pw_hash, gift.pw_salt);
        if (good) {
          await env.DB.prepare("UPDATE gift_attempts SET unlocked = 1, fails = ? WHERE gift_id = ? AND who = ?").bind(res.fails - 1, gift.id, who).run();
          return json({ ok: true, locked: false, attemptsLeft: MAX_PW_FAILS }, 200, hdr);
        }
        const nowLocked = res.fails >= MAX_PW_FAILS;
        if (nowLocked) await env.DB.prepare("UPDATE gift_attempts SET locked = 1 WHERE gift_id = ? AND who = ?").bind(gift.id, who).run();
        return json({ ok: false, locked: nowLocked, attemptsLeft: Math.max(0, MAX_PW_FAILS - res.fails) }, 200, hdr);
      }

      if (action === "open" && method === "POST") {
        if (role !== "recipient") throw new HttpError(403, "Only the person it's for can open it.");
        const K = env.APP_ENCRYPTION_KEY;
        // Looking at your own gift doesn't mark it as opened by the recipient.
        if (gift.status === "sealed" && !owner) await env.DB.prepare("UPDATE gifts SET status='opened', opened_at=? WHERE id=?").bind(Date.now(), gift.id).run();
        let song: unknown = null;
        try { song = (JSON.parse(await decrypt(K, gift.meta_enc)) as { song?: unknown }).song ?? null; } catch { /* no song */ }
        let pages: unknown[] = [];
        let cover: { theme: number } | null = null;
        let end: { title: string; text: string; theme: number } | null = null;
        if (gift.kind === "ultimate" && gift.pages_enc) {
          try {
            // Gifts made before the first/last page could be edited stored a plain list of pages; newer ones store { pages, cover, end }.
            const raw = JSON.parse(await decrypt(K, gift.pages_enc)) as { t: string; c: number; l?: string; m: unknown[] }[] | { pages: { t: string; c: number; l?: string; m: unknown[] }[]; cover?: { c: number }; end?: { t: string; x: string; c: number } };
            const list = Array.isArray(raw) ? raw : raw.pages;
            pages = list.map((pg) => ({ text: pg.t, theme: pg.c, layout: pg.l ?? "classic", media: pg.m }));
            if (!Array.isArray(raw)) {
              if (raw.cover) cover = { theme: raw.cover.c };
              if (raw.end) end = { title: raw.end.t, text: raw.end.x, theme: raw.end.c };
            }
          } catch { /* unreadable pages: shown as an empty gift */ }
        }
        return json({ kind: gift.kind, pages, cover, end, title: await decrypt(K, gift.title_enc), message: await decrypt(K, gift.message_enc), hint: await decrypt(K, gift.hint_enc), category: gift.category, design: gift.design, song });
      }

      // One chunk (about 512 KB, base64) of a photo, video or voice note of an Ultimate Gift: /api/ref/<ref>/media?id=m_...&n=0
      // The ref and password checks above already ran. The browser joins the chunks itself (the free plan gives a Worker only 10 ms of CPU).
      if (action === "media" && method === "GET") {
        if (gift.kind !== "ultimate") throw new HttpError(404, "Not found.");
        const mid = url.searchParams.get("id") ?? "";
        const n = Number(url.searchParams.get("n"));
        if (!/^m_[A-Za-z0-9_-]{10,40}$/.test(mid) || !Number.isInteger(n) || n < 0 || n > 100) throw bad("Invalid file.");
        const row = await env.DB.prepare("SELECT c.data AS d FROM media_chunks c JOIN media x ON x.id = c.media_id WHERE c.media_id = ? AND c.n = ? AND x.gift_id = ?").bind(mid, n, gift.id).first<{ d: string }>();
        if (!row) throw new HttpError(404, "That file isn't available.");
        return json({ d: row.d }, 200, { "cache-control": "private, max-age=3600" });
      }

      if (action === "thread" && method === "GET") {
        const rows = (await env.DB.prepare("SELECT id,from_role,kind,body_enc,reaction,deleted,created_at FROM messages WHERE gift_id=? ORDER BY id LIMIT 500").bind(gift.id).all<{ id: number; from_role: string; kind: string; body_enc: string; reaction: string | null; deleted: number; created_at: number }>()).results;
        const msgs = await Promise.all(rows.map(async (r) => ({ id: r.id, from: r.from_role === role ? "me" : "them", kind: r.kind, text: r.deleted ? "" : await decrypt(env.APP_ENCRYPTION_KEY, r.body_enc), reaction: r.reaction, deleted: !!r.deleted, time: r.created_at })));
        const last = rows.length ? rows[rows.length - 1].id : 0;
        await env.DB.prepare(`UPDATE gifts SET ${role === "recipient" ? "r_seen" : "s_seen"}=? WHERE id=?`).bind(last, gift.id).run();
        let pwLocked = 0;
        if (role === "sender" && gift.pw_hash) pwLocked = (await env.DB.prepare("SELECT COUNT(*) AS n FROM gift_attempts WHERE gift_id = ? AND locked = 1").bind(gift.id).first<{ n: number }>())?.n ?? 0;
        return json({ role, closed: !!gift.closed, opened: gift.status === "opened", partner: partnerName(gift), blocked: !!gift.blocked, pwLocked, messages: msgs });
      }

      if (action === "messages" && method === "POST" && !midRaw) {
        await rateLimit(env, req, "msg", 40, 60);
        if (owner) throw new HttpError(403, "This is your own gift, so you can't message yourself.");
        // Writing to the sender (a guess, a reaction or a reply) needs an account.
        if (role === "recipient" && !user) throw new HttpError(401, "Log in or register to send a message.");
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
          if (owner) throw new HttpError(403, "This is your own gift, so you can't message yourself.");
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
      // Social handle filter: exact match on a keyed hash. It only narrows a name/keyword search (q is required).
      const platform = sp.get("platform") || "";
      const handleRaw = sp.get("handle") || "";
      let handle: SearchInput["handle"] = null;
      if (handleRaw.trim()) {
        if (!(Object.keys(HOSTS) as string[]).includes(platform)) throw bad("Pick a platform from the list.");
        const norm = normalizeHandle(platform as Site, handleRaw);
        if (!norm) throw bad("That doesn't look like a valid handle.");
        handle = { platform, h: await hmacHex(env.SEARCH_HMAC_KEY, `social:${platform}:${norm}`) };
      }
      // "Connected": only gifts addressed to this account (see findGifts). Needs a login, because it is about who you are.
      let connected: SearchInput["connected"] = null;
      if (sp.get("connected") === "1") {
        if (!user) throw new HttpError(401, "Log in to filter by people you're connected to.");
        const soc = await socialsOf(env, user);
        const handles: { platform: string; h: string }[] = [];
        for (const site of Object.keys(HOSTS) as Site[]) {
          const norm = normalizeHandle(site, soc[site] ?? "");
          if (norm) handles.push({ platform: site, h: await hmacHex(env.SEARCH_HMAC_KEY, `social:${site}:${norm}`) });
        }
        const usable = (w: string) => Array.from(w).length >= MIN_PREFIX && Array.from(w).length <= MAX_WORD;
        connected = { nameWords: tokenize(user.display_name).filter(usable).slice(0, 8), handles };
      }
      const page = Math.min(SEARCH_MAX_PAGES - 1, Math.max(0, Math.floor(Number(sp.get("page")) || 0)));
      const input: SearchInput = {
        tokens: searchWords(sp.get("q") || "", "Search", true), topic: searchWords(sp.get("topic") || "", "Topic", false), category, design, handle,
        who: (await identOf(env, req, user, false)).who, connected,
      };
      // A "partial-match" query is one where prefix matching found something whole-word matching did not.
      // Those are what make guessing name prefixes possible, so they get a stricter per-IP limit.
      const offset = page * SEARCH_PAGE;
      const whole = new Set((await findGifts(env, input, false, offset)).map((r) => r.id));
      const wide = await findGifts(env, input, true, offset);
      if (wide.some((r) => !whole.has(r.id))) await rateLimit(env, req, "search-partial", 10, 60);
      const more = wide.length > SEARCH_PAGE && page < SEARCH_MAX_PAGES - 1;
      // The recipient's name (so a card can say "Message for Aubrey"), the design, whether it has a password, and a signed
      // reference to open it. Never the sender, the message or any links.
      const results = await Promise.all(wide.slice(0, SEARCH_PAGE).map(async (r) => {
        let name = "Someone";
        try { name = (JSON.parse(await decrypt(env.APP_ENCRYPTION_KEY, r.meta_enc)) as { name?: string }).name || "Someone"; } catch { /* keep the fallback */ }
        return { design: r.design, name, locked: !!r.pw_hash, kind: r.kind === "ultimate" ? "ultimate" : "card", ref: await publicRef(env, r.id) };
      }));
      return json({ results, count: results.length, more, page });
    }
    // A random public gift. Same rules as search: it can be opened right away unless the sender set a password.
    if (p === "/api/random" && method === "GET") {
      await rateLimit(env, req, "random", 30, 60);
      const who = (await identOf(env, req, user, false)).who;
      const row = await env.DB.prepare(
        `SELECT g.id AS id, g.design AS design, g.pw_hash AS pw_hash FROM gifts g WHERE g.searchable = 1 AND g.closed = 0 AND g.blocked = 0${who ? " AND NOT EXISTS (SELECT 1 FROM gift_attempts a WHERE a.gift_id = g.id AND a.who = ? AND a.locked = 1)" : ""} ORDER BY RANDOM() LIMIT 1`,
      ).bind(...(who ? [who] : [])).first<{ id: string; design: string; pw_hash: string }>();
      if (!row) throw new HttpError(404, "No public gifts to open yet.");
      return json({ design: row.design, locked: !!row.pw_hash, ref: await publicRef(env, row.id) });
    }
    if (p === "/api/claim" && method === "POST") {
      await rateLimit(env, req, "claim", 10, 600);
      const b = await readJson(req);
      const code = str(b.code, 40, "Claim code", true).toUpperCase().replace(/\s+/g, "");
      const g = await env.DB.prepare("SELECT id FROM gifts WHERE claim_hash = ? AND closed = 0").bind(await hmacHex(env.SESSION_SECRET, "claim-code:" + code)).first<{ id: string }>();
      if (!g) throw new HttpError(404, "That code doesn't match. Check it with the sender.");
      return json({ ref: await publicRef(env, g.id) });
    }

    // ----- dashboard lists -----
    if (p === "/api/inbox" && method === "GET") {
      const u = need();
      // Cards this account locked with wrong passwords are gone from the inbox.
      const rows = (await env.DB.prepare("SELECT * FROM gifts g WHERE g.recipient_user_id = ? AND NOT EXISTS (SELECT 1 FROM gift_attempts a WHERE a.gift_id = g.id AND a.who = ? AND a.locked = 1) ORDER BY g.created_at DESC LIMIT 100").bind(u.id, `u:${u.id}`).all<GiftRow>()).results;
      const items = await Promise.all(rows.map(async (g) => {
        const sealed = g.status === "sealed";
        const msg = sealed ? "" : await decrypt(env.APP_ENCRYPTION_KEY, g.message_enc);
        return { id: g.id, design: g.design, unread: sealed, protected: !!g.pw_hash, title: sealed ? "A Mystery Gift" : (await decrypt(env.APP_ENCRYPTION_KEY, g.title_enc)) || g.category, preview: sealed ? "Someone has a message for you…" : msg.slice(0, 80), time: g.created_at };
      }));
      return json({ items });
    }
    if (p === "/api/sent" && method === "GET") {
      const u = need();
      const rows = (await env.DB.prepare("SELECT g.*, (SELECT COUNT(*) FROM messages m WHERE m.gift_id = g.id AND m.from_role = 'recipient' AND m.deleted = 0) AS replies, (SELECT COUNT(*) FROM gift_attempts a WHERE a.gift_id = g.id AND a.locked = 1) AS pw_locked FROM gifts g WHERE g.sender_id = ? ORDER BY g.created_at DESC LIMIT 100").bind(u.id).all<GiftRow & { replies: number; pw_locked: number }>()).results;
      const items = await Promise.all(rows.map(async (g) => ({ id: g.id, to: await giftName(env, g), status: g.status === "opened" ? "Opened" : g.pw_locked > 0 ? "Card locked (too many wrong passwords)" : "Not opened yet", locked: g.pw_locked, protected: !!g.pw_hash, replies: g.replies, time: g.created_at, design: g.design, via: g.delivery === "link" ? "Private link" : g.delivery === "search" ? "Searchable gift" : "Psst! user" })));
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
        return { id: g.id, name: partnerName(g), blocked: !!g.blocked, last: last && !last.deleted ? (await decrypt(env.APP_ENCRYPTION_KEY, last.body_enc)).slice(0, 80) : "Message deleted", time: last?.created_at ?? g.created_at, unread };
      }));
      return json({ items });
    }

    // Numbers for the bottom bar: unread messages, and gifts waiting to be opened. Never an error, so a guest or a hiccup just shows no badge.
    if (p === "/api/unread" && method === "GET") {
      if (!user) return json({ messages: 0, inbox: 0 });
      const messages = (await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM messages m JOIN gifts g ON g.id = m.gift_id WHERE m.deleted = 0 AND (
           (g.recipient_user_id = ?1 AND m.from_role = 'sender' AND m.id > g.r_seen) OR
           (g.sender_id = ?1 AND (g.recipient_user_id IS NULL OR g.recipient_user_id != ?1) AND m.from_role = 'recipient' AND m.id > g.s_seen))`,
      ).bind(user.id).first<{ n: number }>())?.n ?? 0;
      const inbox = (await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM gifts g WHERE g.recipient_user_id = ? AND g.status = 'sealed' AND NOT EXISTS (SELECT 1 FROM gift_attempts a WHERE a.gift_id = g.id AND a.who = ? AND a.locked = 1)",
      ).bind(user.id, `u:${user.id}`).first<{ n: number }>())?.n ?? 0;
      return json({ messages, inbox });
    }

    // ----- "Maybe for you": searchable gifts whose recipient name matches this account's display name -----
    // Whole-word matches only. Every word of the display name (3+ letters) must be a whole word of the recipient's name.
    // Hobbies only change the order. Shows the design and an opaque per-user key (to dismiss), nothing else.
    if (p === "/api/maybe" && method === "GET") {
      const u = need();
      await rateLimit(env, req, "maybe", 30, 60);
      const usable = (w: string) => Array.from(w).length >= MIN_PREFIX && Array.from(w).length <= MAX_WORD;
      const nameWords = tokenize(u.display_name).filter(usable).slice(0, 8);
      if (nameWords.length === 0) return json({ items: [] });
      const hobbyWords = tokenize((await profileOf(env, u)).hobbies).filter(usable).slice(0, 5);
      const where = ["g.searchable = 1", "g.closed = 0", "g.blocked = 0", "(g.sender_id IS NULL OR g.sender_id != ?)",
        "NOT EXISTS (SELECT 1 FROM gift_attempts a WHERE a.gift_id = g.id AND a.who = ?)"];
      const args: unknown[] = [u.id, `u:${u.id}`];
      for (const w of nameWords) { where.push("EXISTS (SELECT 1 FROM gift_terms x WHERE x.gift_id = g.id AND x.kind = 'w' AND x.src = 'n' AND x.h = ?)"); args.push(await wordHash(env, w)); }
      let order = "g.created_at DESC";
      if (hobbyWords.length) {
        order = `(SELECT COUNT(*) FROM gift_terms x WHERE x.gift_id = g.id AND x.kind = 'w' AND x.src = 'k' AND x.h IN (${hobbyWords.map(() => "?").join(",")})) DESC, g.created_at DESC`;
        for (const w of hobbyWords) args.push(await wordHash(env, w)); // placeholders in ORDER BY come after the WHERE ones
      }
      const rows = (await env.DB.prepare(`SELECT g.id AS id, g.design AS design, g.pw_hash AS pw_hash FROM gifts g WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT 40`).bind(...args).all<Hit>()).results;
      const gone = new Set((await env.DB.prepare("SELECT k FROM maybe_dismissed WHERE user_id = ?").bind(u.id).all<{ k: string }>()).results.map((r) => r.k));
      const items: { key: string; design: string; locked: boolean; ref: string }[] = [];
      for (const r of rows) {
        const key = (await hmacHex(env.SESSION_SECRET, `maybe:${u.id}:${r.id}`)).slice(0, 24);
        if (!gone.has(key)) items.push({ key, design: r.design, locked: !!r.pw_hash, ref: await publicRef(env, r.id) });
        if (items.length >= MAYBE_MAX) break;
      }
      return json({ items });
    }
    if (p === "/api/maybe/dismiss" && method === "POST") {
      const u = need();
      await rateLimit(env, req, "maybe-dismiss", 60, 60);
      const b = await readJson(req);
      const key = typeof b.key === "string" ? b.key : "";
      if (!/^[0-9a-f]{24}$/.test(key)) throw bad("Invalid card.");
      await env.DB.prepare("INSERT OR IGNORE INTO maybe_dismissed(user_id,k,created_at) VALUES(?,?,?)").bind(u.id, key, Date.now()).run();
      // Keep at most 200 per user so this can't be used to fill the table.
      await env.DB.prepare("DELETE FROM maybe_dismissed WHERE user_id = ? AND k NOT IN (SELECT k FROM maybe_dismissed WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 200)").bind(u.id, u.id).run();
      return json({ ok: true });
    }

    // ----- public feed: text posts and notes, hearts, comments -----
    // Reading is open to everyone (guests can browse). Posting, hearting, commenting and reporting need an account.
    // Nothing here ever returns a user id: only the public username and nickname of the author.
    type PostRow = { id: string; user_id: string; kind: string; caption: string; body: string; created_at: number; edited_at: number; username: string; display_name: string; hearts: number; comments: number; hearted: number };
    if (p === "/api/feed" && method === "GET") {
      await rateLimit(env, req, "feed", 90, 60);
      const before = Number(url.searchParams.get("before")) || Date.now() + 1;
      const rows = (await env.DB.prepare(
        `SELECT p.id, p.user_id, p.kind, p.caption, p.body, p.created_at, p.edited_at, u.username, u.display_name,
           (SELECT COUNT(*) FROM post_hearts h WHERE h.post_id = p.id) AS hearts,
           (SELECT COUNT(*) FROM post_comments c WHERE c.post_id = p.id AND c.hidden = 0) AS comments,
           (SELECT COUNT(*) FROM post_hearts h2 WHERE h2.post_id = p.id AND h2.user_id = ?) AS hearted
         FROM posts p JOIN users u ON u.id = p.user_id
         WHERE p.hidden = 0 AND p.created_at < ? ORDER BY p.created_at DESC LIMIT ?`,
      ).bind(user?.id ?? "", before, FEED_PAGE + 1).all<PostRow>()).results;
      const page = rows.slice(0, FEED_PAGE);
      return json({
        items: page.map((r) => ({
          id: r.id, kind: r.kind, caption: r.caption, body: r.body, time: r.created_at, edited: r.edited_at > 0, hearts: r.hearts, comments: r.comments,
          hearted: !!r.hearted, mine: !!user && r.user_id === user.id, author: { username: r.username, nickname: r.display_name },
        })),
        next: rows.length > FEED_PAGE ? page[page.length - 1].created_at : null,
      });
    }
    if (p === "/api/posts" && method === "POST") {
      const u = need();
      await rateLimit(env, req, "post", 30, 3600);
      const b = await readJson(req);
      const kind = typeof b.kind === "string" && POST_KINDS.includes(b.kind) ? b.kind : "text";
      const body = str(b.body, MAX_POST, "Post", true);
      const caption = str(b.caption, MAX_CAPTION, "Caption");
      if (Array.from(body).length < 2) throw bad("Write a little more.");
      const why = checkPostText(body) || (caption ? checkPostText(caption) : null);
      if (why) throw bad(why);
      const dup = await env.DB.prepare("SELECT 1 FROM posts WHERE user_id = ? AND body = ? AND created_at > ?").bind(u.id, body, Date.now() - 600_000).first();
      if (dup) throw bad("You already posted that.");
      // At most 10 posts an hour per person. Only posts that were saved count, so a rejected try doesn't use one up.
      const recent = (await env.DB.prepare("SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND created_at > ?").bind(u.id, Date.now() - 3_600_000).first<{ n: number }>())?.n ?? 0;
      if (recent >= 10) throw new HttpError(429, "You're posting too fast. Try again in a little while.");
      const id = randomToken("p", 12);
      await env.DB.prepare("INSERT INTO posts(id,user_id,kind,caption,body,created_at) VALUES(?,?,?,?,?,?)").bind(id, u.id, kind, caption, body, Date.now()).run();
      return json({ id }, 201);
    }
    if ((m = p.match(/^\/api\/posts\/(p_[A-Za-z0-9_-]{6,40})(?:\/(heart|comments|report))?(?:\/(c_[A-Za-z0-9_-]{6,40}))?$/))) {
      const [, postId, sub, commentId] = m;
      const post = await env.DB.prepare("SELECT id, user_id, hidden FROM posts WHERE id = ?").bind(postId).first<{ id: string; user_id: string; hidden: number }>();
      if (!post || (post.hidden && !(user && post.user_id === user.id))) throw new HttpError(404, "That post isn't available.");

      if (!sub && method === "DELETE") {
        const u = need();
        if (post.user_id !== u.id) throw new HttpError(403, "You can only delete your own posts.");
        await env.DB.batch([
          env.DB.prepare("DELETE FROM post_hearts WHERE post_id = ?").bind(postId),
          env.DB.prepare("DELETE FROM post_comments WHERE post_id = ?").bind(postId),
          env.DB.prepare("DELETE FROM post_reports WHERE post_id = ?").bind(postId),
          env.DB.prepare("DELETE FROM posts WHERE id = ?").bind(postId),
        ]);
        return json({ ok: true });
      }
      if (!sub && method === "PATCH") {
        const u = need();
        if (post.user_id !== u.id) throw new HttpError(403, "You can only edit your own posts.");
        await rateKey(env, `edit:${u.id}`, 30, 3600, "You're editing too fast. Try again in a little while.");
        const b = await readJson(req);
        const body = str(b.body, MAX_POST, "Post", true);
        const caption = str(b.caption, MAX_CAPTION, "Caption");
        if (Array.from(body).length < 2) throw bad("Write a little more.");
        const why = checkPostText(body) || (caption ? checkPostText(caption) : null);
        if (why) throw bad(why);
        const cur = await env.DB.prepare("SELECT body, caption FROM posts WHERE id = ?").bind(postId).first<{ body: string; caption: string }>();
        // Saving without changing anything doesn't add the "Edited" mark.
        if (cur && (cur.body !== body || cur.caption !== caption)) await env.DB.prepare("UPDATE posts SET body = ?, caption = ?, edited_at = ? WHERE id = ?").bind(body, caption, Date.now(), postId).run();
        return json({ ok: true, body, caption, edited: !cur || cur.body !== body || cur.caption !== caption });
      }
      if (sub === "heart" && !commentId && method === "POST") {
        const u = need();
        await rateLimit(env, req, "heart", 120, 60);
        const had = await env.DB.prepare("SELECT 1 FROM post_hearts WHERE post_id = ? AND user_id = ?").bind(postId, u.id).first();
        await env.DB.prepare(had ? "DELETE FROM post_hearts WHERE post_id = ? AND user_id = ?" : "INSERT OR IGNORE INTO post_hearts(post_id,user_id) VALUES(?,?)").bind(postId, u.id).run();
        const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM post_hearts WHERE post_id = ?").bind(postId).first<{ n: number }>())?.n ?? 0;
        return json({ hearted: !had, hearts: n });
      }
      if (sub === "comments" && !commentId && method === "GET") {
        await rateLimit(env, req, "feed", 90, 60);
        const rows = (await env.DB.prepare(
          "SELECT c.id, c.user_id, c.body, c.created_at, u.username, u.display_name FROM post_comments c JOIN users u ON u.id = c.user_id WHERE c.post_id = ? AND c.hidden = 0 ORDER BY c.created_at LIMIT 100",
        ).bind(postId).all<{ id: string; user_id: string; body: string; created_at: number; username: string; display_name: string }>()).results;
        return json({
          items: rows.map((r) => ({
            id: r.id, body: r.body, time: r.created_at, author: { username: r.username, nickname: r.display_name },
            mine: !!user && r.user_id === user.id, canDelete: !!user && (r.user_id === user.id || post.user_id === user.id),
          })),
        });
      }
      if (sub === "comments" && !commentId && method === "POST") {
        const u = need();
        await rateLimit(env, req, "comment", 60, 3600);
        const b = await readJson(req);
        const text = str(b.text, MAX_COMMENT, "Comment", true);
        const why = checkPostText(text);
        if (why) throw bad(why);
        const mine = (await env.DB.prepare("SELECT COUNT(*) AS n FROM post_comments WHERE user_id = ? AND created_at > ?").bind(u.id, Date.now() - 3_600_000).first<{ n: number }>())?.n ?? 0;
        if (mine >= 30) throw new HttpError(429, "You're commenting too fast. Try again in a little while.");
        const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM post_comments WHERE post_id = ?").bind(postId).first<{ n: number }>())?.n ?? 0;
        if (n >= MAX_COMMENTS_PER_POST) throw new HttpError(409, "Comments are closed on this post.");
        const id = randomToken("c", 12);
        await env.DB.prepare("INSERT INTO post_comments(id,post_id,user_id,body,created_at) VALUES(?,?,?,?,?)").bind(id, postId, u.id, text, Date.now()).run();
        return json({ id }, 201);
      }
      if (sub === "comments" && commentId && method === "DELETE") {
        const u = need();
        const c = await env.DB.prepare("SELECT user_id FROM post_comments WHERE id = ? AND post_id = ?").bind(commentId, postId).first<{ user_id: string }>();
        if (!c) throw new HttpError(404, "That comment isn't available.");
        if (c.user_id !== u.id && post.user_id !== u.id) throw new HttpError(403, "You can't delete that comment.");
        await env.DB.batch([
          env.DB.prepare("DELETE FROM post_reports WHERE post_id = ? AND comment_id = ?").bind(postId, commentId),
          env.DB.prepare("DELETE FROM post_comments WHERE id = ? AND post_id = ?").bind(commentId, postId),
        ]);
        return json({ ok: true });
      }
      if (sub === "report" && !commentId && method === "POST") {
        const u = need();
        await rateKey(env, `report:${u.id}`, 20, 3600, "Too many reports. Try again later.");
        const b = await readJson(req);
        const reason = str(b.reason, 60, "Reason", true);
        if (!REPORT_REASONS.includes(reason)) throw bad("Pick a reason.");
        const cid = typeof b.commentId === "string" ? b.commentId : "";
        if (cid) {
          const c = await env.DB.prepare("SELECT 1 FROM post_comments WHERE id = ? AND post_id = ?").bind(cid, postId).first();
          if (!c) throw new HttpError(404, "That comment isn't available.");
        }
        await env.DB.prepare("INSERT OR IGNORE INTO post_reports(post_id,comment_id,who,reason,created_at) VALUES(?,?,?,?,?)").bind(postId, cid, u.id, reason, Date.now()).run();
        const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM post_reports WHERE post_id = ? AND comment_id = ?").bind(postId, cid).first<{ n: number }>())?.n ?? 0;
        if (n >= REPORTS_TO_HIDE) {
          await env.DB.prepare(cid ? "UPDATE post_comments SET hidden = 1 WHERE id = ?" : "UPDATE posts SET hidden = 1 WHERE id = ?").bind(cid || postId).run();
        }
        return json({ ok: true }, 201);
      }
    }

    // ----- stories: a title plus text pages, read like a book. Public, same rules as the feed (no links, numbers or handles). -----
    // Reading is open to everyone. Posting, hearts, comments and reports need an account. No user ids are ever returned.
    type StoryRow = { id: string; author_id: string; title: string; created_at: number; edited_at: number; username: string; display_name: string; hearts: number; comments: number; hearted: number };
    const storyCols = `s.id, s.author_id, s.title, s.created_at, s.edited_at, u.username, u.display_name,
      (SELECT COUNT(*) FROM story_hearts h WHERE h.story_id = s.id) AS hearts,
      (SELECT COUNT(*) FROM story_comments c WHERE c.story_id = s.id AND c.hidden = 0) AS comments,
      (SELECT COUNT(*) FROM story_hearts h2 WHERE h2.story_id = s.id AND h2.user_id = ?) AS hearted`;
    const shapeStories = async (rows: StoryRow[]) => {
      const pages = new Map<string, string[]>();
      if (rows.length) {
        const got = (await env.DB.prepare(`SELECT story_id, text FROM story_pages WHERE story_id IN (${rows.map(() => "?").join(",")}) ORDER BY story_id, page_number`).bind(...rows.map((r) => r.id)).all<{ story_id: string; text: string }>()).results;
        for (const g of got) pages.set(g.story_id, [...(pages.get(g.story_id) ?? []), g.text]);
      }
      return rows.map((r) => ({
        id: r.id, title: r.title, time: r.created_at, edited: r.edited_at > 0, pages: pages.get(r.id) ?? [], hearts: r.hearts, comments: r.comments, hearted: !!r.hearted,
        mine: !!user && r.author_id === user.id, author: { username: r.username, nickname: r.display_name },
      }));
    };
    if (p === "/api/stories" && method === "GET") {
      await rateLimit(env, req, "feed", 90, 60);
      const before = Number(url.searchParams.get("before")) || Date.now() + 1;
      const rows = (await env.DB.prepare(`SELECT ${storyCols} FROM stories s JOIN users u ON u.id = s.author_id WHERE s.hidden = 0 AND s.created_at < ? ORDER BY s.created_at DESC LIMIT ?`)
        .bind(user?.id ?? "", before, STORY_PAGE_SIZE + 1).all<StoryRow>()).results;
      const page = rows.slice(0, STORY_PAGE_SIZE);
      return json({ items: await shapeStories(page), next: rows.length > STORY_PAGE_SIZE ? page[page.length - 1].created_at : null });
    }
    if (p === "/api/stories" && method === "POST") {
      const u = need();
      await rateLimit(env, req, "story", 20, 3600);
      const b = await readJson(req, 65_536);
      const title = str(b.title, MAX_STORY_TITLE, "Title", true);
      if (!Array.isArray(b.pages) || b.pages.length < 1) throw bad("Add at least one page.");
      if (b.pages.length > MAX_STORY_PAGES) throw bad(`A story can have up to ${MAX_STORY_PAGES} pages.`);
      const texts = b.pages.map((x, i) => {
        const t = typeof x === "string" ? x.trim() : "";
        if (!t) throw bad(`Page ${i + 1} is empty.`);
        if (t.length > MAX_STORY_PAGE) throw bad(`Page ${i + 1} is too long (up to ${MAX_STORY_PAGE} characters).`);
        return t;
      });
      for (const t of [title, ...texts]) { const why = checkPostText(t); if (why) throw bad(why); }
      const recent = (await env.DB.prepare("SELECT COUNT(*) AS n FROM stories WHERE author_id = ? AND created_at > ?").bind(u.id, Date.now() - 3_600_000).first<{ n: number }>())?.n ?? 0;
      if (recent >= 5) throw new HttpError(429, "You're posting too fast. Try again in a little while.");
      const id = randomToken("st", 12);
      const stmts = [env.DB.prepare("INSERT INTO stories(id,author_id,title,created_at) VALUES(?,?,?,?)").bind(id, u.id, title, Date.now())];
      // D1 allows 100 bound values per statement: 3 per page row, so insert 30 rows at most in one go (we allow 30 pages).
      stmts.push(env.DB.prepare(`INSERT INTO story_pages(story_id,page_number,text) VALUES ${texts.map(() => "(?,?,?)").join(",")}`).bind(...texts.flatMap((t, i) => [id, i + 1, t])));
      await env.DB.batch(stmts);
      return json({ id }, 201);
    }
    if ((m = p.match(/^\/api\/stories\/(st_[A-Za-z0-9_-]{6,40})(?:\/(heart|comments|report))?(?:\/(c_[A-Za-z0-9_-]{6,40}))?$/))) {
      const [, storyId, sub, commentId] = m;
      const story = await env.DB.prepare("SELECT id, author_id, hidden FROM stories WHERE id = ?").bind(storyId).first<{ id: string; author_id: string; hidden: number }>();
      if (!story || (story.hidden && !(user && story.author_id === user.id))) throw new HttpError(404, "That story isn't available.");

      if (!sub && method === "GET") {
        await rateLimit(env, req, "feed", 90, 60);
        const row = await env.DB.prepare(`SELECT ${storyCols} FROM stories s JOIN users u ON u.id = s.author_id WHERE s.id = ?`).bind(user?.id ?? "", storyId).first<StoryRow>();
        return json({ item: row ? (await shapeStories([row]))[0] : null });
      }
      if (!sub && method === "PATCH") {
        const u = need();
        if (story.author_id !== u.id) throw new HttpError(403, "You can only edit your own stories.");
        await rateKey(env, `edit:${u.id}`, 30, 3600, "You're editing too fast. Try again in a little while.");
        const b = await readJson(req, 65_536);
        const title = str(b.title, MAX_STORY_TITLE, "Title", true);
        if (!Array.isArray(b.pages) || b.pages.length < 1) throw bad("Add at least one page.");
        if (b.pages.length > MAX_STORY_PAGES) throw bad(`A story can have up to ${MAX_STORY_PAGES} pages.`);
        const texts = b.pages.map((x: unknown, i: number) => {
          const t = typeof x === "string" ? x.trim() : "";
          if (!t) throw bad(`Page ${i + 1} is empty.`);
          if (t.length > MAX_STORY_PAGE) throw bad(`Page ${i + 1} is too long (up to ${MAX_STORY_PAGE} characters).`);
          return t;
        });
        for (const t of [title, ...texts]) { const why = checkPostText(t); if (why) throw bad(why); }
        const was = await env.DB.prepare("SELECT s.title AS title, (SELECT GROUP_CONCAT(text, char(31)) FROM (SELECT text FROM story_pages WHERE story_id = s.id ORDER BY page_number)) AS pages FROM stories s WHERE s.id = ?").bind(storyId).first<{ title: string; pages: string | null }>();
        const changed = !was || was.title !== title || was.pages !== texts.join(String.fromCharCode(31));
        if (changed) {
          await env.DB.batch([
            env.DB.prepare("UPDATE stories SET title = ?, edited_at = ? WHERE id = ?").bind(title, Date.now(), storyId),
            env.DB.prepare("DELETE FROM story_pages WHERE story_id = ?").bind(storyId),
            env.DB.prepare(`INSERT INTO story_pages(story_id,page_number,text) VALUES ${texts.map(() => "(?,?,?)").join(",")}`).bind(...texts.flatMap((t: string, i: number) => [storyId, i + 1, t])),
          ]);
        }
        return json({ ok: true, edited: changed });
      }
      if (!sub && method === "DELETE") {
        const u = need();
        if (story.author_id !== u.id) throw new HttpError(403, "You can only delete your own stories.");
        await env.DB.batch(["story_pages", "story_hearts", "story_comments", "story_reports"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE story_id = ?`).bind(storyId))
          .concat(env.DB.prepare("DELETE FROM stories WHERE id = ?").bind(storyId)));
        return json({ ok: true });
      }
      if (sub === "heart" && !commentId && method === "POST") {
        const u = need();
        await rateLimit(env, req, "heart", 120, 60);
        const had = await env.DB.prepare("SELECT 1 FROM story_hearts WHERE story_id = ? AND user_id = ?").bind(storyId, u.id).first();
        await env.DB.prepare(had ? "DELETE FROM story_hearts WHERE story_id = ? AND user_id = ?" : "INSERT OR IGNORE INTO story_hearts(story_id,user_id) VALUES(?,?)").bind(storyId, u.id).run();
        const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM story_hearts WHERE story_id = ?").bind(storyId).first<{ n: number }>())?.n ?? 0;
        return json({ hearted: !had, hearts: n });
      }
      if (sub === "comments" && !commentId && method === "GET") {
        await rateLimit(env, req, "feed", 90, 60);
        const rows = (await env.DB.prepare(
          "SELECT c.id, c.user_id, c.body, c.created_at, u.username, u.display_name FROM story_comments c JOIN users u ON u.id = c.user_id WHERE c.story_id = ? AND c.hidden = 0 ORDER BY c.created_at LIMIT 100",
        ).bind(storyId).all<{ id: string; user_id: string; body: string; created_at: number; username: string; display_name: string }>()).results;
        return json({
          items: rows.map((r) => ({
            id: r.id, body: r.body, time: r.created_at, author: { username: r.username, nickname: r.display_name },
            mine: !!user && r.user_id === user.id, canDelete: !!user && (r.user_id === user.id || story.author_id === user.id),
          })),
        });
      }
      if (sub === "comments" && !commentId && method === "POST") {
        const u = need();
        await rateLimit(env, req, "comment", 60, 3600);
        const b = await readJson(req);
        const text = str(b.text, MAX_COMMENT, "Comment", true);
        const why = checkPostText(text);
        if (why) throw bad(why);
        const mine = (await env.DB.prepare("SELECT COUNT(*) AS n FROM story_comments WHERE user_id = ? AND created_at > ?").bind(u.id, Date.now() - 3_600_000).first<{ n: number }>())?.n ?? 0;
        if (mine >= 30) throw new HttpError(429, "You're commenting too fast. Try again in a little while.");
        const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM story_comments WHERE story_id = ?").bind(storyId).first<{ n: number }>())?.n ?? 0;
        if (n >= MAX_COMMENTS_PER_POST) throw new HttpError(409, "Comments are closed on this story.");
        const id = randomToken("c", 12);
        await env.DB.prepare("INSERT INTO story_comments(id,story_id,user_id,body,created_at) VALUES(?,?,?,?,?)").bind(id, storyId, u.id, text, Date.now()).run();
        return json({ id }, 201);
      }
      if (sub === "comments" && commentId && method === "DELETE") {
        const u = need();
        const c = await env.DB.prepare("SELECT user_id FROM story_comments WHERE id = ? AND story_id = ?").bind(commentId, storyId).first<{ user_id: string }>();
        if (!c) throw new HttpError(404, "That comment isn't available.");
        if (c.user_id !== u.id && story.author_id !== u.id) throw new HttpError(403, "You can't delete that comment.");
        await env.DB.prepare("DELETE FROM story_comments WHERE id = ? AND story_id = ?").bind(commentId, storyId).run();
        return json({ ok: true });
      }
      if (sub === "report" && !commentId && method === "POST") {
        const u = need();
        await rateKey(env, `report:${u.id}`, 20, 3600, "Too many reports. Try again later.");
        const b = await readJson(req);
        const reason = str(b.reason, 60, "Reason", true);
        if (!REPORT_REASONS.includes(reason)) throw bad("Pick a reason.");
        await env.DB.prepare("INSERT OR IGNORE INTO story_reports(story_id,who,reason,created_at) VALUES(?,?,?,?)").bind(storyId, u.id, reason, Date.now()).run();
        const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM story_reports WHERE story_id = ?").bind(storyId).first<{ n: number }>())?.n ?? 0;
        if (n >= REPORTS_TO_HIDE) await env.DB.prepare("UPDATE stories SET hidden = 1 WHERE id = ?").bind(storyId).run();
        return json({ ok: true }, 201);
      }
    }

    // ----- people: search, profiles, follow -----
    // Reading is open to everyone. Following needs an account. Only public information is returned: username, nickname, bio, hobbies,
    // and the social links when the owner left "Show social links" on. Never an id, a gender or an email.
    const likeEsc = (v: string) => v.replace(/[\\%_]/g, (c) => "\\" + c);
    const UNAME = /^[a-z0-9_]{3,20}$/;
    const userByName = (name: string) => env.DB.prepare("SELECT id,username,display_name,bio,socials_enc,show_links,profile_enc FROM users WHERE username_lc = ?").bind(name.toLowerCase()).first<UserRow>();
    const countOf = async (q: string, ...a: string[]) => (await env.DB.prepare(q).bind(...a).first<{ n: number }>())?.n ?? 0;

    if (p === "/api/users/search" && method === "GET") {
      await rateLimit(env, req, "usearch", 40, 60);
      const raw = (url.searchParams.get("q") ?? "").normalize("NFKC").toLowerCase().replace(/^@+/, "").replace(/[^\p{L}\p{N} ._'-]/gu, "").trim().replace(/\s+/g, " ");
      if (raw.length > 40) throw bad("That search is too long.");
      if (Array.from(raw).length < 2) throw bad("Type at least 2 letters.");
      const page = Math.min(USER_MAX_PAGES - 1, Math.max(0, Math.floor(Number(url.searchParams.get("page")) || 0)));
      const rows = (await env.DB.prepare(
        `SELECT u.id AS id, u.username AS username, u.display_name AS display_name,
           (SELECT COUNT(*) FROM follows f WHERE f.followee_id = u.id) AS followers,
           (SELECT COUNT(*) FROM follows f2 WHERE f2.follower_id = ?1 AND f2.followee_id = u.id) AS followed
         FROM users u WHERE u.username_lc LIKE ?2 ESCAPE '\\' OR LOWER(u.display_name) LIKE ?2 ESCAPE '\\'
         ORDER BY CASE WHEN u.username_lc = ?3 THEN 0 WHEN u.username_lc LIKE ?4 ESCAPE '\\' THEN 1 ELSE 2 END, u.username_lc LIMIT ${USER_PAGE + 1} OFFSET ${page * USER_PAGE}`,
      ).bind(user?.id ?? "", `%${likeEsc(raw)}%`, raw, `${likeEsc(raw)}%`).all<{ id: string; username: string; display_name: string; followers: number; followed: number }>()).results;
      return json({
        items: rows.slice(0, USER_PAGE).map((r) => ({ username: r.username, nickname: r.display_name, followers: r.followers, following: !!r.followed, isMe: !!user && r.id === user.id })),
        more: rows.length > USER_PAGE && page < USER_MAX_PAGES - 1, page,
      });
    }
    if ((m = p.match(/^\/api\/users\/([A-Za-z0-9_]{3,20})(?:\/(follow|follows|posts))?$/))) {
      const [, uname, sub] = m;
      if (!UNAME.test(uname.toLowerCase())) throw new HttpError(404, "That person isn't here.");
      const target = await userByName(uname);
      if (!target) throw new HttpError(404, "That person isn't here.");
      const isMe = !!user && user.id === target.id;

      if (!sub && method === "GET") {
        await rateLimit(env, req, "uprofile", 90, 60);
        const s = target.show_links ? await socialsOf(env, target) : {};
        const prof = await profileOf(env, target);
        const clean = (t: string) => (t && checkProfileText(t) ? "" : t);
        return json({
          username: target.username, nickname: target.display_name, bio: clean(target.bio), hobbies: clean(prof.hobbies),
          links: { facebook: s.facebook ?? "", instagram: s.instagram ?? "", tiktok: s.tiktok ?? "" },
          followers: await countOf("SELECT COUNT(*) AS n FROM follows WHERE followee_id = ?", target.id),
          following: await countOf("SELECT COUNT(*) AS n FROM follows WHERE follower_id = ?", target.id),
          posted: await countOf("SELECT (SELECT COUNT(*) FROM posts WHERE user_id = ?1 AND hidden = 0) + (SELECT COUNT(*) FROM stories WHERE author_id = ?1 AND hidden = 0) AS n", target.id),
          isMe,
          iFollow: !!user && !isMe && (await countOf("SELECT COUNT(*) AS n FROM follows WHERE follower_id = ? AND followee_id = ?", user.id, target.id)) > 0,
          followsMe: !!user && !isMe && (await countOf("SELECT COUNT(*) AS n FROM follows WHERE follower_id = ? AND followee_id = ?", target.id, user.id)) > 0,
        });
      }
      if (sub === "follow" && (method === "POST" || method === "DELETE")) {
        const u = need();
        if (isMe) throw bad("You can't follow yourself.");
        await rateKey(env, `follow:${u.id}`, 100, 3600, "You're following people too fast. Try again in a little while.");
        if (method === "POST") await env.DB.prepare("INSERT OR IGNORE INTO follows(follower_id,followee_id,created_at) VALUES(?,?,?)").bind(u.id, target.id, Date.now()).run();
        else await env.DB.prepare("DELETE FROM follows WHERE follower_id = ? AND followee_id = ?").bind(u.id, target.id).run();
        return json({ iFollow: method === "POST", followers: await countOf("SELECT COUNT(*) AS n FROM follows WHERE followee_id = ?", target.id) });
      }
      if (sub === "follows" && method === "GET") {
        await rateLimit(env, req, "ulist", 60, 60);
        const kind = url.searchParams.get("kind") === "following" ? "following" : "followers";
        const page = Math.min(19, Math.max(0, Math.floor(Number(url.searchParams.get("page")) || 0)));
        const [mine, theirs] = kind === "followers" ? ["f.follower_id", "f.followee_id"] : ["f.followee_id", "f.follower_id"];
        const rows = (await env.DB.prepare(`SELECT u.username AS username, u.display_name AS display_name FROM follows f JOIN users u ON u.id = ${mine} WHERE ${theirs} = ? ORDER BY f.created_at DESC LIMIT ${USER_PAGE * 2 + 1} OFFSET ${page * USER_PAGE * 2}`)
          .bind(target.id).all<{ username: string; display_name: string }>()).results;
        return json({ items: rows.slice(0, USER_PAGE * 2).map((r) => ({ username: r.username, nickname: r.display_name })), more: rows.length > USER_PAGE * 2, page });
      }
      if (sub === "posts" && method === "GET") {
        // Everything this person posted (Text, Note, Story), newest first, in one list. Hidden (reported) items are left out.
        await rateLimit(env, req, "feed", 90, 60);
        const before = Number(url.searchParams.get("before")) || Date.now() + 1;
        const N = 8;
        const posts = (await env.DB.prepare(
          `SELECT p.id, p.user_id, p.kind, p.caption, p.body, p.created_at, p.edited_at, u.username, u.display_name,
             (SELECT COUNT(*) FROM post_hearts h WHERE h.post_id = p.id) AS hearts,
             (SELECT COUNT(*) FROM post_comments c WHERE c.post_id = p.id AND c.hidden = 0) AS comments,
             (SELECT COUNT(*) FROM post_hearts h2 WHERE h2.post_id = p.id AND h2.user_id = ?) AS hearted
           FROM posts p JOIN users u ON u.id = p.user_id WHERE p.hidden = 0 AND p.user_id = ? AND p.created_at < ? ORDER BY p.created_at DESC LIMIT ?`,
        ).bind(user?.id ?? "", target.id, before, N + 1).all<PostRow>()).results;
        const stories = (await env.DB.prepare(`SELECT ${storyCols} FROM stories s JOIN users u ON u.id = s.author_id WHERE s.hidden = 0 AND s.author_id = ? AND s.created_at < ? ORDER BY s.created_at DESC LIMIT ?`)
          .bind(user?.id ?? "", target.id, before, N + 1).all<StoryRow>()).results;
        const shapedStories = await shapeStories(stories);
        const all = [
          ...posts.map((r) => ({ type: "post" as const, time: r.created_at, item: {
            id: r.id, kind: r.kind, caption: r.caption, body: r.body, time: r.created_at, edited: r.edited_at > 0, hearts: r.hearts, comments: r.comments,
            hearted: !!r.hearted, mine: !!user && r.user_id === user.id, author: { username: r.username, nickname: r.display_name } } })),
          ...shapedStories.map((x) => ({ type: "story" as const, time: x.time, item: x })),
        ].sort((a, b) => b.time - a.time);
        const page = all.slice(0, N);
        return json({ items: page.map((x) => ({ type: x.type, ...x.item })), next: all.length > N ? page[page.length - 1].time : null });
      }
    }

    // ----- owner: read and edit any gift (404 for everyone else, so this part of the API doesn't show itself) -----
    if (p.startsWith("/api/owner/")) {
      if (!isOwner(env, user)) throw new HttpError(404, "Not found.");
      await rateLimit(env, req, "owner", 240, 60);
      const K = env.APP_ENCRYPTION_KEY;
      type OwnerRow = { id: string; kind: string; design: string; category: string; delivery: string; status: string; created_at: number; title_enc: string; message_enc: string; hint_enc: string; pages_enc: string; intro: string };
      type StoredPages = { pages: { t: string; c: number; l?: string; m: unknown[] }[]; cover?: { c: number }; end?: { t: string; x: string; c: number } };
      const readPages = async (g: OwnerRow): Promise<StoredPages | null> => {
        if (g.kind !== "ultimate" || !g.pages_enc) return null;
        try {
          const raw = JSON.parse(await decrypt(K, g.pages_enc)) as StoredPages["pages"] | StoredPages;
          return Array.isArray(raw) ? { pages: raw } : raw;
        } catch { return null; }
      };
      const detail = async (g: OwnerRow) => {
        const sp = await readPages(g);
        return {
          id: g.id, kind: g.kind, design: g.design, category: g.category, delivery: g.delivery, status: g.status, createdAt: g.created_at,
          intro: g.intro, title: await decrypt(K, g.title_enc), message: await decrypt(K, g.message_enc), hint: await decrypt(K, g.hint_enc),
          pages: sp ? sp.pages.map((pg) => ({ text: pg.t, files: Array.isArray(pg.m) ? pg.m.length : 0 })) : null,
          end: sp?.end ? { title: sp.end.t, text: sp.end.x } : null,
        };
      };
      const COLS = "id,kind,design,category,delivery,status,created_at,title_enc,message_enc,hint_enc,pages_enc,intro";

      if (p === "/api/owner/gifts" && method === "GET") {
        const off = Math.min(5000, Math.max(0, Math.floor(Number(url.searchParams.get("offset")) || 0)));
        const rows = (await env.DB.prepare(`SELECT ${COLS} FROM gifts ORDER BY created_at DESC, id DESC LIMIT 21 OFFSET ?`).bind(off).all<OwnerRow>()).results;
        const page = rows.slice(0, 20);
        const items = await Promise.all(page.map(async (g) => {
          let title = "", message = "";
          try { title = await decrypt(K, g.title_enc); message = await decrypt(K, g.message_enc); } catch { /* unreadable: shown blank */ }
          return { id: g.id, kind: g.kind, design: g.design, category: g.category, delivery: g.delivery, status: g.status, createdAt: g.created_at, title, preview: message.slice(0, 90) };
        }));
        return json({ items, next: rows.length > 20 ? off + 20 : null });
      }

      if ((m = p.match(/^\/api\/owner\/gifts\/(g_[A-Za-z0-9_-]{10,60})$/))) {
        const g = await env.DB.prepare(`SELECT ${COLS} FROM gifts WHERE id = ?`).bind(m[1]).first<OwnerRow>();
        if (!g) throw new HttpError(404, "That gift doesn't exist.");
        if (method === "GET") return json(await detail(g));
        if (method === "PATCH") {
          const b = await readJson(req, 65_536);
          const cur = await detail(g);
          const ultimate = g.kind === "ultimate";
          const title = b.title === undefined ? cur.title : str(b.title, 60, "Title");
          const message = b.message === undefined ? cur.message : str(b.message, 1500, "Message", !ultimate);
          const hint = b.hint === undefined ? cur.hint : str(b.hint, 120, "Hint");
          const category = b.category === undefined ? g.category : str(b.category, 40, "Category", true);
          const design = b.design === undefined ? g.design : str(b.design, 40, "Design", true);
          if (!CATEGORIES.includes(category)) throw bad("Pick a category.");
          if (!DESIGNS.includes(design)) throw bad("Pick a gift design.");
          let pagesEnc = g.pages_enc;
          if (ultimate && (b.pages !== undefined || b.endTitle !== undefined || b.endText !== undefined)) {
            const sp = await readPages(g);
            if (!sp) throw bad("This gift's pages can't be read.");
            if (b.pages !== undefined) {
              if (!Array.isArray(b.pages) || b.pages.length !== sp.pages.length) throw bad("Send the text of every page (pages can't be added or removed here).");
              b.pages.forEach((t: unknown, i: number) => {
                const text = str(t, MAX_BIG_TEXT, `Page ${i + 1} text`);
                if (!text && (!Array.isArray(sp.pages[i].m) || sp.pages[i].m.length === 0)) throw bad(`Page ${i + 1} is empty.`);
                sp.pages[i].t = text;
              });
            }
            if (b.endTitle !== undefined || b.endText !== undefined) {
              const e = sp.end ?? { t: "", x: "", c: 3 };
              sp.end = { t: b.endTitle === undefined ? e.t : str(b.endTitle, 60, "Last page title"), x: b.endText === undefined ? e.x : str(b.endText, 200, "Last page words"), c: e.c };
            }
            pagesEnc = await encrypt(K, JSON.stringify({ v: 2, pages: sp.pages, cover: sp.cover ?? { c: 0 }, end: sp.end ?? { t: "", x: "", c: 3 } }));
          }
          const intro = b.intro === undefined ? g.intro : b.intro === "christmas" ? "christmas" : "";
          await env.DB.prepare("UPDATE gifts SET intro=? WHERE id=?").bind(intro, g.id).run();
          const token = randomToken("r", 24);
          await env.DB.prepare("INSERT INTO gift_links(h,gift_id) VALUES(?,?)").bind(await hmacHex(env.SESSION_SECRET, "access:" + token), g.id).run();
          await env.DB.prepare("UPDATE gifts SET title_enc=?, message_enc=?, hint_enc=?, category=?, design=?, pages_enc=? WHERE id=?")
            .bind(await encrypt(K, title), await encrypt(K, message), await encrypt(K, hint), category, design, pagesEnc, g.id).run();
          const fresh = await env.DB.prepare(`SELECT ${COLS} FROM gifts WHERE id = ?`).bind(g.id).first<OwnerRow>();
          return json({ ...(await detail(fresh as OwnerRow)), newPath: `/gift/${token}` });
        }
      }
      throw new HttpError(404, "Not found.");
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
