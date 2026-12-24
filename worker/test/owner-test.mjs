// Owner account: password + emailed code, 404 for everyone else, and editing any gift. Runs against the same fake D1 as api-test.mjs.
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { handleApi } from "./lib/api.ts";
import { encrypt } from "./lib/crypto.ts";
import { SCHEMA } from "./schema.ts";
const sql = new DatabaseSync(":memory:");
const norm = (v) => v === undefined ? null : v;
function stmt(q) { let args = []; const s = { bind: (...a) => { args = a.map(norm); return s; },
  first: async () => sql.prepare(q).get(...args) ?? null, all: async () => ({ results: sql.prepare(q).all(...args) }),
  run: async () => { sql.prepare(q).run(...args); return {}; }, _run: () => sql.prepare(q).all(...args) }; return s; }
const DB = { prepare: stmt, batch: async (list) => { sql.exec("BEGIN"); try { for (const s of list) await s._run(); sql.exec("COMMIT"); } catch (e) { sql.exec("ROLLBACK"); throw e; } return []; } };
const K = "k".repeat(32);
const env = { DB, APP_ENCRYPTION_KEY: K, SEARCH_HMAC_KEY: "s".repeat(32), SESSION_SECRET: "x".repeat(32),
  OWNER_USERNAME: "itsyocarl67", OWNER_PASSWORD: "itsyocarl67", OWNER_EMAIL: "owner@example.test", RESEND_API_KEY: "re_test" };

// A fake Resend: remembers the last email so the test can read the code.
let mails = [], mailOk = true;
globalThis.fetch = async (url, init) => {
  assert.equal(url, "https://api.resend.com/emails");
  assert.equal(init.headers.authorization, "Bearer re_test");
  const b = JSON.parse(init.body); mails.push(b);
  return new Response("{}", { status: mailOk ? 200 : 500 });
};
const codeOf = () => mails[mails.length - 1].text.match(/code is (\d{6})/)[1];

let n = 0;
const call = async (method, path, body, ck = "", e = env) => {
  const r = await handleApi(new Request("https://t.test" + path, { method, headers: { "content-type": "application/json", "cf-connecting-ip": "9.9.9." + (n++ % 200), ...(ck ? { cookie: ck } : {}) }, body: body ? JSON.stringify(body) : undefined }), e);
  const sc = r.headers.get("set-cookie");
  return { s: r.status, b: await r.json(), ck: sc ? sc.split(";")[0] : "", sc };
};

// the owner's username can't be registered by someone else
let r = await call("POST", "/api/auth/register", { username: "itsyocarl67", displayName: "Not The Owner", password: "supersecret123", age: true });
assert.equal(r.s, 409);

// wrong password: same answer as any account, no code mailed
r = await call("POST", "/api/auth/login", { username: "itsyocarl67", password: "nope-nope-nope" });
assert.equal(r.s, 401); assert.equal(r.b.needCode, undefined); assert.equal(mails.length, 0);

// right password: a code is mailed, the browser never learns the address, and no session exists yet
r = await call("POST", "/api/auth/login", { username: "ItsYoCarl67", password: "itsyocarl67" });
assert.equal(r.s, 200); assert.equal(r.b.needCode, true); assert.ok(r.b.ticket); assert.equal(r.sc, null);
assert.ok(!JSON.stringify(r).includes("example.test"));
assert.equal(mails.length, 1); assert.deepEqual(mails[0].to, ["owner@example.test"]);
let ticket = r.b.ticket, code = codeOf();
assert.equal((await call("GET", "/api/me")).b.user, null);

