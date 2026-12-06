import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { handleApi } from "./lib/api.ts";
import { SCHEMA } from "./schema.ts";
import { hmacHex } from "./lib/crypto.ts";
const sql = new DatabaseSync(":memory:");
const norm = (v) => v === undefined ? null : v;
function stmt(q) { let args = []; const s = { bind: (...a) => { args = a.map(norm); return s; },
  first: async () => sql.prepare(q).get(...args) ?? null, all: async () => ({ results: sql.prepare(q).all(...args) }),
  run: async () => { sql.prepare(q).run(...args); return {}; }, _run: () => sql.prepare(q).all(...args) }; return s; }
const DB = { prepare: stmt, batch: async (list) => { sql.exec("BEGIN"); try { for (const s of list) await s._run(); sql.exec("COMMIT"); } catch (e) { sql.exec("ROLLBACK"); throw e; } return []; } };
const env = { DB, APP_ENCRYPTION_KEY: "k".repeat(32), SEARCH_HMAC_KEY: "s".repeat(32), SESSION_SECRET: "x".repeat(32), ADMIN_ACCESS_SECRET: "a".repeat(32) };
let cookie = "";
const call = async (method, path, body, ck = cookie, ip = "") => {
  const r = await handleApi(new Request("https://t.test" + path, { method, headers: { "content-type": "application/json", ...(ck ? { cookie: ck } : {}), ...(ip ? { "cf-connecting-ip": ip } : {}) }, body: body ? JSON.stringify(body) : undefined }), env);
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
// ---------- search v2: names, partial words, filters, privacy ----------
const savedCookie = cookie; cookie = "";
let ipn = 0; const nextIp = () => `10.0.0.${++ipn}`; // each search gets its own IP so rate limits don't interfere
const find = (qs, ip = nextIp()) => call("GET", "/api/search?" + qs, null, "", ip);
const SECRET_BITS = ["madrid", "john", "facebook", "instagram", "tiktok", "carl.madrid", "carl_j", "mad.tok", "Hello Carl", "photography"];
const carl = await call("POST", "/api/gifts", { name: "Carl John Madrid", message: "Hello Carl, this is my secret", title: "T", hint: "H", hobbies: "photography, hiking", description: "", design: "heart-envelope", category: "Secret Crush", delivery: "search", agree: true,
  facebook: "https://facebook.com/carl.madrid", instagram: "https://instagram.com/carl_j", tiktok: "https://tiktok.com/@mad.tok" });
assert.equal(carl.s, 201, JSON.stringify(carl.b));
const jose = await call("POST", "/api/gifts", { name: "José  Peña", message: "m", design: "pink-box", category: "Friendship", delivery: "search", hobbies: "Painting", agree: true });
assert.equal(jose.s, 201, JSON.stringify(jose.b));
// whole words match on their own, in any order, case-insensitively
for (const q of ["carl", "CARL", "john", "madrid", "Carl John", "madrid carl", "Carl John Madrid", "  carl    john  ", "Carl J"]) {
  r = await find("q=" + encodeURIComponent(q)); assert.equal(r.s, 200, q); assert.equal(r.b.results.length, 1, `"${q}" should find the gift`); assert.deepEqual(r.b.results[0], { design: "heart-envelope" }); assert.equal(r.b.count, 1);
}
// partial words (3+ letters) are prefixes
for (const q of ["car", "mad", "madri", "Car Joh", "joh mad"]) { r = await find("q=" + q); assert.equal(r.s, 200, q); assert.equal(r.b.results.length, 1, `"${q}" should find the gift`); }
// not substrings, not unknown words, every word must match
for (const q of ["arl", "carlos", "madridd", "carl zzz", "zzz"]) { r = await find("q=" + q); assert.equal(r.s, 200, q); assert.equal(r.b.results.length, 0, `"${q}" should not find the gift`); }
// too short or empty -> 400
for (const q of ["ca", "c", "", "  ", "a b", "!!"]) assert.equal((await find("q=" + encodeURIComponent(q))).s, 400, `"${q}" should be rejected`);
assert.equal((await find("q=" + "a".repeat(31))).s, 400);
assert.equal((await find("q=carl+john+madrid+anna+bobby+cyde")).s, 400); // more than 5 words
// accents and punctuation are ignored, both ways
for (const q of ["jose", "JOSÉ", "pena", "Peña", "jos", "josé-peña"]) { r = await find("q=" + encodeURIComponent(q)); assert.equal(r.b.results.length, 1, q); assert.equal(r.b.results[0].design, "pink-box"); }
r = await find("q=" + encodeURIComponent("cárl")); assert.equal(r.b.results.length, 1);
// filters narrow, but never replace the name/keyword search
assert.equal((await find("q=carl&category=" + encodeURIComponent("Secret Crush"))).b.results.length, 1);
assert.equal((await find("q=carl&category=Friendship")).b.results.length, 0);
assert.equal((await find("q=carl&design=heart-envelope")).b.results.length, 1);
assert.equal((await find("q=carl&design=pink-box")).b.results.length, 0);
assert.equal((await find("q=carl&topic=photo")).b.results.length, 1);   // sender's hobby, partial
assert.equal((await find("q=carl&topic=hiking")).b.results.length, 1);
assert.equal((await find("q=carl&topic=painting")).b.results.length, 0);
assert.equal((await find("q=carl&topic=john")).b.results.length, 0);    // topic only matches sender keywords, not the recipient's name
assert.equal((await find("q=photography")).b.results.length, 1);        // keywords are searchable on their own too
assert.equal((await find("q=carl&category=Nope")).s, 400);
assert.equal((await find("q=carl&design=Nope")).s, 400);
assert.equal((await find("category=" + encodeURIComponent("Secret Crush"))).s, 400); // can't browse by filter alone
assert.equal((await find("topic=photography")).s, 400);
// social links never appear, can't be searched, and filters for them don't exist
const everything = [];
for (const qs of ["q=carl", "q=car&topic=photo", "q=carl&category=" + encodeURIComponent("Secret Crush"), "q=jose", "q=zzz", "q=ca", "q=carl&facebook=carl.madrid", "q=carl&instagram=carl_j&tiktok=x"]) { r = await find(qs); everything.push(JSON.stringify(r.b)); }
for (const out of everything) for (const bit of SECRET_BITS) assert.ok(!out.toLowerCase().includes(bit.toLowerCase()), `search output leaked "${bit}": ${out}`);
for (const qs of ["q=facebook", "q=instagram", "q=tiktok", "q=https", "q=www"]) assert.equal((await find(qs)).b.results.length, 0, qs); // social links are not indexed at all
assert.equal((await find("q=carl_j")).b.results.length, 1); // only because "carl" is the recipient's name
assert.equal((await find("q=carl&facebook=nobody")).b.results.length, 1); // unknown params are ignored, not filters
for (const k of Object.keys((await find("q=carl")).b)) assert.ok(["results", "count"].includes(k)); // no totals, cursors, ids
// nothing readable in the index
const terms = sql.prepare("SELECT h,kind,src FROM gift_terms").all();
assert.ok(terms.length > 20 && terms.every((t) => /^[0-9a-f]{64}$/.test(t.h) && ["w", "p"].includes(t.kind) && ["n", "k"].includes(t.src)));
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM gift_keywords").get().n, 0); // v1 table is no longer written
// at most 10 results, newest first, no matter how many match
for (let i = 0; i < 12; i++) assert.equal((await call("POST", "/api/gifts", { name: `Zed${i} Many`, message: "m", design: "pink-box", category: "Friendship", delivery: "search", agree: true }, "", nextIp())).s, 201);
r = await find("q=many"); assert.equal(r.b.results.length, 10); assert.equal(r.b.count, 10); assert.ok(!("total" in r.b) && !("next" in r.b));
// blocked and closed gifts never appear
const sRefC = carl.b.senderPath.split("/")[2], rRefC = carl.b.recipientPath.split("/")[2];
const sRefJ = jose.b.senderPath.split("/")[2], rRefJ = jose.b.recipientPath.split("/")[2];
assert.equal((await find("q=jose")).b.results.length, 1);
assert.equal((await call("POST", `/api/ref/${sRefJ}/end`, null, "", nextIp())).s, 200);            // sender closes the conversation
for (const q of ["jose", "jos", "pena", "painting"]) assert.equal((await find("q=" + q)).b.results.length, 0, `closed gift found by ${q}`);
assert.equal((await find("q=carl")).b.results.length, 1);
assert.equal((await call("POST", `/api/ref/${rRefC}/block`, null, "", nextIp())).s, 200);          // recipient blocks
for (const q of ["carl", "car", "madrid", "carl&topic=photo", "photography"]) assert.equal((await find("q=" + q)).b.results.length, 0, `blocked gift found by ${q}`);
await call("POST", `/api/ref/${sRefC}/end`, null, "", nextIp());
// `blocked` alone (without closed/searchable changes) also hides a gift
await call("POST", "/api/gifts", { name: "Hidden Hank", message: "m", design: "pink-box", category: "Friendship", delivery: "search", agree: true }, "", nextIp());
assert.equal((await find("q=hank")).b.results.length, 1);
sql.exec("UPDATE gifts SET blocked = 1 WHERE category = 'Friendship' AND searchable = 1 AND closed = 0");
assert.equal((await find("q=hank")).b.results.length, 0);
// rate limits: partial-match queries are stricter than whole-word ones
const rip = "7.7.7.7";
await call("POST", "/api/gifts", { name: "Rate Limited Rita", message: "m", design: "pink-box", category: "Birthday Surprise", delivery: "search", agree: true }, "", nextIp());
const codes = []; for (let i = 0; i < 14; i++) codes.push((await find("q=rit", rip)).s);
assert.equal(codes[0], 200); assert.ok(codes.includes(429), "partial queries should be limited: " + codes.join());
assert.ok(codes.filter((c) => c === 200).length <= 10, "at most 10 partial queries per minute: " + codes.join());
assert.equal((await find("q=rita", rip)).s, 200); // a whole-word query from the same IP is not charged to the partial bucket
// gifts indexed before the migration (whole-word hashes only) are still found, and by whole word only
const legacy = await call("POST", "/api/gifts", { name: "Legacy", message: "m", design: "purple-box", category: "Friendship", delivery: "link", agree: true }, "", nextIp());
sql.exec(`UPDATE gifts SET searchable = 1 WHERE id = '${legacy.b.id}'`);
sql.prepare("INSERT INTO gift_keywords(gift_id,h) VALUES(?,?)").run(legacy.b.id, await hmacHex(env.SEARCH_HMAC_KEY, "oldschool"));
for (const st of SCHEMA) sql.exec(st); // what the Worker runs on its first request after deploying the migration
assert.equal((await find("q=oldschool")).b.results.length, 1);
assert.equal((await find("q=oldsch")).b.results.length, 0);
cookie = savedCookie;
// CSRF: foreign origin
const x = await handleApi(new Request("https://t.test/api/auth/logout", { method: "POST", headers: { origin: "https://evil.test", "content-type": "application/json" }, body: "{}" }), env); assert.equal(x.status, 403);
// delete account
r = await call("DELETE", "/api/me", { confirm: "DELETE" }); assert.equal(r.s, 200); assert.equal((await call("GET", "/api/me")).b.user, null);
// ciphertext really is in the db
const row = sql.prepare("SELECT message_enc FROM gifts LIMIT 1").get(); assert.match(row.message_enc, /^v1\./); assert.ok(!row.message_enc.includes("great"));
console.log("API OK");
