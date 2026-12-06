import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { handleApi } from "./lib/api.ts";
const sql = new DatabaseSync(":memory:");
const norm = (v) => v === undefined ? null : v;
function stmt(q) { let args = []; const s = { bind: (...a) => { args = a.map(norm); return s; },
  first: async () => sql.prepare(q).get(...args) ?? null, all: async () => ({ results: sql.prepare(q).all(...args) }),
  run: async () => { sql.prepare(q).run(...args); return {}; }, _run: () => sql.prepare(q).all(...args) }; return s; }
const DB = { prepare: stmt, batch: async (list) => { sql.exec("BEGIN"); try { for (const s of list) await s._run(); sql.exec("COMMIT"); } catch (e) { sql.exec("ROLLBACK"); throw e; } return []; } };
const env = { DB, APP_ENCRYPTION_KEY: "k".repeat(32), SEARCH_HMAC_KEY: "s".repeat(32), SESSION_SECRET: "x".repeat(32), ADMIN_ACCESS_SECRET: "a".repeat(32) };
let cookie = "";
const call = async (method, path, body, ck = cookie) => {
  const r = await handleApi(new Request("https://t.test" + path, { method, headers: { "content-type": "application/json", ...(ck ? { cookie: ck } : {}) }, body: body ? JSON.stringify(body) : undefined }), env);
  const sc = r.headers.get("set-cookie"); if (sc && ck === cookie) cookie = sc.split(";")[0];
  return { s: r.status, b: await r.json() };
};
// register
let r = await call("POST", "/api/auth/register", { username: "mia_1", displayName: "Mia", password: "supersecret123", age: true, facebook: "", instagram: "https://instagram.com/mia", tiktok: "" });
assert.equal(r.s, 201); assert.match(r.b.recoveryCode, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
assert.equal((await call("POST", "/api/auth/register", { username: "MIA_1", displayName: "x", password: "supersecret123", age: true }, "")).s, 409);
assert.equal((await call("POST", "/api/auth/register", { username: "bad name", displayName: "x", password: "supersecret123", age: true }, "")).s, 400);
r = await call("GET", "/api/me"); assert.equal(r.b.user.username, "mia_1"); assert.equal(r.b.user.instagram, "https://instagram.com/mia");
const miaCookie = cookie;
// guest sends searchable gift
cookie = "";
r = await call("POST", "/api/gifts", { name: "Maria Santos", message: "You are great", title: "Hi", hint: "class", hobbies: "music", description: "BSIT", design: "pink-box", category: "Just Because", delivery: "search", agree: true });
assert.equal(r.s, 201, JSON.stringify(r.b)); const g = r.b; assert.match(g.claimCode, /^PSST-/); assert.ok(g.recipientPath.startsWith("/gift/r_"));
const rRef = g.recipientPath.split("/")[2], sRef = g.senderPath.split("/")[2];
// search & claim
r = await call("GET", "/api/search?q=bsit"); assert.equal(r.b.results.length, 1); assert.deepEqual(Object.keys(r.b.results[0]), ["design"]);
assert.equal((await call("GET", "/api/search?q=zzzz")).b.results.length, 0);
assert.equal((await call("GET", "/api/search?q=ab")).s, 400);
assert.equal((await call("POST", "/api/claim", { code: "PSST-NOPE" })).s, 404);
r = await call("POST", "/api/claim", { code: g.claimCode.toLowerCase() }); assert.equal(r.s, 200);
const cRef = r.b.ref;
// open (via claim ref and via link)
r = await call("POST", `/api/ref/${cRef}/open`); assert.equal(r.b.message, "You are great");
assert.equal((await call("POST", `/api/ref/${sRef}/open`)).s, 403);
assert.equal((await call("GET", `/api/ref/r_bogus/meta`)).s, 404);
assert.equal((await call("POST", `/api/ref/${rRef}/messages`, { text: "thanks!" })).s, 201);
assert.equal((await call("POST", `/api/ref/${rRef}/messages`, { text: "my guess", kind: "guess" })).s, 201);
assert.equal((await call("POST", `/api/ref/${sRef}/messages`, { text: "hi back" })).s, 201);
assert.equal((await call("POST", `/api/ref/${sRef}/messages`, { text: "x", kind: "guess" })).s, 400);
r = await call("GET", `/api/ref/${sRef}/thread`); assert.equal(r.b.messages.length, 3); assert.equal(r.b.messages[2].from, "me"); assert.equal(r.b.messages[0].from, "them"); assert.equal(r.b.partner, "To Maria Santos");
const mid = r.b.messages[0].id;
assert.equal((await call("POST", `/api/ref/${sRef}/messages/${mid}/delete`)).s, 200); // sender can't delete recipient's msg
r = await call("GET", `/api/ref/${rRef}/thread`); assert.equal(r.b.messages[0].deleted, false);
await call("POST", `/api/ref/${rRef}/messages/${mid}/delete`); r = await call("GET", `/api/ref/${rRef}/thread`); assert.equal(r.b.messages[0].deleted, true); assert.equal(r.b.messages[0].text, "");
assert.equal((await call("POST", `/api/ref/${rRef}/report`, { reason: "Other" })).s, 201);
assert.equal((await call("POST", `/api/ref/${rRef}/report`, { reason: "nope" })).s, 400);
r = await call("GET", "/api/admin/reports", null, ""); assert.equal(r.s, 404);
const ar = await handleApi(new Request("https://t.test/api/admin/reports", { headers: { authorization: "Bearer " + "a".repeat(32) } }), env); const ab = await ar.json(); assert.equal(ab.reports.length, 1); assert.equal(ab.reports[0].message, "You are great");
await call("POST", `/api/ref/${rRef}/block`); assert.equal((await call("POST", `/api/ref/${sRef}/messages`, { text: "again" })).s, 409);
assert.equal((await call("GET", "/api/search?q=bsit")).b.results.length, 0); // blocked gifts leave search
// deliver to user + dashboard
cookie = "";
r = await call("POST", "/api/gifts", { name: "Mia", message: "for mia", design: "heart-envelope", category: "Friendship", delivery: "user", username: "MIA_1", agree: true }); assert.equal(r.s, 201); assert.equal(r.b.recipientPath, null);
assert.equal((await call("POST", "/api/gifts", { name: "x", message: "m", design: "pink-box", category: "Friendship", delivery: "user", username: "nobody", agree: true })).s, 400);
assert.equal((await call("POST", "/api/gifts", { name: "x", message: "m", design: "bad", category: "Friendship", delivery: "link", agree: true })).s, 400);
assert.equal((await call("POST", "/api/gifts", { name: "x", message: "m", design: "pink-box", category: "Friendship", delivery: "link", agree: false })).s, 400);
assert.equal((await call("GET", "/api/inbox")).s, 401);
cookie = miaCookie;
r = await call("GET", "/api/inbox"); assert.equal(r.b.items.length, 1); assert.equal(r.b.items[0].title, "A Mystery Gift"); assert.ok(r.b.items[0].unread);
const gid = r.b.items[0].id;
r = await call("POST", `/api/ref/${gid}/open`); assert.equal(r.b.message, "for mia");
assert.equal((await call("POST", `/api/ref/${gid}/messages`, { text: "thanks sender" })).s, 201);
assert.equal((await call("GET", "/api/inbox")).b.items[0].title, "Friendship");
assert.equal((await call("GET", "/api/chats")).b.items.length, 1);
// sent list for a logged-in sender
r = await call("POST", "/api/gifts", { name: "Bob", message: "hello bob", design: "rose-letter", category: "Appreciation", delivery: "link", agree: true }); assert.equal(r.s, 201);
r = await call("GET", "/api/sent"); assert.equal(r.b.items.length, 1); assert.equal(r.b.items[0].to, "Bob");
// other users can't read by id
cookie = ""; assert.equal((await call("GET", `/api/ref/${gid}/meta`)).s, 404);
// login / logout / wrong password / recovery
assert.equal((await call("POST", "/api/auth/login", { username: "mia_1", password: "wrongwrongwrong" })).s, 401);
assert.equal((await call("POST", "/api/auth/login", { username: "mia_1", password: "supersecret123" })).s, 200);
const code0 = (await call("POST", "/api/auth/recover", { username: "mia_1", code: "AAAA-AAAA-AAAA-AAAA", password: "newpassword123" })); assert.equal(code0.s, 401);
// CSRF: foreign origin
const x = await handleApi(new Request("https://t.test/api/auth/logout", { method: "POST", headers: { origin: "https://evil.test", "content-type": "application/json" }, body: "{}" }), env); assert.equal(x.status, 403);
// delete account
r = await call("DELETE", "/api/me", { confirm: "DELETE" }); assert.equal(r.s, 200); assert.equal((await call("GET", "/api/me")).b.user, null);
// ciphertext really is in the db
const row = sql.prepare("SELECT message_enc FROM gifts LIMIT 1").get(); assert.match(row.message_enc, /^v1\./); assert.ok(!row.message_enc.includes("great"));
console.log("API OK");