// a wrong code fails; the right code opens a session that is the owner's
r = await call("POST", "/api/auth/owner/verify", { ticket, code: code === "000000" ? "000001" : "000000" }); assert.equal(r.s, 401);
r = await call("POST", "/api/auth/owner/verify", { ticket: "ot_made-up", code }); assert.equal(r.s, 401);
r = await call("POST", "/api/auth/owner/verify", { ticket, code }); assert.equal(r.s, 200); assert.ok(r.ck.startsWith("psst_session="));
const owner = r.ck;
assert.match(r.sc, /Max-Age=43200/); // 12 hours, not 30 days
r = await call("GET", "/api/me", null, owner); assert.equal(r.b.user.username, "itsyocarl67"); assert.equal(r.b.user.isOwner, true);
assert.equal((await call("POST", "/api/auth/owner/verify", { ticket, code }, "")).s, 401); // a code works once
assert.equal((await call("DELETE", "/api/me", { confirm: "DELETE" }, owner)).s, 403);
// the owner account can't be taken over with a recovery code or a password reset
assert.equal((await call("POST", "/api/auth/recover", { username: "itsyocarl67", code: "AAAA-AAAA-AAAA-AAAA", password: "brand-new-password" })).s, 401);

// five wrong tries burn the code, even if the sixth is right
r = await call("POST", "/api/auth/login", { username: "itsyocarl67", password: "itsyocarl67" }); ticket = r.b.ticket; code = codeOf();
const wrong = code === "123456" ? "654321" : "123456";
for (let i = 0; i < 5; i++) assert.equal((await call("POST", "/api/auth/owner/verify", { ticket, code: wrong })).s, 401);
assert.equal((await call("POST", "/api/auth/owner/verify", { ticket, code })).s, 401);

// an email that can't be sent: an error, and no half-made login left behind
mailOk = false; const before = sql.prepare("SELECT COUNT(*) AS c FROM owner_otp").get().c;
r = await call("POST", "/api/auth/login", { username: "itsyocarl67", password: "itsyocarl67" });
assert.equal(r.s, 502); assert.equal(sql.prepare("SELECT COUNT(*) AS c FROM owner_otp").get().c, before); mailOk = true;

// with an owner secret missing the owner login doesn't exist at all
const off = { ...env, RESEND_API_KEY: "" };
r = await call("POST", "/api/auth/login", { username: "itsyocarl67", password: "itsyocarl67" }, "", off);
assert.equal(r.s, 503); assert.match(r.b.error, /Missing: RESEND_API_KEY\./); assert.ok(!r.b.error.includes("example.test")); // says what is missing, never a value
assert.equal((await call("POST", "/api/auth/login", { username: "nobodyhere01", password: "itsyocarl67" }, "", off)).s, 401); // other usernames are unaffected
assert.equal((await call("GET", "/api/owner/gifts", null, owner, off)).s, 404);

// everyone else gets "not found" for the owner pages
r = await call("POST", "/api/auth/register", { username: "plainuser01", displayName: "Plain User 1", password: "supersecret123", age: true });
const plain = r.ck;
assert.equal((await call("GET", "/api/owner/gifts")).s, 404);
assert.equal((await call("GET", "/api/owner/gifts", null, plain)).s, 404);
assert.equal((await call("PATCH", "/api/owner/gifts/g_aaaaaaaaaaaaaaaa", { title: "x" }, plain)).s, 404);
assert.equal((await call("GET", "/api/me", null, plain)).b.user.isOwner, false);

// the owner edits a gift sent by someone else
r = await call("POST", "/api/gifts", { name: "Maria Santos", message: "You are great", title: "Hi", hint: "class", design: "pink-box", category: "Just Because", delivery: "link", agree: true }, plain);
assert.equal(r.s, 201); const rRef = r.b.recipientPath.split("/")[2];
r = await call("GET", "/api/owner/gifts", null, owner); assert.equal(r.s, 200); assert.equal(r.b.items.length, 1);
assert.equal(r.b.items[0].title, "Hi"); const gid = r.b.items[0].id;
r = await call("GET", "/api/owner/gifts/" + gid, null, owner); assert.equal(r.b.message, "You are great"); assert.equal(r.b.pages, null);
r = await call("PATCH", "/api/owner/gifts/" + gid, { message: "You are the best", title: "Hello", category: "Friendship" }, owner);
assert.equal(r.s, 200); assert.equal(r.b.message, "You are the best"); assert.equal(r.b.hint, "class"); assert.equal(r.b.category, "Friendship");
assert.equal((await call("PATCH", "/api/owner/gifts/" + gid, { category: "Nonsense" }, owner)).s, 400);
assert.equal((await call("PATCH", "/api/owner/gifts/" + gid, { message: "" }, owner)).s, 400); // a card needs its message
r = await call("POST", `/api/ref/${rRef}/open`); assert.equal(r.b.message, "You are the best"); assert.equal(r.b.title, "Hello");

// an Ultimate Gift: the words of its pages and its last page can be edited, the files stay
const pages = { v: 2, pages: [{ t: "first", c: 0, l: "classic", m: [{ id: "m_aaaaaaaaaaaa", k: "image", mime: "image/jpeg", size: 10, chunks: 1 }] }, { t: "second", c: 1, l: "classic", m: [] }], cover: { c: 0 }, end: { t: "The end", x: "bye", c: 3 } };
sql.prepare("INSERT INTO gifts(id,sender_id,recipient_user_id,access_hash,sender_hash,claim_hash,design,category,delivery,searchable,meta_enc,title_enc,message_enc,hint_enc,created_at,pw_type_enc,pw_hint_enc,pw_hash,pw_salt,kind,pages_enc) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
  .run("g_ultimate000000001", null, null, "ah", "sh", null, "pink-box", "Just Because", "link", 0, await encrypt(K, "{}"), await encrypt(K, "Big"), await encrypt(K, "Hello"), await encrypt(K, ""), Date.now() + 1000, "", "", "", "", "ultimate", await encrypt(K, JSON.stringify(pages)));
r = await call("GET", "/api/owner/gifts/g_ultimate000000001", null, owner);
assert.deepEqual(r.b.pages, [{ text: "first", files: 1 }, { text: "second", files: 0 }]); assert.deepEqual(r.b.end, { title: "The end", text: "bye" });
r = await call("PATCH", "/api/owner/gifts/g_ultimate000000001", { pages: ["first, fixed", "second, fixed"], endText: "love you" }, owner);
assert.equal(r.s, 200); assert.deepEqual(r.b.pages, [{ text: "first, fixed", files: 1 }, { text: "second, fixed", files: 0 }]); assert.deepEqual(r.b.end, { title: "The end", text: "love you" });
assert.equal((await call("PATCH", "/api/owner/gifts/g_ultimate000000001", { pages: ["only one"] }, owner)).s, 400); // can't add or drop pages
assert.equal((await call("PATCH", "/api/owner/gifts/g_ultimate000000001", { pages: ["ok", ""] }, owner)).s, 400); // a page with no words and no files is empty
assert.equal((await call("PATCH", "/api/owner/gifts/g_ultimate000000001", { pages: ["", "ok"] }, owner)).s, 200); // a photo-only page is fine
assert.equal((await call("GET", "/api/owner/gifts/g_nothere00000000", null, owner)).s, 404);
r = await call("GET", "/api/owner/gifts", null, owner); assert.equal(r.b.items.length, 2); assert.equal(r.b.next, null);

// logging out ends the owner session
await call("POST", "/api/auth/logout", {}, owner);
assert.equal((await call("GET", "/api/owner/gifts", null, owner)).s, 404);
// the setup check answers yes/no only, and pasted secrets with stray spaces still work
r = await call("GET", "/api/auth/owner/status", null, "", { ...env, RESEND_API_KEY: "" });
assert.equal(r.s, 200); assert.equal(r.b.RESEND_API_KEY, false); assert.equal(r.b.ready, false);
assert.ok(!/example\.test|itsyocarl67|re_test/.test(JSON.stringify(r.b)));
r = await call("POST", "/api/auth/login", { username: "itsyocarl67", password: "itsyocarl67" }, "", { ...env, OWNER_PASSWORD: "itsyocarl67\n" });
assert.equal(r.s, 200); assert.equal(r.b.needCode, true);
console.log("owner tests passed");
