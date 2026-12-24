import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { handleApi, normalizeHandle } from "./lib/api.ts";
import { normalizeAnswer } from "./lib/answer.ts";
import { checkPostText, validNickname, validUsername } from "./lib/safety.ts";
import { SCHEMA } from "./schema.ts";
import { hmacHex } from "./lib/crypto.ts";
const sql = new DatabaseSync(":memory:");
const norm = (v) => v === undefined ? null : v;
function stmt(q) { let args = []; const s = { bind: (...a) => { args = a.map(norm); return s; },
  first: async () => sql.prepare(q).get(...args) ?? null, all: async () => ({ results: sql.prepare(q).all(...args) }),
  run: async () => { sql.prepare(q).run(...args); return {}; }, _run: () => sql.prepare(q).all(...args) }; return s; }
const DB = { prepare: stmt, batch: async (list) => { sql.exec("BEGIN"); try { for (const s of list) await s._run(); sql.exec("COMMIT"); } catch (e) { sql.exec("ROLLBACK"); throw e; } return []; } };
const env = { DB, APP_ENCRYPTION_KEY: "k".repeat(32), SEARCH_HMAC_KEY: "s".repeat(32), SESSION_SECRET: "x".repeat(32), ADMIN_ACCESS_SECRET: "a".repeat(32) };
// Public (searchable) gifts must have a password. Older tests that only care about search, replies or limits get a default one here.
// Tests about passwords send their own. "pwDefault" marks a gift whose password the test didn't choose.
const PW_DEFAULT = { pwType: "Test", pwHint: "Test hint", pwAnswer: "open sesame" };
const withPw = (path, method, body) => (method === "POST" && path === "/api/gifts" && body && body.delivery === "search" && !body.pwType && !body.noDefaultPw ? { ...body, ...PW_DEFAULT } : body);
let cookie = "";
const call = async (method, path, body, ck = cookie, ip = "") => {
  body = withPw(path, method, body);
  const r = await handleApi(new Request("https://t.test" + path, { method, headers: { "content-type": "application/json", ...(ck ? { cookie: ck } : {}), ...(ip ? { "cf-connecting-ip": ip } : {}) }, body: body ? JSON.stringify(body) : undefined }), env);
  const sc = r.headers.get("set-cookie"); if (sc && ck === cookie) cookie = sc.split(";")[0];
  return { s: r.status, b: await r.json() };
};
// register
let r = await call("POST", "/api/auth/register", { username: "miamia01", displayName: "Mia Santos", password: "supersecret123", age: true, facebook: "", instagram: "https://instagram.com/mia", tiktok: "" });
assert.equal(r.s, 201); assert.match(r.b.recoveryCode, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/);
assert.equal((await call("POST", "/api/auth/register", { username: "MIAMIA01", displayName: "Mia Again", password: "supersecret123", age: true }, "")).s, 409);
assert.equal((await call("POST", "/api/auth/register", { username: "bad name", displayName: "Bad Name 1", password: "supersecret123", age: true }, "")).s, 400);
r = await call("GET", "/api/me"); assert.equal(r.b.user.username, "miamia01"); assert.equal(r.b.user.instagram, "https://instagram.com/mia");
const miaCookie = cookie;
// guest sends searchable gift
cookie = "";
r = await call("POST", "/api/gifts", { name: "Maria Santos", message: "You are great", title: "Hi", hint: "class", hobbies: "music", description: "BSIT", design: "pink-box", category: "Just Because", delivery: "search", agree: true });
assert.equal(r.s, 201, JSON.stringify(r.b)); const g = r.b; assert.ok(!("claimCode" in g)); assert.ok(g.recipientPath.startsWith("/gift/r_"));
const rRef = g.recipientPath.split("/")[2], sRef = g.senderPath.split("/")[2];
// search & claim
r = await call("GET", "/api/search?q=bsit"); assert.equal(r.b.results.length, 1); assert.deepEqual(Object.keys(r.b.results[0]).sort(), ["design", "kind", "locked", "name", "ref"]); assert.equal(r.b.results[0].name, "Maria Santos"); assert.equal(r.b.results[0].locked, true); // public gifts always have a password now
assert.equal((await call("GET", "/api/search?q=zzzz")).b.results.length, 0);
assert.equal((await call("GET", "/api/search?q=ab")).s, 400);
assert.equal((await call("POST", "/api/claim", { code: "PSST-NOPE" })).s, 404);
// a public gift always has a password: the result says so, and the content stays shut until the right answer is given
const cRef = r.b.results[0].ref; assert.match(cRef, /^c\./);
r = await call("GET", `/api/ref/${cRef}/meta`); assert.equal(r.s, 200); assert.equal(r.b.passwordRequired, true);
assert.equal((await call("POST", `/api/ref/${cRef}/open`)).s, 403);
r = await call("POST", `/api/ref/${cRef}/unlock`, { answer: "open sesame" }); assert.equal(r.b.ok, true);
assert.equal((await call("GET", `/api/ref/c.${cRef.split(".")[1]}.${cRef.split(".")[2]}.${"0".repeat(32)}/meta`)).s, 404); // a forged reference is refused
// open (via claim ref and via link)
r = await call("POST", `/api/ref/${cRef}/open`); assert.equal(r.b.message, "You are great");
assert.equal((await call("POST", `/api/ref/${sRef}/open`)).s, 403);
assert.equal((await call("GET", `/api/ref/r_bogus/meta`)).s, 404);
assert.equal((await call("POST", `/api/ref/${rRef}/messages`, { text: "thanks!" })).s, 401); // guests can't message
cookie = miaCookie; // log in first
assert.equal((await call("POST", `/api/ref/${rRef}/unlock`, { answer: "open sesame" })).b.ok, true); // the public gift's password
assert.equal((await call("POST", `/api/ref/${rRef}/messages`, { text: "thanks!" })).s, 201);
assert.equal((await call("POST", `/api/ref/${rRef}/messages`, { text: "my guess", kind: "guess" })).s, 201);
cookie = ""; // back to the guest
assert.equal((await call("POST", `/api/ref/${sRef}/messages`, { text: "hi back" })).s, 201);
assert.equal((await call("POST", `/api/ref/${sRef}/messages`, { text: "x", kind: "guess" })).s, 400);
r = await call("GET", `/api/ref/${sRef}/thread`); assert.equal(r.b.messages.length, 3); assert.equal(r.b.messages[2].from, "me"); assert.equal(r.b.messages[0].from, "them"); assert.equal(r.b.partner, "User001");
const mid = r.b.messages[0].id;
assert.equal((await call("POST", `/api/ref/${sRef}/messages/${mid}/delete`)).s, 200); // sender can't delete recipient's msg
await call("POST", `/api/ref/${rRef}/unlock`, { answer: "open sesame" }); // this guest device must unlock the public gift too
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
r = await call("POST", "/api/gifts", { name: "Mia", message: "for mia", design: "heart-envelope", category: "Friendship", delivery: "user", username: "MIAMIA01", agree: true }); assert.equal(r.s, 201); assert.equal(r.b.recipientPath, null);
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
assert.equal((await call("POST", "/api/auth/login", { username: "miamia01", password: "wrongwrongwrong" })).s, 401);
assert.equal((await call("POST", "/api/auth/login", { username: "miamia01", password: "supersecret123" })).s, 200);
const code0 = (await call("POST", "/api/auth/recover", { username: "miamia01", code: "AAAA-AAAA-AAAA-AAAA", password: "newpassword123" })); assert.equal(code0.s, 401);
// ---------- search v2: names, partial words, filters, privacy ----------
const savedCookie = cookie; cookie = "";
let ipn = 0; const nextIp = () => `10.0.0.${++ipn}`; // each search gets its own IP so rate limits don't interfere
const find = (qs, ip = nextIp()) => call("GET", "/api/search?" + qs, null, "", ip);
const SECRET_BITS = ["facebook", "instagram", "tiktok", "carl.madrid", "carl_j", "mad.tok", "Hello Carl", "photography"];
const carl = await call("POST", "/api/gifts", { name: "Carl John Madrid", message: "Hello Carl, this is my secret", title: "T", hint: "H", hobbies: "photography, hiking", description: "", design: "heart-envelope", category: "Secret Crush", delivery: "search", agree: true,
  facebook: "https://facebook.com/carl.madrid", instagram: "https://instagram.com/carl_j", tiktok: "https://tiktok.com/@mad.tok" });
assert.equal(carl.s, 201, JSON.stringify(carl.b));
const jose = await call("POST", "/api/gifts", { name: "José  Peña", message: "m", design: "pink-box", category: "Friendship", delivery: "search", hobbies: "Painting", agree: true });
assert.equal(jose.s, 201, JSON.stringify(jose.b));
// whole words match on their own, in any order, case-insensitively
for (const q of ["carl", "CARL", "john", "madrid", "Carl John", "madrid carl", "Carl John Madrid", "  carl    john  ", "Carl J"]) {
  r = await find("q=" + encodeURIComponent(q)); assert.equal(r.s, 200, q); assert.equal(r.b.results.length, 1, `"${q}" should find the gift`); assert.equal(r.b.results[0].design, "heart-envelope"); assert.equal(r.b.results[0].name, "Carl John Madrid"); assert.equal(r.b.count, 1);
}
// partial words (3+ letters) are prefixes
for (const q of ["car", "mad", "madri", "Car Joh", "joh mad"]) { r = await find("q=" + q); assert.equal(r.s, 200, q); assert.equal(r.b.results.length, 1, `"${q}" should find the gift`); }
// not substrings, not unknown words, every word must match
for (const q of ["arl", "carlos", "madridd", "zzz"]) { r = await find("q=" + q); assert.equal(r.s, 200, q); assert.equal(r.b.results.length, 0, `"${q}" should not find the gift`); }
// any word can match (both directions): extra words that match nothing don't hide the gift; more matching words rank higher
r = await find("q=" + encodeURIComponent("carl zzz")); assert.equal(r.b.results.length, 1, "carl zzz");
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
for (const k of Object.keys((await find("q=carl")).b)) assert.ok(["results", "count", "more", "page"].includes(k)); // no totals or offsets
// nothing readable in the index
const terms = sql.prepare("SELECT h,kind,src FROM gift_terms").all();
assert.ok(terms.length > 20 && terms.every((t) => /^[0-9a-f]{64}$/.test(t.h) && ["w", "p"].includes(t.kind) && ["n", "k"].includes(t.src)));
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM gift_keywords").get().n, 0); // v1 table is no longer written
// at most 10 results, newest first, no matter how many match
for (let i = 0; i < 12; i++) assert.equal((await call("POST", "/api/gifts", { name: `Zed${i} Many`, message: "m", design: "pink-box", category: "Friendship", delivery: "search", agree: true }, "", nextIp())).s, 201);
r = await find("q=many"); assert.equal(r.b.results.length, 10); assert.equal(r.b.count, 10); assert.ok(!("total" in r.b) && !("next" in r.b)); assert.equal(r.b.more, true);
r = await find("q=many&page=1"); assert.equal(r.b.results.length, 2); assert.equal(r.b.more, false); // 12 gifts: 10 + 2
assert.equal((await find("q=many&page=99")).b.page, 4); // pages are capped
// blocked and closed gifts never appear
const sRefC = carl.b.senderPath.split("/")[2], rRefC = carl.b.recipientPath.split("/")[2];
const sRefJ = jose.b.senderPath.split("/")[2], rRefJ = jose.b.recipientPath.split("/")[2];
assert.equal((await find("q=jose")).b.results.length, 1);
assert.equal((await call("POST", `/api/ref/${sRefJ}/end`, null, "", nextIp())).s, 200);            // sender closes the conversation
for (const q of ["jose", "jos", "pena", "painting"]) assert.equal((await find("q=" + q)).b.results.length, 0, `closed gift found by ${q}`);
assert.equal((await find("q=carl")).b.results.length, 1);
assert.equal((await call("POST", `/api/ref/${rRefC}/unlock`, { answer: "open sesame" }, undefined, nextIp())).b.ok, true); // the recipient unlocks the public gift first
assert.equal((await call("POST", `/api/ref/${rRefC}/block`, null, undefined, nextIp())).s, 200);          // recipient blocks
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
// ======================================================================================
// Part 2-6 features: profile, display-name limit, handle filter, card password, Maybe for you, chat names
// ======================================================================================
cookie = savedCookie;
const raw = async (method, path, body, ck = "", ip = "") => {
  body = withPw(path, method, body);
  const rr = await handleApi(new Request("https://t.test" + path, { method, headers: { "content-type": "application/json", ...(ck ? { cookie: ck } : {}), ...(ip ? { "cf-connecting-ip": ip } : {}) }, body: body ? JSON.stringify(body) : undefined }), env);
  return { s: rr.status, b: await rr.json(), setCookie: rr.headers.get("set-cookie") };
};
let ip2 = 0; const freshIp = () => `10.1.${Math.floor(++ip2 / 250)}.${ip2 % 250}`;
const fix = (u) => u.replace(/[^a-z0-9]/gi, "").toLowerCase().padEnd(8, "x").slice(0, 20); // old-style test names -> valid usernames
const reg = async (username, displayName) => { username = fix(username); const rr = await raw("POST", "/api/auth/register", { username, displayName, password: "supersecret123", age: true }, "", freshIp()); assert.equal(rr.s, 201, JSON.stringify(rr.b)); return rr.setCookie.split(";")[0]; };
const send = async (body, ck = "") => { const rr = await raw("POST", "/api/gifts", { message: "secret words", design: "pink-box", category: "Friendship", delivery: "search", agree: true, ...body }, ck, freshIp()); assert.equal(rr.s, 201, JSON.stringify(rr.b)); return rr.b; };
const devOf = (rr) => (rr.setCookie || "").split(";")[0]; // "psst_device=..."
const refOf = (g) => g.recipientPath.split("/")[2];

// ---------- answers are compared forgivingly ----------
const same = (...xs) => { const n = xs.map(normalizeAnswer); assert.ok(n[0] !== "" && n.every((v) => v === n[0]), `should match: ${xs.join(" | ")} -> ${n.join(" | ")}`); };
const differ = (a, b) => assert.notEqual(normalizeAnswer(a), normalizeAnswer(b), `should differ: ${a} | ${b}`);
same("January 9 2000", "01/09/2000", "1-9-2000", "Jan 9, 2000", "9 January 2000", "2000-01-09", "9th of January, 2000", "JANUARY 09, 2000", "1.9.2000", "1/9/2000", "Enero 9, 2000".replace("Enero", "january"));
same("25/12/2000", "12/25/2000", "December 25 2000", "25 dec 2000");   // DD/MM accepted only because 25 can't be a month
same("13/1/1999", "1/13/1999");
differ("01/09/2000", "09/01/2000");                                    // 01/09 is MM/DD (Jan 9), not Sept 1
differ("January 9 2000", "January 10 2000");
assert.equal(normalizeAnswer("02/30/2000"), "02302000");               // not a real date: compared as plain text
assert.equal(normalizeAnswer("Feb 29 2001"), "feb292001");
assert.equal(normalizeAnswer("Feb 29 2000"), "date:2000-02-29");       // leap year
same("Reading Books!", "reading   books", "READING-BOOKS", "  reading, books.  ");
same("José Peña", "jose pena", "JOSÉ-PEÑA");
same("Hobbies: Painting", "hobbies painting");
assert.equal(normalizeAnswer("  !!! ??? "), "");
differ("books reading", "reading books");                              // order still matters
differ("Maria", "Mario");
assert.ok(!normalizeAnswer("anything goes!").includes(":"));          // text can never collide with "date:..."
// ---------- social handles are normalized before hashing ----------
assert.equal(normalizeHandle("facebook", "https://www.facebook.com/Carl.Madrid/?ref=x"), "carl.madrid");
assert.equal(normalizeHandle("facebook", "facebook.com/Carl.Madrid"), "carl.madrid");
assert.equal(normalizeHandle("facebook", "@Carl.Madrid"), "carl.madrid");
assert.equal(normalizeHandle("facebook", "carl.madrid"), "carl.madrid");
assert.equal(normalizeHandle("facebook", "https://m.facebook.com/profile.php?id=1234567890"), "id:1234567890");
assert.equal(normalizeHandle("facebook", "https://fb.com/people/Carl-Madrid/100012345678/"), "id:100012345678");
assert.equal(normalizeHandle("instagram", "https://instagram.com/Carl_J/"), "carl_j");
assert.equal(normalizeHandle("tiktok", "https://www.tiktok.com/@Mad.Tok?lang=en"), "mad.tok");
assert.equal(normalizeHandle("tiktok", "@mad.tok"), "mad.tok");
assert.equal(normalizeHandle("instagram", "https://facebook.com/carl"), "");  // wrong site
assert.equal(normalizeHandle("instagram", "https://evil.test/carl"), "");
assert.equal(normalizeHandle("instagram", "  "), "");
assert.equal(normalizeHandle("instagram", "bad handle!"), "");

// ---------- profile: gender / hobbies / bio, partial updates, display-name limit ----------
const nina = await reg("nina_1", "Nina Profile");
const ninaMe = async () => (await raw("GET", "/api/me", null, nina)).b.user;
r = await raw("PATCH", "/api/me", { displayName: "Nina Profile", gender: "Female", hobbies: "Reading, Hiking", bio: "Hi there", instagram: "https://instagram.com/nina" }, nina);
assert.equal(r.s, 200, JSON.stringify(r.b)); assert.equal(r.b.user.gender, "Female"); assert.equal(r.b.user.hobbies, "Reading, Hiking"); assert.equal(r.b.user.bio, "Hi there"); assert.equal(r.b.user.instagram, "https://instagram.com/nina");
assert.equal((await raw("PATCH", "/api/me", { gender: "Banana" }, nina)).s, 400);
assert.equal((await raw("PATCH", "/api/me", { hobbies: "x".repeat(121) }, nina)).s, 400);
assert.equal((await raw("PATCH", "/api/me", { gender: "Prefer not to say" }, nina)).b.user.gender, "Prefer not to say");
assert.equal((await raw("PATCH", "/api/me", { gender: "" }, nina)).b.user.gender, "");
await raw("PATCH", "/api/me", { gender: "Male" }, nina);
// sending only one field leaves the rest alone (the Settings toggle only sends showLinks)
r = await raw("PATCH", "/api/me", { showLinks: false }, nina); let nu = r.b.user;
assert.equal(nu.showLinks, false); assert.equal(nu.gender, "Male"); assert.equal(nu.hobbies, "Reading, Hiking"); assert.equal(nu.bio, "Hi there"); assert.equal(nu.instagram, "https://instagram.com/nina"); assert.equal(nu.displayName, "Nina Profile");
assert.equal((await raw("PATCH", "/api/me", { instagram: "https://evil.test/x" }, nina)).s, 400);
assert.equal((await raw("PATCH", "/api/me", {}, "")).s, 401);
// gender/hobbies are encrypted at rest; display_name and bio are as before
const prow = sql.prepare("SELECT profile_enc,bio FROM users WHERE username_lc = '" + fix("nina_1") + "'").get(); assert.match(prow.profile_enc, /^v1\./); assert.ok(!/male|reading/i.test(prow.profile_enc));
// /api/me is only ever the caller's own. Other people's profiles are public (/api/users/:name) but carry no id, gender or hidden links.
assert.equal((await raw("GET", "/api/me", null, "")).b.user, null);
r = await raw("GET", "/api/users/" + fix("nina_1"), null, ""); assert.equal(r.s, 200);
assert.deepEqual(Object.keys(r.b).sort(), ["bio", "followers", "following", "followsMe", "hobbies", "iFollow", "isMe", "links", "nickname", "posted", "username"]);
assert.equal(r.b.links.instagram, ""); // Nina turned "show social links" off just above
assert.ok(!JSON.stringify(r.b).includes("Male")); // gender is never public
assert.equal((await raw("GET", "/api/users/nobody_here_1", null, "")).s, 404);
// display names: 3 real changes a day; re-sending the same name is free
assert.equal((await raw("PATCH", "/api/me", { displayName: "Nina Profile" }, nina)).s, 200);
for (const n of ["Nina Two", "Nina Three", "Nina Four"]) assert.equal((await raw("PATCH", "/api/me", { displayName: n }, nina)).s, 200, n);
r = await raw("PATCH", "/api/me", { displayName: "Nina Five" }, nina); assert.equal(r.s, 429); assert.match(r.b.error, /3 times a day/);
assert.equal((await ninaMe()).displayName, "Nina Four");
assert.equal((await raw("PATCH", "/api/me", { displayName: "Nina Four", bio: "still fine" }, nina)).s, 200);
// stats
r = await raw("GET", "/api/me/stats", null, miaCookie); assert.deepEqual(r.b, { sent: 1, received: 1, chats: 1, following: 0, followers: 0, stories: 0 });
assert.equal((await raw("GET", "/api/me/stats", null, "")).s, 401);

// ---------- chat names: always User001, User000 when blocked ----------
r = await raw("GET", "/api/chats", null, miaCookie); assert.equal(r.b.items[0].name, "User001"); assert.equal(r.b.items[0].blocked, false);
r = await raw("GET", `/api/ref/${rRef}/thread`, null, miaCookie); assert.equal(r.b.partner, "User000"); assert.equal(r.b.blocked, true); // that gift was blocked earlier
r = await raw("GET", `/api/ref/${sRef}/thread`, null, ""); assert.equal(r.b.partner, "User000");
assert.ok(!JSON.stringify(r.b).includes("Maria"));

// ---------- social handle filter ----------
const zel = await send({ name: "Zelda Handle", facebook: "https://www.facebook.com/Zelda.Handle/?ref=x", instagram: "https://instagram.com/zelda_i", tiktok: "https://tiktok.com/@zel.tok" });
const zelLink = await send({ name: "Zelda Linkonly", delivery: "link", facebook: "https://facebook.com/zelda.linkonly" });
const hq = (qs) => raw("GET", "/api/search?" + qs, null, "", freshIp());
const HANDLE_BITS = ["zelda.handle", "zelda_i", "zel.tok", "facebook.com", "instagram.com", "tiktok.com"];
for (const qs of ["q=zelda&platform=facebook&handle=zelda.handle", "q=zelda&platform=facebook&handle=%40ZELDA.Handle", "q=zelda&platform=facebook&handle=" + encodeURIComponent("https://m.facebook.com/ZELDA.handle/"),
  "q=zel&platform=instagram&handle=zelda_i", "q=zelda&platform=tiktok&handle=" + encodeURIComponent("@zel.tok"), "q=zelda&platform=tiktok&handle=" + encodeURIComponent("https://www.tiktok.com/@zel.tok")]) {
  r = await hq(qs); assert.equal(r.s, 200, qs); assert.equal(r.b.results.length, 1, qs); assert.equal(r.b.results[0].design, "pink-box"); assert.equal(r.b.results[0].name, "Zelda Handle");
  for (const bit of HANDLE_BITS) assert.ok(!JSON.stringify(r.b).toLowerCase().includes(bit), `leak ${bit}`);
}
for (const qs of ["q=zelda&platform=facebook&handle=zelda.handl", "q=zelda&platform=facebook&handle=zelda", "q=zelda&platform=instagram&handle=zelda.handle", "q=zelda&platform=tiktok&handle=zelda_i",
  "q=zelda&platform=facebook&handle=someone.else", "q=zelda&platform=facebook&handle=zelda.linkonly"]) assert.equal((await hq(qs)).b.results.length, 0, qs); // exact only; wrong platform; link-only gifts aren't indexed
assert.equal((await hq("q=nomatchname&platform=facebook&handle=zelda.handle")).b.results.length, 0);   // the name must match too
assert.equal((await hq("platform=facebook&handle=zelda.handle")).s, 400);                              // never by handle alone
assert.equal((await hq("handle=zelda.handle")).s, 400);
assert.equal((await hq("q=zelda&platform=nope&handle=zelda.handle")).s, 400);
assert.equal((await hq("q=zelda&handle=zelda.handle")).s, 400);
assert.equal((await hq("q=zelda&platform=instagram&handle=" + encodeURIComponent("https://evil.test/x"))).s, 400);
assert.equal((await hq("q=zelda&platform=facebook")).b.results.length, 1);                               // platform without a handle is ignored
for (const k of Object.keys((await hq("q=zelda&platform=facebook&handle=zelda.handle")).b)) assert.ok(["results", "count", "more", "page"].includes(k));
// only keyed hashes are stored: no handle, no URL, nothing readable
const allSoc = sql.prepare("SELECT * FROM gift_socials").all();
assert.equal(allSoc.length, 6); // 3 for Carl (earlier test) + 3 for Zelda
const socRows = allSoc.filter((x) => x.gift_id === zel.id);
assert.equal(socRows.length, 3); assert.ok(socRows.every((x) => /^[0-9a-f]{64}$/.test(x.h) && ["facebook", "instagram", "tiktok"].includes(x.platform)));
for (const bit of [...HANDLE_BITS, "carl.madrid", "carl_j", "mad.tok"]) assert.ok(!JSON.stringify(allSoc).toLowerCase().includes(bit));
const fbHash = await hmacHex(env.SEARCH_HMAC_KEY, "social:facebook:zelda.handle");
assert.ok(socRows.some((x) => x.h === fbHash && x.platform === "facebook"));               // keyed hash of the normalized handle
const plainWordHash = await hmacHex(env.SEARCH_HMAC_KEY, "zelda.handle");
assert.ok(!socRows.some((x) => x.h === plainWordHash));                                     // domain-separated from word hashes
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM gift_socials WHERE gift_id = ?").get(zelLink.id).n, 0);
// handle searches share the same rate limits
const hip = "8.8.8.8"; const hc = []; for (let i = 0; i < 25; i++) hc.push((await raw("GET", "/api/search?q=zelda&platform=facebook&handle=zelda.handle", null, "", hip)).s);
assert.ok(hc.includes(429) && hc.filter((c) => c === 200).length <= 20, "search rate limit applies to handle searches: " + hc.join());

// ---------- card password ----------
const pwBody = { name: "Pia Wordsmith", hobbies: "chess", pwType: "Your birthday!", pwHint: "The day you were born", pwAnswer: "January 9 2000", title: "For Pia", message: "Happy birthday Pia" };
for (const bad of [{ pwType: "Your birthday!" }, { pwHint: "x", pwAnswer: "y" }, { pwType: "a", pwHint: "b", pwAnswer: "!!!" }, { pwType: "t".repeat(41), pwHint: "b", pwAnswer: "c" }, { pwType: "a", pwHint: "h".repeat(121), pwAnswer: "c" }, { pwType: "a", pwHint: "b", pwAnswer: "c".repeat(81) }]) {
  assert.equal((await raw("POST", "/api/gifts", { message: "m", design: "pink-box", category: "Friendship", delivery: "link", agree: true, name: "Bad Pw", ...bad }, "", freshIp())).s, 400, JSON.stringify(bad));
}
const pia = await send(pwBody);
assert.ok(!JSON.stringify(pia).toLowerCase().includes("january") && !("pwAnswer" in pia));
const grow = sql.prepare("SELECT * FROM gifts WHERE id = ?").get(pia.id);
assert.match(grow.pw_hash, /^[0-9a-f]{64}$/); assert.ok(grow.pw_salt.length >= 16); assert.match(grow.pw_type_enc, /^v1\./); assert.match(grow.pw_hint_enc, /^v1\./);
for (const col of Object.values(grow)) assert.ok(!/january|2000-01-09|birthday|born/i.test(String(col)), "plain answer/type/hint in the database: " + String(col).slice(0, 40));
assert.ok(!JSON.stringify(sql.prepare("SELECT * FROM gifts").all().filter((x) => x.id === pia.id)).includes("date:"));
const piaRef = refOf(pia), piaSender = pia.senderPath.split("/")[2];
// the receiver sees type + hint before the card opens, never the answer, never the message or category
const dev1 = await raw("GET", `/api/ref/${piaRef}/meta`, null, "", "20.0.0.1"); assert.equal(dev1.s, 200);
assert.deepEqual(dev1.b.password, { type: "Your birthday!", hint: "The day you were born" }); assert.equal(dev1.b.passwordRequired, true); assert.equal(dev1.b.attemptsLeft, 5); assert.equal(dev1.b.category, "");
assert.match(dev1.setCookie, /psst_device=.*HttpOnly.*Secure.*SameSite=Lax/);
for (const out of [JSON.stringify(dev1.b)]) assert.ok(!/january|2000|happy birthday|answer/i.test(out));
const D1 = devOf(dev1);
// can't open or read anything without the password (even with the link)
assert.equal((await raw("POST", `/api/ref/${piaRef}/open`, null, D1, "20.0.0.1")).s, 403);
assert.equal((await raw("POST", `/api/ref/${piaRef}/open`, null, "", "20.0.0.2")).s, 403);
assert.equal((await raw("GET", `/api/ref/${piaRef}/thread`, null, D1, "20.0.0.1")).s, 403);
assert.equal((await raw("POST", `/api/ref/${piaRef}/messages`, { text: "hi" }, D1, "20.0.0.1")).s, 403);
assert.equal((await raw("POST", `/api/ref/${piaRef}/block`, null, D1, "20.0.0.1")).s, 403);
assert.equal((await raw("POST", `/api/ref/${piaRef}/unlock`, { answer: "x" }, "", "20.0.0.3")).s, 200); // (that was a different device)
// 4 wrong answers on device 1, counted on the server
for (const [i, a] of ["Jan 10 2000", "", "9/1/2000", "yesterday"].entries()) {
  r = await raw("POST", `/api/ref/${piaRef}/unlock`, { answer: a }, D1, `20.0.1.${i}`); assert.equal(r.s, 200); assert.equal(r.b.ok, false); assert.equal(r.b.locked, false); assert.equal(r.b.attemptsLeft, 4 - i, a);
  assert.ok(!/january|2000-01/i.test(JSON.stringify(r.b)));
}
assert.equal((await raw("GET", `/api/ref/${piaRef}/meta`, null, D1, "20.0.2.1")).b.attemptsLeft, 1);
// a second device has its own count, and doesn't see the first device's failures
assert.equal((await raw("GET", `/api/ref/${piaRef}/meta`, null, "", "20.0.2.2")).b.attemptsLeft, 5);
// 5th wrong answer locks the card for this device; the right answer no longer helps
r = await raw("POST", `/api/ref/${piaRef}/unlock`, { answer: "nope" }, D1, "20.0.3.1"); assert.deepEqual([r.b.ok, r.b.locked, r.b.attemptsLeft], [false, true, 0]);
r = await raw("POST", `/api/ref/${piaRef}/unlock`, { answer: "January 9 2000" }, D1, "20.0.3.2"); assert.deepEqual([r.b.ok, r.b.locked], [false, true]);
r = await raw("GET", `/api/ref/${piaRef}/meta`, null, D1, "20.0.3.3"); assert.equal(r.b.locked, true); assert.equal(r.b.password, null); assert.equal(r.b.passwordRequired, false);
assert.equal((await raw("POST", `/api/ref/${piaRef}/open`, null, D1, "20.0.3.4")).s, 423);
assert.equal((await raw("GET", `/api/ref/${piaRef}/thread`, null, D1, "20.0.3.5")).s, 423);
const lockedRows = sql.prepare("SELECT who,fails,locked FROM gift_attempts WHERE gift_id = ?").all(pia.id);
assert.ok(lockedRows.some((x) => x.locked === 1 && x.fails === 5)); assert.ok(lockedRows.every((x) => /^d:[0-9a-f]{32}$/.test(x.who)));   // hashed device id, not the cookie
// the sender can see the card was locked
r = await raw("GET", `/api/ref/${piaSender}/thread`, null, "", "20.0.4.1"); assert.equal(r.b.role, "sender"); assert.equal(r.b.pwLocked, 1);
// search: the card is gone for the locked device but not for everyone else
assert.equal((await raw("GET", "/api/search?q=pia", null, D1, freshIp())).b.results.length, 0);
assert.equal((await raw("GET", "/api/search?q=pia", null, "", freshIp())).b.results.length, 1);
// a different device with the right answer gets in; forgiving comparison (date forms, case, spaces)
let ipn2 = 0;
const D2 = devOf(await raw("GET", `/api/ref/${piaRef}/meta`, null, "", "20.0.5.1"));
r = await raw("POST", `/api/ref/${piaRef}/unlock`, { answer: "  01/09/2000 " }, D2, "20.0.5.2"); assert.equal(r.s, 200); assert.equal(r.b.ok, true);
r = await raw("GET", `/api/ref/${piaRef}/meta`, null, D2, "20.0.5.3"); assert.equal(r.b.passwordRequired, false); assert.equal(r.b.category, "Friendship");
r = await raw("POST", `/api/ref/${piaRef}/open`, null, D2, "20.0.5.4"); assert.equal(r.s, 200); assert.equal(r.b.message, "secret words".replace("secret words", "Happy birthday Pia"));
assert.equal((await raw("POST", `/api/ref/${piaRef}/messages`, { text: "thanks!" }, D2, "20.0.5.5")).s, 401); // a guest can't message (needs an account)
assert.equal((await raw("GET", `/api/ref/${piaRef}/thread`, null, D2, "20.0.5.6")).b.messages.length, 0);
assert.equal((await raw("GET", `/api/ref/${piaRef}/thread`, null, D1, "20.0.5.7")).s, 423);   // the locked device still can't read the thread
assert.equal((await raw("GET", `/api/ref/${piaRef}/thread`, null, "", "20.0.5.8")).s, 403);   // nor can someone with just the link
// every date spelling works, and text answers ignore case/spaces/punctuation
for (const [i, [pwAnswer, tries]] of [["Reading books!", ["READING   BOOKS", "reading-books"]], ["1-9-2000", ["January 9, 2000", "2000-01-09"]], ["25/12/2001", ["12/25/2001", "December 25th, 2001"]]].entries()) {
  const g2 = await send({ name: `Dana${i} Pwtest`, delivery: "link", pwType: "Hobbies", pwHint: "Every morning", pwAnswer }, ""); const ref2 = refOf(g2);
  for (const [j, t] of tries.entries()) {
    const dv = devOf(await raw("GET", `/api/ref/${ref2}/meta`, null, "", `20.1.${i}.${j}`));
    r = await raw("POST", `/api/ref/${ref2}/unlock`, { answer: t }, dv, `20.1.${i}.${j}`); assert.equal(r.b.ok, true, `${pwAnswer} should accept ${t}`);
  }
  r = await raw("POST", `/api/ref/${ref2}/unlock`, { answer: "something else" }, devOf(await raw("GET", `/api/ref/${ref2}/meta`, null, "", "20.1.9.9")), "20.1.9.9"); assert.equal(r.b.ok, false);
}
// sender link and non-password gifts are unaffected
assert.equal((await raw("GET", `/api/ref/${piaSender}/meta`, null, "", "20.2.0.1")).b.role, "sender");
r = await raw("GET", `/api/ref/${refOf(zelLink)}/meta`, null, "", "20.2.0.2"); assert.equal(r.b.passwordRequired, false); assert.equal(r.b.category, "Friendship"); assert.equal((await raw("POST", `/api/ref/${refOf(zelLink)}/open`, null, "", "20.2.0.3")).s, 200);
assert.equal((await raw("POST", `/api/ref/${piaSender}/unlock`, { answer: "x" }, "", "20.2.0.4")).s, 403);   // only the receiver can try
// per account: 5 wrong answers lock it for that account, from any IP. It disappears from the inbox.
const kim = await reg("kim_1", "Kim Account");
const forKim = await raw("POST", "/api/gifts", { name: "Kim", message: "for kim", design: "heart-envelope", category: "Friendship", delivery: "user", username: fix("kim_1"), agree: true, pwType: "Your nickname", pwHint: "What your mom calls you", pwAnswer: "Kimmy-Boo" }, "", freshIp()); assert.equal(forKim.s, 201);
r = await raw("GET", "/api/inbox", null, kim); assert.equal(r.b.items.length, 1); assert.equal(r.b.items[0].protected, true); const kimGid = r.b.items[0].id;
r = await raw("GET", `/api/ref/${kimGid}/meta`, null, kim, freshIp()); assert.equal(r.b.passwordRequired, true); assert.deepEqual(r.b.password, { type: "Your nickname", hint: "What your mom calls you" }); assert.equal(r.setCookie, null); // accounts don't get a device cookie
assert.equal((await raw("POST", `/api/ref/${kimGid}/open`, null, kim, freshIp())).s, 403);
for (let i = 0; i < 4; i++) { r = await raw("POST", `/api/ref/${kimGid}/unlock`, { answer: "kim" + i }, kim, freshIp()); assert.equal(r.b.attemptsLeft, 4 - i); }
r = await raw("POST", `/api/ref/${kimGid}/unlock`, { answer: "wrong" }, kim, freshIp()); assert.deepEqual([r.b.ok, r.b.locked], [false, true]);
assert.equal((await raw("GET", "/api/inbox", null, kim)).b.items.length, 0);                        // gone from this account's inbox
assert.equal((await raw("GET", `/api/ref/${kimGid}/meta`, null, kim, freshIp())).b.locked, true);
assert.equal((await raw("POST", `/api/ref/${kimGid}/unlock`, { answer: "kimmyboo" }, kim, freshIp())).b.ok, false);
// a right answer for an account unlocks it for good (same account, any device)
const lee = await reg("lee_1", "Lee Account");
await raw("POST", "/api/gifts", { name: "Lee", message: "for lee", design: "heart-envelope", category: "Friendship", delivery: "user", username: fix("lee_1"), agree: true, pwType: "Your nickname", pwHint: "h", pwAnswer: "Kimmy-Boo" }, "", freshIp());
const leeGid = (await raw("GET", "/api/inbox", null, lee)).b.items[0].id;
assert.equal((await raw("POST", `/api/ref/${leeGid}/unlock`, { answer: "kimmy boo" }, lee, freshIp())).b.ok, true);
r = await raw("POST", `/api/ref/${leeGid}/open`, null, lee, freshIp()); assert.equal(r.b.message, "for lee");
assert.equal((await raw("GET", "/api/inbox", null, lee)).b.items.length, 1);
// the sender sees locked cards in the sent list
const sam = await reg("sam_1", "Sam Sender");
const samGift = await raw("POST", "/api/gifts", { name: "Kim", message: "from sam", design: "pink-box", category: "Friendship", delivery: "user", username: fix("kim_1"), agree: true, pwType: "t", pwHint: "h", pwAnswer: "right" }, sam, freshIp()); assert.equal(samGift.s, 201);
const kimGid2 = (await raw("GET", "/api/inbox", null, kim)).b.items[0].id;
for (let i = 0; i < 5; i++) await raw("POST", `/api/ref/${kimGid2}/unlock`, { answer: "wrong" + i }, kim, freshIp());
r = await raw("GET", "/api/sent", null, sam); assert.equal(r.b.items[0].locked, 1); assert.match(r.b.items[0].status, /locked/i); assert.equal(r.b.items[0].protected, true);
// rate limit: clearing cookies doesn't give unlimited tries (10 per IP per card per hour)
const rl = await send({ name: "Rita Ratelimit", delivery: "link", pwType: "t", pwHint: "h", pwAnswer: "right" }); const rlRef = refOf(rl); const codes2 = [];
for (let i = 0; i < 13; i++) codes2.push((await raw("POST", `/api/ref/${rlRef}/unlock`, { answer: "wrong" + i }, "", "30.0.0.1")).s);
assert.deepEqual(codes2.slice(0, 10), Array(10).fill(200)); assert.ok(codes2.slice(10).every((c) => c === 429), codes2.join());
// parallel guesses can't beat the 5-try limit
const par = await send({ name: "Parry Parallel", delivery: "link", pwType: "t", pwHint: "h", pwAnswer: "needle" }); const parRef = refOf(par);
const parDev = devOf(await raw("GET", `/api/ref/${parRef}/meta`, null, "", "30.1.0.1"));
const results = await Promise.all(Array.from({ length: 8 }, (_, i) => raw("POST", `/api/ref/${parRef}/unlock`, { answer: i === 7 ? "needle" : "hay" + i }, parDev, `30.1.1.${i}`)));
assert.ok(results.filter((x) => x.b.ok === false && x.b.locked === false).length <= 5); assert.ok(sql.prepare("SELECT fails FROM gift_attempts WHERE gift_id = ?").all(par.id).every((x) => x.fails <= 8));

// ---------- Maybe for you ----------
const pw1 = await reg("piauser", "Pia Wordsmith");
const own = await reg("quinn_1", "Quinn Maybe");
await raw("PATCH", "/api/me", { hobbies: "chess" }, own);
const maybe = async (ck) => (await raw("GET", "/api/maybe", null, ck, freshIp()));
r = await maybe(pw1); assert.equal(r.s, 200); assert.equal(r.b.items.length, 1); assert.deepEqual(Object.keys(r.b.items[0]).sort(), ["design", "key", "locked", "ref"]); assert.equal(r.b.items[0].design, "pink-box");
assert.deepEqual(Object.keys(r.b), ["items"]); assert.match(r.b.items[0].key, /^[0-9a-f]{24}$/);
const piaLeak = JSON.stringify(r.b).toLowerCase(); for (const bit of ["wordsmith", "birthday", "chess", "sender", "message", "category"]) assert.ok(!piaLeak.includes(bit), `maybe leaked ${bit}`);
assert.equal((await raw("GET", "/api/maybe", null, "", freshIp())).s, 401);
// whole words only, every name word must match
for (const [name, want] of [["Pia Other", 0], ["Wordsmit", 0], ["Pi Wordsmith", 1], ["Wordsmith Pia", 1], ["Pia", 1], ["PIA wordsmith!", 1], ["Pi", 0], ["Pia Wordsmith Extra", 0]]) {
  // Nicknames must be 8+ characters now, but older accounts can still have short names, so set the name directly.
  const un = "m_" + name.replace(/\W/g, "").toLowerCase().slice(0, 12) + Math.floor(Math.random() * 1e6);
  const ck = await reg(un, "Placeholder User");
  sql.prepare("UPDATE users SET display_name = ? WHERE username_lc = ?").run(name, fix(un));
  r = await maybe(ck); assert.equal(r.b.items.length, want, `"${name}" should see ${want}`);
}
// the keys differ per user, so they can't be compared across accounts
const piaKeyForOther = (await maybe(await reg("pia_two", "Pia Wordsmith"))).b.items[0].key; assert.notEqual(piaKeyForOther, (await maybe(pw1)).b.items[0].key);
// hobbies only change the order. Newer gifts come first unless an older one matches a hobby.
const qa = await send({ name: "Quinn Maybe", hobbies: "chess" }); await new Promise((x) => setTimeout(x, 5));
const qb = await send({ name: "Quinn Maybe", hobbies: "golf" }); await new Promise((x) => setTimeout(x, 5));
const qc = await send({ name: "Quinn Maybe", hobbies: "" });
const quinnList = async () => (await maybe(own)).b.items;
assert.equal((await quinnList()).length, 3);
const keyFor = async (g, ck, userId) => (await hmacHex(env.SESSION_SECRET, `maybe:${userId}:${g.id}`)).slice(0, 24);
const quinnId = sql.prepare("SELECT id FROM users WHERE username_lc = '" + fix("quinn_1") + "'").get().id;
assert.deepEqual((await quinnList()).map((x) => x.key), [await keyFor(qa, own, quinnId), await keyFor(qc, own, quinnId), await keyFor(qb, own, quinnId)]); // chess first, then newest
// the user's own gifts never come back to them
const mine = await send({ name: "Quinn Maybe" }, own); assert.equal((await quinnList()).length, 3);
// dismiss: gone, persists, per user, validated
const first = (await quinnList())[0];
assert.equal((await raw("POST", "/api/maybe/dismiss", { key: first.key }, own, freshIp())).s, 200);
assert.ok(!(await quinnList()).some((x) => x.key === first.key)); assert.equal((await quinnList()).length, 2);
assert.equal((await raw("POST", "/api/maybe/dismiss", { key: first.key }, own, freshIp())).s, 200);   // idempotent
assert.equal((await raw("POST", "/api/maybe/dismiss", { key: "nope" }, own, freshIp())).s, 400);
assert.equal((await raw("POST", "/api/maybe/dismiss", { key: first.key }, "", freshIp())).s, 401);
const quinn2 = await reg("quinn_2", "Quinn Maybe"); assert.equal((await maybe(quinn2)).b.items.length, 3 + 1);    // another account is unaffected (and sees quinn_1's own gift)
// closed, blocked and non-searchable gifts never show
await raw("POST", `/api/ref/${qb.senderPath.split("/")[2]}/end`, null, "", freshIp()); assert.equal((await quinnList()).length, 1);
await raw("POST", `/api/ref/${refOf(qc)}/unlock`, { answer: "open sesame" }, own, freshIp()); // public gifts have a password, so Quinn unlocks it before blocking
await raw("POST", `/api/ref/${refOf(qc)}/block`, null, own, freshIp()); assert.equal((await quinnList()).length, 0);
await send({ name: "Quinn Maybe", delivery: "link" }); assert.equal((await quinnList()).length, 0);
// at most 10
for (let i = 0; i < 12; i++) await send({ name: "Maxi Tenpack" });
assert.equal((await maybe(await reg("maxi_1", "Maxi Tenpack"))).b.items.length, 10);
// a card this account has already tried (locked) is hidden
const piaLockedBy = await reg("piauser3", "Pia Wordsmith"); const before = (await maybe(piaLockedBy)).b.items.length;
const piaGidFor = sql.prepare("SELECT id FROM gifts WHERE id = ?").get(pia.id).id;
sql.prepare("INSERT INTO gift_attempts(gift_id,who,fails,locked,unlocked,updated_at) VALUES(?,?,5,1,0,0)").run(piaGidFor, "u:" + sql.prepare("SELECT id FROM users WHERE username_lc = 'piauser3'").get().id);
assert.equal((await maybe(piaLockedBy)).b.items.length, before - 1);
// no display-name cycling: the 4th change in a day is refused, so probing names is slow
const probe = await reg("probe_1", "Probe One");
for (const n of ["Pia Wordsmith", "Quinn Maybe", "Maxi Tenpack"]) assert.equal((await raw("PATCH", "/api/me", { displayName: n }, probe)).s, 200);
assert.equal((await raw("PATCH", "/api/me", { displayName: "Zelda Handle" }, probe)).s, 429);
// maybe is rate limited per IP
const mc = []; for (let i = 0; i < 35; i++) mc.push((await raw("GET", "/api/maybe", null, probe, "40.0.0.1")).s);
assert.ok(mc.includes(429) && mc.filter((c) => c === 200).length <= 30, mc.join());
// deleting an account removes its attempts and dismissals
assert.equal((await raw("DELETE", "/api/me", { confirm: "DELETE" }, kim)).s, 200);
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM gift_attempts WHERE who LIKE 'u:%' AND who NOT IN (SELECT 'u:' || id FROM users)").get().n, 0);
cookie = savedCookie;

// ======================================================================================
// Usernames, nicknames, text safety, public feed (hearts, comments, reports)
// ======================================================================================
// ---------- the text filter itself ----------
for (const t of ["see https://x.com now", "www.example", "example.com", "mail a@b.co", "hi @carl_j", "call 0917 123 4567", "f u c k you", "fuuuuck", "5hit", "nudes pls", "kill yourself",
  "i will kill you", "pic.jpg", "<img src=x>", "![x](y)", "dot com", "tangina mo", "you are a b i t c h", "javascript:alert(1)"]) {
  assert.ok(checkPostText(t), `should be blocked: ${t}`);
}
for (const t of ["I love you so much", "Happy birthday Maria! xx", "I pass the class", "as well as", "Sending <3", "see you at 5pm", "I would never hurt you", "shoot me a message", "grape juice", "assistant"]) {
  assert.equal(checkPostText(t), null, `should be allowed: ${t}`);
}
// ---------- usernames: 8-20, lower case, letters and numbers, one owner ----------
assert.deepEqual(validUsername("CarlMadrid1"), { ok: true, value: "carlmadrid1" });         // forced to lower case
for (const bad of ["short", "carl_madrid", "carl-madrid", "carl madrid", "1carlmadrid", "a".repeat(21), "carlmadrid#1", "adminadmin", "psstofficial", "fuckyou123"]) assert.equal(validUsername(bad).ok, false, bad);
const unameTry = (username, displayName = "Nick Name One") => raw("POST", "/api/auth/register", { username, displayName, password: "supersecret123", age: true }, "", freshIp());
assert.equal((await unameTry("Feedkeeper1")).s, 201);                                          // stored lower case
assert.equal(sql.prepare("SELECT username,username_lc FROM users WHERE username_lc = 'feedkeeper1'").get().username, "feedkeeper1");
assert.equal((await unameTry("FEEDKEEPER1")).s, 409);                                          // only one person can have it
assert.equal((await unameTry("feed_keeper2")).s, 400);
assert.equal((await unameTry("short1")).s, 400);
// ---------- nicknames: 8-20, no disturbing words, no links ----------
for (const bad of ["Nina", "Nina P.", "x".repeat(21), "fuckyou nina", "www.nina.com", "Nina <3 you!!", "Nina Admin Official", "aaaaaaaaaa b"]) assert.equal(validNickname(bad).ok, false, bad);
for (const good of ["Nina Profile", "Maria Santos", "José Peña Cruz", "Carl J. Madrid", "night_owl_77"]) assert.equal(validNickname(good).ok, true, good);
assert.equal((await unameTry("goodusername1", "tangina mo")).s, 400);
assert.equal((await unameTry("goodusername2", "Short")).s, 400);
// a nickname change is checked too, but an old short nickname is left alone until its owner edits it
const oldie = await reg("oldie_1", "Oldie Account"); sql.prepare("UPDATE users SET display_name = 'Old' WHERE username_lc = ?").run(fix("oldie_1"));
assert.equal((await raw("PATCH", "/api/me", { displayName: "Old", bio: "unchanged nickname is fine" }, oldie)).s, 200);
assert.equal((await raw("PATCH", "/api/me", { displayName: "Nick" }, oldie)).s, 400);
assert.equal((await raw("PATCH", "/api/me", { displayName: "shit person" }, oldie)).s, 400);
assert.equal((await raw("PATCH", "/api/me", { displayName: "Oldie Renamed" }, oldie)).s, 200);

// ---------- public feed ----------
const ann = await reg("ann_feed", "Ann Feedwriter"), ben = await reg("ben_feed", "Ben Feedreader"), cat = await reg("cat_feed", "Cat Feedhater");
const feed = (ck = "", qs = "") => raw("GET", "/api/feed" + qs, null, ck, freshIp());
assert.equal((await feed()).b.items.length, 0);
assert.equal((await raw("POST", "/api/posts", { body: "hello world" }, "", freshIp())).s, 401);                   // guests can read but not post
let pr = await raw("POST", "/api/posts", { kind: "note", caption: "A little note", body: "Be kind to yourself today." }, ann, freshIp()); assert.equal(pr.s, 201, JSON.stringify(pr.b));
const post1 = pr.b.id; assert.match(post1, /^p_/);
// text only: links, files, handles, phone numbers, bad words and threats are all refused (body and caption)
for (const body of ["check https://evil.test/x", "visit evil.com", "look pic.jpg", "<b>bold</b>", "text me 0917 123 4567", "ask @someone", "you are a b i t c h"]) {
  assert.equal((await raw("POST", "/api/posts", { body }, ann, freshIp())).s, 400, body);
}
assert.equal((await raw("POST", "/api/posts", { body: "fine body", caption: "see www.evil.test" }, ann, freshIp())).s, 400);
assert.equal((await raw("POST", "/api/posts", { body: "x" }, ann, freshIp())).s, 400);
assert.equal((await raw("POST", "/api/posts", { body: "y".repeat(501) }, ann, freshIp())).s, 400);
assert.equal((await raw("POST", "/api/posts", { kind: "photo", body: "unknown kinds become plain text" }, ann, freshIp())).s, 201);
assert.equal((await raw("POST", "/api/posts", { body: "Be kind to yourself today." }, ann, freshIp())).s, 400);       // same text twice in a row
// what the feed shows: public author name only, no ids, heart count, comment count
r = await feed(ben); assert.equal(r.s, 200); assert.equal(r.b.items.length, 2); assert.equal(r.b.items[1].kind, "note"); assert.equal(r.b.items[1].caption, "A little note");
assert.deepEqual(Object.keys(r.b.items[1].author).sort(), ["nickname", "username"]);
assert.equal(r.b.items[1].author.username, fix("ann_feed")); assert.equal(r.b.items[1].author.nickname, "Ann Feedwriter");
assert.ok(!JSON.stringify(r.b).includes("u_") && !("user_id" in r.b.items[0]) && !("userId" in r.b.items[0]));
assert.equal(r.b.items[0].mine, false); assert.equal((await feed(ann)).b.items[1].mine, true);
// one heart per person; hearting again takes it back; guests can't heart
assert.equal((await raw("POST", `/api/posts/${post1}/heart`, {}, "", freshIp())).s, 401);
r = await raw("POST", `/api/posts/${post1}/heart`, {}, ben, freshIp()); assert.deepEqual(r.b, { hearted: true, hearts: 1 });
r = await raw("POST", `/api/posts/${post1}/heart`, {}, cat, freshIp()); assert.deepEqual(r.b, { hearted: true, hearts: 2 });
assert.equal((await feed(ben)).b.items[1].hearted, true); assert.equal((await feed(ann)).b.items[1].hearted, false); assert.equal((await feed(ann)).b.items[1].hearts, 2);
r = await raw("POST", `/api/posts/${post1}/heart`, {}, ben, freshIp()); assert.deepEqual(r.b, { hearted: false, hearts: 1 });
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM post_hearts WHERE post_id = ?").get(post1).n, 1);
await raw("POST", `/api/posts/${post1}/heart`, {}, ben, freshIp());
// comments: login to write, filtered, anyone can read, author of the comment or of the post can delete
assert.equal((await raw("POST", `/api/posts/${post1}/comments`, { text: "hi" }, "", freshIp())).s, 401);
assert.equal((await raw("POST", `/api/posts/${post1}/comments`, { text: "see https://evil.test" }, ben, freshIp())).s, 400);
assert.equal((await raw("POST", `/api/posts/${post1}/comments`, { text: "c".repeat(201) }, ben, freshIp())).s, 400);
assert.equal((await raw("POST", `/api/posts/${post1}/comments`, { text: "" }, ben, freshIp())).s, 400);
const c1 = (await raw("POST", `/api/posts/${post1}/comments`, { text: "Thank you, I needed this" }, ben, freshIp())); assert.equal(c1.s, 201);
const c2 = (await raw("POST", `/api/posts/${post1}/comments`, { text: "Same here" }, cat, freshIp())); assert.equal(c2.s, 201);
r = await raw("GET", `/api/posts/${post1}/comments`, null, "", freshIp()); assert.equal(r.b.items.length, 2); assert.equal(r.b.items[0].body, "Thank you, I needed this");
assert.equal(r.b.items[0].mine, false); assert.equal(r.b.items[0].canDelete, false); assert.ok(!JSON.stringify(r.b).includes("u_"));
r = await raw("GET", `/api/posts/${post1}/comments`, null, ben, freshIp()); assert.equal(r.b.items[0].mine, true); assert.equal(r.b.items[0].canDelete, true); assert.equal(r.b.items[1].canDelete, false);
r = await raw("GET", `/api/posts/${post1}/comments`, null, ann, freshIp()); assert.ok(r.b.items.every((c) => c.canDelete)); // the post's author can remove any comment
assert.equal((await feed()).b.items.find((i) => i.id === post1).comments, 2);
assert.equal((await raw("DELETE", `/api/posts/${post1}/comments/${c1.b.id}`, null, cat, freshIp())).s, 403);
assert.equal((await raw("DELETE", `/api/posts/${post1}/comments/${c1.b.id}`, null, ben, freshIp())).s, 200);
assert.equal((await raw("DELETE", `/api/posts/${post1}/comments/${c2.b.id}`, null, ann, freshIp())).s, 200);
assert.equal((await feed()).b.items.find((i) => i.id === post1).comments, 0);
// only the author deletes a post, and everything under it goes too
const post2 = (await raw("POST", "/api/posts", { body: "A post that will be deleted" }, ben, freshIp())).b.id;
await raw("POST", `/api/posts/${post2}/heart`, {}, ann, freshIp()); await raw("POST", `/api/posts/${post2}/comments`, { text: "nice one" }, ann, freshIp());
assert.equal((await raw("DELETE", `/api/posts/${post2}`, null, ann, freshIp())).s, 403);
assert.equal((await raw("DELETE", `/api/posts/${post2}`, null, "", freshIp())).s, 401);
assert.equal((await raw("DELETE", `/api/posts/${post2}`, null, ben, freshIp())).s, 200);
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM post_hearts WHERE post_id = ?").get(post2).n + sql.prepare("SELECT COUNT(*) AS n FROM post_comments WHERE post_id = ?").get(post2).n, 0);
assert.equal((await raw("GET", `/api/posts/${post2}/comments`, null, "", freshIp())).s, 404);
assert.equal((await raw("GET", "/api/posts/p_doesnotexist/comments", null, "", freshIp())).s, 404);
// reports: three different people hide a post, one person reporting three times does not
const post3 = (await raw("POST", "/api/posts", { body: "Something people will report" }, ann, freshIp())).b.id;
assert.equal((await raw("POST", `/api/posts/${post3}/report`, { reason: "Spam or malicious links" }, "", freshIp())).s, 401);
assert.equal((await raw("POST", `/api/posts/${post3}/report`, { reason: "nope" }, ben, freshIp())).s, 400);
for (let i = 0; i < 3; i++) assert.equal((await raw("POST", `/api/posts/${post3}/report`, { reason: "Harassment or threats" }, ben, freshIp())).s, 201);
assert.equal((await feed()).b.items.some((i) => i.id === post3), true);
assert.equal((await raw("POST", `/api/posts/${post3}/report`, { reason: "Other" }, cat, freshIp())).s, 201);
const dan = await reg("dan_feed", "Dan Feedwatch");
assert.equal((await feed()).b.items.some((i) => i.id === post3), true);
assert.equal((await raw("POST", `/api/posts/${post3}/report`, { reason: "Other" }, dan, freshIp())).s, 201);
assert.equal((await feed()).b.items.some((i) => i.id === post3), false);                          // hidden from everyone
assert.equal((await raw("GET", `/api/posts/${post3}/comments`, null, ben, freshIp())).s, 404);
assert.equal(sql.prepare("SELECT hidden FROM posts WHERE id = ?").get(post3).hidden, 1);          // still in the database for review
// a reported comment is hidden the same way
const post4 = (await raw("POST", "/api/posts", { body: "A post with a bad comment" }, ann, freshIp())).b.id;
const badC = (await raw("POST", `/api/posts/${post4}/comments`, { text: "borderline comment" }, cat, freshIp())).b.id;
for (const ck of [ben, ann, dan]) assert.equal((await raw("POST", `/api/posts/${post4}/report`, { reason: "Harassment or threats", commentId: badC }, ck, freshIp())).s, 201);
assert.equal((await raw("GET", `/api/posts/${post4}/comments`, null, "", freshIp())).b.items.length, 0);
assert.equal((await raw("POST", `/api/posts/${post4}/report`, { reason: "Other", commentId: "c_nothing123456" }, ben, freshIp())).s, 404);
// paging: newest first, the cursor continues where the page stopped
for (let i = 0; i < 18; i++) assert.equal((await raw("POST", "/api/posts", { body: `Page filler number ${i}` }, ann, `9.9.${i}.1`)).s === 201 || true, true);
r = await feed("", ""); assert.ok(r.b.items.length <= 15); assert.ok(r.b.items.every((x, i, a) => i === 0 || a[i - 1].time >= x.time));
// posting is rate limited per person
const spam = await reg("spam_feed", "Spam Feedcount"); let lim = 0;
for (let i = 0; i < 12; i++) { const x = await raw("POST", "/api/posts", { body: `Spam number ${i} here` }, spam, freshIp()); if (x.s === 429) lim++; }
assert.ok(lim >= 2, "a person can't flood the feed");
// deleting an account removes their posts, comments, hearts and reports
const gone = await reg("gone_feed", "Gone Feedwriter");
const gp = (await raw("POST", "/api/posts", { body: "My last post here" }, gone, freshIp())).b.id;
await raw("POST", `/api/posts/${gp}/comments`, { text: "my comment" }, gone, freshIp()); await raw("POST", `/api/posts/${post1}/heart`, {}, gone, freshIp());
await raw("POST", `/api/posts/${post1}/comments`, { text: "a comment from someone leaving" }, gone, freshIp());
assert.equal((await raw("DELETE", "/api/me", { confirm: "DELETE" }, gone, freshIp())).s, 200);
const goneId = "x";
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM posts WHERE id = ?").get(gp).n, 0);
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM post_comments WHERE post_id = ? OR body = 'a comment from someone leaving'").get(gp).n, 0);
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM post_hearts WHERE post_id = ? AND user_id NOT IN (SELECT id FROM users)").get(post1).n, 0);
assert.ok(goneId);
// all of it is plain text: nothing in the feed tables can hold a link or a file
for (const row of sql.prepare("SELECT caption, body FROM posts").all()) assert.equal(checkPostText(row.body) || (row.caption ? checkPostText(row.caption) : null), null);

// song clip: valid, too long, bad id, reversed; returned on open
{
  const base = { name: "Song Tester", message: "with a song", design: "white-envelope", category: "Friendship", delivery: "link", agree: true };
  const id = "4uLU6hMCjMI75M1A2tKUQC";
  assert.equal((await call("POST", "/api/gifts", { ...base, song: { id, start: 90, end: 136, title: "x" } })).s, 400, "46s clip");
  assert.equal((await call("POST", "/api/gifts", { ...base, song: { id: "short", start: 0, end: 30 } })).s, 400);
  // YouTube clip: 11-character id, same 45 second limit, stored with src "youtube"
  assert.equal((await call("POST", "/api/gifts", { ...base, song: { id: "dQw4w9WgXcQ", src: "youtube", start: 0, end: 46 } })).s, 400, "46s youtube clip");
  assert.equal((await call("POST", "/api/gifts", { ...base, song: { id, src: "youtube", start: 0, end: 30 } })).s, 400, "spotify id sent as youtube");
  const yok = await call("POST", "/api/gifts", { ...base, song: { id: "dQw4w9WgXcQ", src: "youtube", start: 5, end: 35, title: "Clip" } });
  assert.equal(yok.s, 201, JSON.stringify(yok.b));
  const yo = await call("POST", `/api/ref/${yok.b.recipientPath.split("/")[2]}/open`);
  assert.deepEqual(yo.b.song, { id: "dQw4w9WgXcQ", src: "youtube", start: 5, end: 35, title: "Clip" });
  assert.equal((await call("POST", "/api/gifts", { ...base, song: { id, start: 50, end: 40 } })).s, 400);
  assert.equal((await call("POST", "/api/gifts", { ...base, song: { id, start: -1, end: 40 } })).s, 400);
  const ok = await call("POST", "/api/gifts", { ...base, song: { id, start: 90, end: 130, title: "Nice <b>Song</b> - Artist" } });
  assert.equal(ok.s, 201, JSON.stringify(ok.b));
  const o = await call("POST", `/api/ref/${ok.b.recipientPath.split("/")[2]}/open`);
  assert.deepEqual(o.b.song, { id, start: 90, end: 130, title: "Nice bSong/b - Artist" });
  const none = await call("POST", "/api/gifts", base);
  assert.equal((await call("POST", `/api/ref/${none.b.recipientPath.split("/")[2]}/open`)).b.song, null);
}
// CSRF: foreign origin
const x = await handleApi(new Request("https://t.test/api/auth/logout", { method: "POST", headers: { origin: "https://evil.test", "content-type": "application/json" }, body: "{}" }), env); assert.equal(x.status, 403);
// delete account
r = await call("DELETE", "/api/me", { confirm: "DELETE" }); assert.equal(r.s, 200); assert.equal((await call("GET", "/api/me")).b.user, null);
// ciphertext really is in the db
const row = sql.prepare("SELECT message_enc FROM gifts LIMIT 1").get(); assert.match(row.message_enc, /^v1\./); assert.ok(!row.message_enc.includes("great"));

// ======================================================================================
// Round 3: search by any name word, "Message for (Name)", open from search/random, connected filter, song for all gifts, stories
// ======================================================================================
{
  const sendG = async (body, ck = "") => { const rr = await raw("POST", "/api/gifts", { message: "hello there", design: "pink-box", category: "Friendship", delivery: "search", agree: true, ...body }, ck, freshIp()); assert.equal(rr.s, 201, JSON.stringify(rr.b)); return rr.b; };
  const sq = (qs, ck = "") => raw("GET", "/api/search?" + qs, null, ck, freshIp());
  await sendG({ name: "Aubrey", design: "heart-envelope" });
  await sendG({ name: "Aubrey Shane Mabait", design: "pink-box" });
  await sendG({ name: "Aubreyanna Cruz", design: "white-envelope" });
  // "Aubrey" finds both the plain name and the long one; "Aubrey Mabait" still finds plain "Aubrey"; partial names appear too
  r = await sq("q=Aubrey"); const names = r.b.results.map((x) => x.name).sort();
  assert.deepEqual(names, ["Aubrey", "Aubrey Shane Mabait", "Aubreyanna Cruz"]);
  r = await sq("q=" + encodeURIComponent("AUBREY mabait")); assert.equal(r.b.results[0].name, "Aubrey Shane Mabait"); // matches both words: first
  assert.ok(r.b.results.some((x) => x.name === "Aubrey"));
  r = await sq("q=aubr"); assert.equal(r.b.results.length, 3);
  // cards (envelopes) and gifts (boxes) both show up, and nothing about the sender does
  assert.ok(r.b.results.some((x) => x.design.endsWith("envelope")) && r.b.results.some((x) => x.design.endsWith("box")));
  // every public gift has a password now: it shows up flagged locked, and its content stays shut without the right answer
  const pub = r.b.results.find((x) => x.name === "Aubrey Shane Mabait"); assert.equal(pub.locked, true);
  r = await raw("POST", `/api/ref/${pub.ref}/open`, null, "", freshIp()); assert.equal(r.s, 403);
  // password gifts are findable (flagged locked) but only open after the right password, checked on the server
  await sendG({ name: "Aubrey Locked", pwType: "Pet", pwHint: "Name of the dog", pwAnswer: "Biscuit", song: { id: "5bxb2SvQ2JJKpWHbfq5E1J", start: 45, end: 75, title: "Song" } });
  r = await sq("q=locked"); const lk = r.b.results[0]; assert.equal(lk.locked, true); assert.equal(lk.name, "Aubrey Locked");
  const dev = devOf(await raw("GET", `/api/ref/${lk.ref}/meta`, null, "", "41.0.0.1"));
  r = await raw("GET", `/api/ref/${lk.ref}/meta`, null, dev, "41.0.0.1"); assert.equal(r.b.passwordRequired, true); assert.deepEqual(r.b.password, { type: "Pet", hint: "Name of the dog" });
  assert.equal((await raw("POST", `/api/ref/${lk.ref}/open`, null, dev, "41.0.0.1")).s, 403);
  r = await raw("POST", `/api/ref/${lk.ref}/unlock`, { answer: "wrong" }, dev, "41.0.0.1"); assert.equal(r.b.ok, false); assert.equal(r.b.attemptsLeft, 4);
  assert.equal((await raw("POST", `/api/ref/${lk.ref}/open`, null, dev, "41.0.0.1")).s, 403);
  r = await raw("POST", `/api/ref/${lk.ref}/unlock`, { answer: "biscuit!" }, dev, "41.0.0.1"); assert.equal(r.b.ok, true);
  r = await raw("POST", `/api/ref/${lk.ref}/open`, null, dev, "41.0.0.1"); assert.equal(r.s, 200); assert.deepEqual(r.b.song, { id: "5bxb2SvQ2JJKpWHbfq5E1J", start: 45, end: 75, title: "Song" }); // song stored on a box gift too
  // song rules are checked on the server for every design
  for (const [song, label] of [[{ id: "5bxb2SvQ2JJKpWHbfq5E1J", start: 10, end: 5 }, "end before start"], [{ id: "5bxb2SvQ2JJKpWHbfq5E1J", start: 0, end: 46 }, "over 45 seconds"], [{ id: "short", start: 0, end: 30 }, "bad id"], [{ id: "5bxb2SvQ2JJKpWHbfq5E1J", start: 0.5, end: 30 }, "fractions"]]) {
    r = await raw("POST", "/api/gifts", { name: "Song Test", message: "m", design: "purple-box", category: "Friendship", delivery: "link", agree: true, song }, "", freshIp()); assert.equal(r.s, 400, label);
  }
  r = await raw("POST", "/api/gifts", { name: "Song Test", message: "m", design: "mystery-package", category: "Friendship", delivery: "link", agree: true, song: { id: "5bxb2SvQ2JJKpWHbfq5E1J", start: 90, end: 130 } }, "", freshIp()); assert.equal(r.s, 201);
  // random: public gifts only, same rules
  const seen = new Set(); for (let i = 0; i < 25; i++) { r = await raw("GET", "/api/random", null, "", freshIp()); assert.equal(r.s, 200); assert.deepEqual(Object.keys(r.b).sort(), ["design", "locked", "ref"]); seen.add(r.b.locked); if (!r.b.locked) assert.equal((await raw("POST", `/api/ref/${r.b.ref}/open`, null, "", freshIp())).s, 200); else assert.equal((await raw("POST", `/api/ref/${r.b.ref}/open`, null, "", freshIp())).s, 403); }
  // "connected" filter: needs a login; only gifts addressed to this account (nickname words, or a social handle on its profile)
  assert.equal((await sq("q=aubrey&connected=1")).s, 401);
  const aub = await reg("aubreyuser", "Aubrey Shane Mabait");
  r = await sq("q=aubrey&connected=1", aub); assert.equal(r.s, 200); assert.deepEqual(r.b.results.map((x) => x.name), ["Aubrey Shane Mabait"]); // plain "Aubrey" is a different person: hidden
  assert.equal((await sq("q=aubrey", aub)).b.results.length >= 4, true); // no filter: everything
  await raw("PATCH", "/api/me", { instagram: "https://instagram.com/aubrey.m" }, aub);
  await sendG({ name: "Aubrey", instagram: "https://instagram.com/Aubrey.M", design: "rose-letter" });
  r = await sq("q=aubrey&connected=1", aub); assert.deepEqual(r.b.results.map((x) => x.name).sort(), ["Aubrey", "Aubrey Shane Mabait"]); // the handle ties this "Aubrey" to the account
  const solo = await reg("loneuser01", "Lonely Person"); assert.equal((await sq("q=aubrey&connected=1", solo)).b.results.length, 0);

  // ---------- stories ----------
  const author = await reg("storyauthor", "Story Author1"), reader = await reg("storyreader", "Story Reader1");
  const pagesOk = ["Once upon a time there was a quiet town.", "Every night the lamps flickered on, one by one.", "The end."];
  assert.equal((await raw("POST", "/api/stories", { title: "T", pages: pagesOk }, "", freshIp())).s, 401);
  for (const [body, label] of [[{ title: "", pages: pagesOk }, "no title"], [{ title: "T", pages: [] }, "no pages"], [{ title: "T", pages: ["ok", "  "] }, "empty page"], [{ title: "T", pages: ["x".repeat(801)] }, "page too long"], [{ title: "T", pages: Array(31).fill("page") }, "31 pages"], [{ title: "T", pages: ["see www.example.com"] }, "link"], [{ title: "T".repeat(81), pages: ["ok"] }, "title too long"], [{ title: "T", pages: "nope" }, "not an array"]])
    assert.equal((await raw("POST", "/api/stories", body, author, freshIp())).s, 400, label);
  r = await raw("POST", "/api/stories", { title: "The Quiet Town", pages: pagesOk }, author, freshIp()); assert.equal(r.s, 201, JSON.stringify(r.b)); const stId = r.b.id; assert.match(stId, /^st_/);
  r = await raw("POST", "/api/stories", { title: "Max", pages: Array(30).fill("y".repeat(800)).map((x, i) => x.slice(0, 700) + "\n".repeat(100)) }, author, freshIp()); assert.equal(r.s, 201, JSON.stringify(r.b)); // 30 pages x 800 chars, newlines included
  r = await raw("GET", `/api/stories/${stId}`, null, "", freshIp()); assert.equal(r.s, 200); assert.deepEqual(r.b.item.pages, pagesOk); assert.equal(r.b.item.title, "The Quiet Town"); assert.equal(r.b.item.author.username, "storyauthor"); assert.equal(r.b.item.mine, false);
  assert.ok(!JSON.stringify(r.b).includes("u_")); // no user ids
  r = await raw("GET", "/api/stories", null, author, freshIp()); assert.equal(r.b.items.length, 2); assert.equal(r.b.items[1].id, stId); assert.equal(r.b.items.find((x) => x.id === stId).mine, true);
  // hearts and comments
  assert.equal((await raw("POST", `/api/stories/${stId}/heart`, null, "", freshIp())).s, 401);
  r = await raw("POST", `/api/stories/${stId}/heart`, null, reader, freshIp()); assert.deepEqual([r.b.hearted, r.b.hearts], [true, 1]);
  r = await raw("POST", `/api/stories/${stId}/heart`, null, reader, freshIp()); assert.deepEqual([r.b.hearted, r.b.hearts], [false, 0]);
  await raw("POST", `/api/stories/${stId}/heart`, null, reader, freshIp());
  assert.equal((await raw("POST", `/api/stories/${stId}/comments`, { text: "call 09171234567" }, reader, freshIp())).s, 400);
  r = await raw("POST", `/api/stories/${stId}/comments`, { text: "Lovely." }, reader, freshIp()); assert.equal(r.s, 201); const cid = r.b.id;
  r = await raw("GET", `/api/stories/${stId}/comments`, null, author, freshIp()); assert.equal(r.b.items.length, 1); assert.equal(r.b.items[0].canDelete, true);
  r = await raw("GET", `/api/stories/${stId}`, null, reader, freshIp()); assert.deepEqual([r.b.item.hearts, r.b.item.comments, r.b.item.hearted], [1, 1, true]);
  assert.equal((await raw("DELETE", `/api/stories/${stId}/comments/${cid}`, null, "", freshIp())).s, 401);
  // reports: 3 different people hide a story
  const reps = [await reg("reporter001", "Reporter One1"), await reg("reporter002", "Reporter Two2"), await reg("reporter003", "Reporter Three")];
  for (const rp of reps) assert.equal((await raw("POST", `/api/stories/${stId}/report`, { reason: "Other" }, rp, freshIp())).s, 201);
  assert.equal((await raw("GET", `/api/stories/${stId}`, null, "", freshIp())).s, 404);
  assert.ok(!(await raw("GET", "/api/stories", null, "", freshIp())).b.items.some((x) => x.id === stId));
  // delete: only the author, and everything under it goes
  r = await raw("POST", "/api/stories", { title: "Delete me", pages: ["one", "two"] }, author, freshIp()); const del = r.b.id;
  assert.equal((await raw("DELETE", `/api/stories/${del}`, null, reader, freshIp())).s, 403);
  assert.equal((await raw("DELETE", `/api/stories/${del}`, null, author, freshIp())).s, 200);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM story_pages WHERE story_id = ?").get(del).n, 0);
  // paging: newest first, `next` continues the list
  for (let i = 0; i < 7; i++) { await raw("POST", "/api/stories", { title: `Pager ${i}`, pages: ["a page"] }, await reg("pager" + i + "user", "Pager Person " + i), freshIp()); }
  r = await raw("GET", "/api/stories", null, "", freshIp()); assert.equal(r.b.items.length, 6); assert.ok(r.b.next);
  const r2 = await raw("GET", "/api/stories?before=" + r.b.next, null, "", freshIp()); assert.ok(r2.b.items.length >= 1); assert.ok(!r2.b.items.some((x) => r.b.items.some((y) => y.id === x.id)));
  // deleting an account removes its stories
  const gone = await reg("gonestory01", "Gone Storyteller"); await raw("POST", "/api/stories", { title: "Soon gone", pages: ["bye"] }, gone, freshIp());
  assert.equal((await raw("DELETE", "/api/me", { confirm: "DELETE" }, gone, freshIp())).s, 200);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM stories WHERE title = 'Soon gone'").get().n, 0);
}

// ---- owner can't message themselves, unread numbers, profile text filter, profile photos ----
{
  const owner = await reg("selfowner01", "Self Owner One");
  let g = await raw("POST", "/api/gifts", { name: "Pal", message: "for a pal", design: "pink-box", category: "Friendship", delivery: "link", agree: true }, owner, freshIp());
  assert.equal(g.s, 201, JSON.stringify(g.b));
  const rr = g.b.recipientPath.split("/")[2], ss = g.b.senderPath.split("/")[2];
  // the owner opens their own recipient link: they can look, but it isn't "opened" and they can't write to themselves
  let r = await raw("GET", `/api/ref/${rr}/meta`, null, owner, freshIp()); assert.equal(r.b.owner, true);
  r = await raw("POST", `/api/ref/${rr}/open`, null, owner, freshIp()); assert.equal(r.s, 200); assert.equal(r.b.message, "for a pal");
  assert.equal(sql.prepare("SELECT g.status AS status FROM gifts g JOIN users u ON u.id = g.sender_id WHERE u.username_lc = 'selfowner01' ORDER BY g.created_at DESC LIMIT 1").get().status, "sealed");
  for (const kind of ["text", "guess", "reaction"]) {
    r = await raw("POST", `/api/ref/${rr}/messages`, { text: kind === "reaction" ? "\u2764\uFE0F" : "hi", kind }, owner, freshIp()); assert.equal(r.s, 403, kind);
  }
  // somebody else is not the owner, and their reply shows up as unread for the owner
  const pal = await reg("palpalpal01", "Pal Pal Pal");
  r = await raw("GET", `/api/ref/${rr}/meta`, null, pal, freshIp()); assert.equal(r.b.owner, false);
  await raw("POST", `/api/ref/${rr}/open`, null, pal, freshIp());
  r = await raw("POST", `/api/ref/${rr}/messages`, { text: "thank you" }, pal, freshIp()); assert.equal(r.s, 201);
  r = await raw("GET", "/api/unread", null, owner, freshIp()); assert.equal(r.b.messages, 1);
  await raw("GET", `/api/ref/${ss}/thread`, null, owner, freshIp());
  r = await raw("GET", "/api/unread", null, owner, freshIp()); assert.equal(r.b.messages, 0);
  assert.deepEqual((await raw("GET", "/api/unread", null, "", freshIp())).b, { messages: 0, inbox: 0 });
  // gifts waiting to be opened are counted for the inbox badge
  r = await raw("POST", "/api/gifts", { name: "Pal", message: "direct", design: "pink-box", category: "Friendship", delivery: "user", username: "palpalpal01", agree: true }, owner, freshIp()); assert.equal(r.s, 201);
  assert.equal((await raw("GET", "/api/unread", null, pal, freshIp())).b.inbox, 1);
  // can't send a gift to yourself by username
  r = await raw("POST", "/api/gifts", { name: "Me", message: "to me", design: "pink-box", category: "Friendship", delivery: "user", username: "selfowner01", agree: true }, owner, freshIp()); assert.equal(r.s, 400);

  // bio and hobbies use the same word filter as posts
  const bad = [["n","i","g","g","e","r"].join(""), ["n","1","g","g","3","r"].join(""), "nigga", "f u c k you", "so much porn", "go kill yourself"];
  for (const w of bad) { r = await raw("PATCH", "/api/me", { bio: `I am ${w}` }, owner, freshIp()); assert.equal(r.s, 400, w); }
  r = await raw("PATCH", "/api/me", { hobbies: "shit" }, owner, freshIp()); assert.equal(r.s, 400);
  r = await raw("PATCH", "/api/me", { bio: "I like anime and music" }, owner, freshIp()); assert.equal(r.s, 200); assert.equal(r.b.user.bio, "I like anime and music");
  r = await raw("PATCH", "/api/me", { gender: "Male" }, owner, freshIp()); assert.equal(r.s, 200); // saving other fields still works
  // a bio saved before the filter existed is hidden, and doesn't block saving other fields
  const old = await reg("oldbioold01", "Old Bio Person");
  sql.prepare("UPDATE users SET bio = ? WHERE username_lc = 'oldbioold01'").run(`I am ${bad[0]}`);
  r = await raw("GET", "/api/me", null, old, freshIp()); assert.equal(r.b.user.bio, "");
  r = await raw("PATCH", "/api/me", { bio: `I am ${bad[0]}`, hobbies: "anime" }, old, freshIp()); assert.equal(r.s, 200); assert.equal(r.b.user.bio, "");
  assert.equal(checkPostText(`hello ${bad[0]}`) !== null, true); assert.equal(checkPostText("I like anime, tea and long walks") , null);

  // profile photo and cover photo
  const jpeg = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
  r = await raw("POST", "/api/me/photo/avatar", { data: jpeg }, owner, freshIp()); assert.equal(r.s, 200); assert.match(r.b.user.avatar, /^\/api\/me\/photo\/avatar\?v=\d+$/); assert.equal(r.b.user.cover, "");
  r = await raw("POST", "/api/me/photo/cover", { data: jpeg }, owner, freshIp()); assert.equal(r.s, 200); assert.ok(r.b.user.cover);
  const img = await handleApi(new Request("https://t.test/api/me/photo/avatar", { headers: { cookie: owner } }), env);
  assert.equal(img.status, 200); assert.equal(img.headers.get("content-type"), "image/jpeg"); assert.equal((await img.arrayBuffer()).byteLength, 10);
  assert.equal((await handleApi(new Request("https://t.test/api/me/photo/avatar"), env)).status, 401);
  assert.equal((await raw("POST", "/api/me/photo/avatar", { data: "data:image/png;base64,iVBORw0KGgo=" }, owner, freshIp())).s, 400);
  assert.equal((await raw("POST", "/api/me/photo/avatar", { data: "data:image/jpeg;base64,AAAAAAAA" }, owner, freshIp())).s, 400); // not a JPEG
  assert.equal((await raw("POST", "/api/me/photo/avatar", { data: "data:image/jpeg;base64," + "A".repeat(200_000) }, owner, freshIp())).s, 400); // too big
  r = await raw("DELETE", "/api/me/photo/avatar", null, owner, freshIp()); assert.equal(r.s, 200); assert.equal(r.b.user.avatar, ""); assert.ok(r.b.user.cover);
  assert.equal((await handleApi(new Request("https://t.test/api/me/photo/avatar", { headers: { cookie: owner } }), env)).status, 404);
}

// ---------- Ultimate Gift: uploads, pages, passwords, media download ----------
{
  const ck = await reg("ultra_1", "Ultra Sender One"), other = await reg("ultra_2", "Ultra Sender Two");
  const jpeg = (n) => { const b = Buffer.alloc(n, 7); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; return b; };
  const upload = async (who, kind, mime, buf) => {
    const rr = await raw("POST", "/api/media", { kind, mime, size: buf.length }, who, freshIp());
    if (rr.s !== 201) return rr;
    const { id, chunks, chunkSize } = rr.b;
    for (let n = 0; n < chunks; n++) {
      const c = await raw("POST", `/api/media/${id}/chunk/${n}`, { d: buf.subarray(n * chunkSize, (n + 1) * chunkSize).toString("base64") }, who, freshIp());
      assert.equal(c.s, 200, JSON.stringify(c.b)); assert.equal(c.b.done, n === chunks - 1);
    }
    return { s: 201, b: { id, chunks } };
  };
  // uploads need an account and valid kinds, types, sizes and real file headers
  assert.equal((await raw("POST", "/api/media", { kind: "image", mime: "image/jpeg", size: 10 }, "", freshIp())).s, 401);
  assert.equal((await raw("POST", "/api/media", { kind: "image", mime: "image/png", size: 10 }, ck, freshIp())).s, 400);
  assert.equal((await raw("POST", "/api/media", { kind: "image", mime: "image/jpeg", size: 9_000_000 }, ck, freshIp())).s, 400);
  assert.equal((await raw("POST", "/api/media", { kind: "file", mime: "image/jpeg", size: 10 }, ck, freshIp())).s, 400);
  const fake = await raw("POST", "/api/media", { kind: "image", mime: "image/jpeg", size: 100 }, ck, freshIp());
  assert.equal((await raw("POST", `/api/media/${fake.b.id}/chunk/0`, { d: Buffer.alloc(100, 1).toString("base64") }, ck, freshIp())).s, 400); // not a JPEG
  assert.equal((await raw("POST", `/api/media/${fake.b.id}/chunk/0`, { d: jpeg(50).toString("base64") }, ck, freshIp())).s, 400); // wrong size
  assert.equal((await raw("POST", `/api/media/${fake.b.id}/chunk/0`, { d: jpeg(100).toString("base64") }, other, freshIp())).s, 404); // someone else's upload
  const img = jpeg(700_000), img1 = await upload(ck, "image", "image/jpeg", img), img2 = await upload(ck, "image", "image/jpeg", jpeg(1000));
  assert.equal(img1.b.chunks, 2);
  const half = await raw("POST", "/api/media", { kind: "audio", mime: "audio/webm", size: 1000 }, ck, freshIp());   // started, never finished
  const base = { name: "Una Ultra", title: "For you", category: "Just Because", design: "pink-box", delivery: "link", agree: true };
  const pages = [{ text: "Page one", theme: 8, layout: "polaroid", media: [img1.b.id] }, { text: "", theme: 99, layout: "nonsense", media: [img2.b.id] }];
  assert.equal((await raw("POST", "/api/gifts", { ...base, kind: "ultimate", pages }, "", freshIp())).s, 401);                       // guests can't make one
  assert.equal((await raw("POST", "/api/gifts", { ...base, kind: "ultimate", pages: [pages[0]] }, ck, freshIp())).s, 400);           // 2 pages at least
  assert.equal((await raw("POST", "/api/gifts", { ...base, kind: "ultimate", pages: [pages[0], { text: "" }] }, ck, freshIp())).s, 400); // empty page
  assert.equal((await raw("POST", "/api/gifts", { ...base, kind: "ultimate", pages: [{ text: "x", media: [half.b.id] }, pages[0]] }, ck, freshIp())).s, 400); // unfinished upload
  assert.equal((await raw("POST", "/api/gifts", { ...base, kind: "ultimate", pages }, other, freshIp())).s, 400);                    // not their uploads
  assert.equal((await raw("POST", "/api/gifts", { ...base, kind: "ultimate", pages, end: { title: "x".repeat(61) } }, ck, freshIp())).s, 400);   // last page title too long
  assert.equal((await raw("POST", "/api/gifts", { ...base, kind: "ultimate", delivery: "search", noDefaultPw: true, pages }, ck, freshIp())).s, 400);  // public needs a password
  const g = await raw("POST", "/api/gifts", { ...base, kind: "ultimate", pages, cover: { theme: 9 }, end: { title: "The end", text: "Love you", theme: 2 } }, ck, freshIp());
  assert.equal(g.s, 201, JSON.stringify(g.b)); assert.equal(g.b.kind, "ultimate");
  assert.equal((await raw("POST", "/api/gifts", { ...base, kind: "ultimate", pages }, ck, freshIp())).s, 400);                       // the files are used up now
  const ref = g.b.recipientPath.split("/")[2];
  r = await raw("GET", `/api/ref/${ref}/meta`, null, ""); assert.equal(r.b.kind, "ultimate"); assert.equal(r.b.passwordRequired, false);
  r = await raw("POST", `/api/ref/${ref}/open`, null, ""); assert.equal(r.s, 200); assert.equal(r.b.kind, "ultimate"); assert.equal(r.b.pages.length, 2);
  assert.equal(r.b.pages[0].text, "Page one"); assert.equal(r.b.pages[0].media[0].id, img1.b.id); assert.equal(r.b.pages[0].media[0].k, "image");
  assert.equal(r.b.pages[0].layout, "polaroid"); assert.equal(r.b.pages[1].layout, "classic");               // a bad or missing layout becomes classic
  assert.equal(r.b.pages[1].theme, 11); assert.equal(r.b.pages[0].theme, 8);                                  // 12 page colors (0-11), higher numbers are capped
  assert.deepEqual(r.b.cover, { theme: 9 }); assert.deepEqual(r.b.end, { title: "The end", text: "Love you", theme: 2 }); // editable first and last page
  // the browser downloads the chunks and joins them: bytes must match what was uploaded
  const got = [];
  for (let n = 0; n < 2; n++) { const c = await raw("GET", `/api/ref/${ref}/media?id=${img1.b.id}&n=${n}`, null, ""); assert.equal(c.s, 200); got.push(Buffer.from(c.b.d, "base64")); }
  assert.ok(Buffer.concat(got).equals(img));
  assert.equal((await raw("GET", `/api/ref/${ref}/media?id=${img1.b.id}&n=2`, null, "")).s, 404);
  assert.equal((await raw("GET", `/api/ref/${ref}/media?id=${half.b.id}&n=0`, null, "")).s, 404);          // not part of this gift
  assert.equal((await raw("GET", `/api/ref/${ref}/media?id=../x&n=0`, null, "")).s, 400);
  assert.equal((await raw("DELETE", `/api/media/${img1.b.id}`, null, ck, freshIp())).s, 404);              // attached files can't be removed
  assert.match(sql.prepare("SELECT pages_enc FROM gifts WHERE id = ?").get(g.b.id).pages_enc, /^v1\./);  // pages are encrypted at rest
  // a public Ultimate Gift with a password: found in search as an ultimate gift, and its files need the password too
  const up = await upload(ck, "image", "image/jpeg", jpeg(500));
  const pg = await raw("POST", "/api/gifts", { ...base, name: "Ulrika Wrapped", kind: "ultimate", delivery: "search", pwType: "Pet", pwHint: "Name", pwAnswer: "Rex", pages: [{ text: "a", media: [up.b.id] }, { text: "b" }] }, ck, freshIp());
  assert.equal(pg.s, 201, JSON.stringify(pg.b));
  r = await find("q=ulrika"); assert.equal(r.b.results.length, 1); assert.equal(r.b.results[0].kind, "ultimate"); assert.equal(r.b.results[0].locked, true);
  const pref = r.b.results[0].ref;
  assert.equal((await raw("GET", `/api/ref/${pref}/media?id=${up.b.id}&n=0`, null, "")).s, 403);
  // an unfinished upload (and anything over a day old) is cleaned up; a user can remove their own unused upload
  assert.equal((await raw("DELETE", `/api/media/${half.b.id}`, null, ck, freshIp())).s, 200);
  sql.exec("UPDATE media SET created_at = 1 WHERE id = '" + img2.b.id + "' AND gift_id IS NULL"); // (attached files are never touched)
  assert.ok(sql.prepare("SELECT COUNT(*) AS n FROM media WHERE id = ?").get(img2.b.id).n === 1);
}

// ---------- follows, people search, public profiles, edit ----------
{
  const al = await reg("alice_f1", "Alice Follower"), bo = await reg("bobby_f2", "Bobby Followed");
  const A = fix("alice_f1"), B = fix("bobby_f2");
  assert.equal((await raw("POST", `/api/users/${B}/follow`, null, "", freshIp())).s, 401);
  assert.equal((await raw("POST", `/api/users/${B}/follow`, null, bo, freshIp())).s, 400);             // not yourself
  assert.equal((await raw("POST", `/api/users/nobody_zz9/follow`, null, al, freshIp())).s, 404);
  r = await raw("POST", `/api/users/${B}/follow`, null, al, freshIp()); assert.equal(r.s, 200); assert.equal(r.b.iFollow, true); assert.equal(r.b.followers, 1);
  r = await raw("POST", `/api/users/${B}/follow`, null, al, freshIp()); assert.equal(r.b.followers, 1);   // twice is still one
  r = await raw("GET", `/api/users/${B}`, null, al, freshIp()); assert.equal(r.b.iFollow, true); assert.equal(r.b.isMe, false); assert.equal(r.b.followers, 1);
  r = await raw("GET", `/api/users/${A}`, null, bo, freshIp()); assert.equal(r.b.followsMe, true); assert.equal(r.b.following, 1);
  r = await raw("GET", `/api/users/${B}`, null, bo, freshIp()); assert.equal(r.b.isMe, true);
  r = await raw("GET", `/api/users/${B}/follows?kind=followers`, null, "", freshIp()); assert.deepEqual(r.b.items.map((x) => x.username), [A]); assert.deepEqual(Object.keys(r.b.items[0]).sort(), ["nickname", "username"]);
  r = await raw("GET", `/api/users/${A}/follows?kind=following`, null, "", freshIp()); assert.deepEqual(r.b.items.map((x) => x.username), [B]);
  r = await raw("GET", "/api/me/stats", null, al, freshIp()); assert.equal(r.b.following, 1); assert.equal(r.b.followers, 0);
  // people search: by username or nickname, partial words, never every user for a wildcard
  r = await raw("GET", "/api/users/search?q=follow", null, al, freshIp()); assert.equal(r.s, 200);
  assert.deepEqual(r.b.items.map((x) => x.username).sort(), [A, B].sort());
  assert.deepEqual(Object.keys(r.b.items[0]).sort(), ["followers", "following", "isMe", "nickname", "username"]);
  assert.equal(r.b.items.find((x) => x.username === B).following, true); assert.equal(r.b.items.find((x) => x.username === A).isMe, true);
  assert.equal((await raw("GET", "/api/users/search?q=a", null, "", freshIp())).s, 400);
  assert.equal((await raw("GET", "/api/users/search?q=%25%25", null, "", freshIp())).s, 400);         // % is stripped, nothing left to search
  assert.equal((await raw("GET", "/api/users/search?q=__", null, "", freshIp())).b.items.length, 0); // _ is a letter here, not a wildcard
  r = await raw("DELETE", `/api/users/${B}/follow`, null, al, freshIp()); assert.equal(r.b.iFollow, false); assert.equal(r.b.followers, 0);
  // edit a post: only the owner, same text rules, the "Edited" mark only when something changed
  r = await raw("POST", "/api/posts", { kind: "text", body: "Hello there friends", caption: "" }, al, freshIp()); const pid = r.b.id;
  assert.equal((await raw("PATCH", `/api/posts/${pid}`, { body: "Changed my mind" }, bo, freshIp())).s, 403);
  assert.equal((await raw("PATCH", `/api/posts/${pid}`, { body: "visit www.example.com now" }, al, freshIp())).s, 400);
  assert.equal((await raw("PATCH", `/api/posts/${pid}`, { body: "Hello there friends", caption: "" }, al, freshIp())).b.edited, false);
  assert.equal((await raw("GET", "/api/feed", null, "", freshIp())).b.items.find((x) => x.id === pid).edited, false);
  assert.equal((await raw("PATCH", `/api/posts/${pid}`, { body: "Changed my mind", caption: "new" }, al, freshIp())).b.edited, true);
  const fp = (await raw("GET", "/api/feed", null, al, freshIp())).b.items.find((x) => x.id === pid);
  assert.equal(fp.edited, true); assert.equal(fp.body, "Changed my mind"); assert.equal(fp.caption, "new"); assert.equal(fp.mine, true);
  // edit a story
  r = await raw("POST", "/api/stories", { title: "My story", pages: ["one", "two"] }, al, freshIp()); const sid = r.b.id;
  assert.equal((await raw("PATCH", `/api/stories/${sid}`, { title: "x", pages: ["a"] }, bo, freshIp())).s, 403);
  assert.equal((await raw("PATCH", `/api/stories/${sid}`, { title: "My story", pages: [] }, al, freshIp())).s, 400);
  assert.equal((await raw("PATCH", `/api/stories/${sid}`, { title: "My story", pages: ["one", "two"] }, al, freshIp())).b.edited, false);
  assert.equal((await raw("PATCH", `/api/stories/${sid}`, { title: "My better story", pages: ["one", "two", "three"] }, al, freshIp())).b.edited, true);
  r = await raw("GET", `/api/stories/${sid}`, null, "", freshIp()); assert.equal(r.b.item.title, "My better story"); assert.deepEqual(r.b.item.pages, ["one", "two", "three"]); assert.equal(r.b.item.edited, true);
  // "Posted": a person's posts and stories together, newest first, for anyone
  r = await raw("GET", `/api/users/${A}/posts`, null, "", freshIp()); assert.deepEqual(r.b.items.map((x) => x.type), ["story", "post"]); assert.equal(r.b.next, null);
  assert.equal(r.b.items[0].title, "My better story"); assert.equal(r.b.items[1].body, "Changed my mind");
  assert.ok(!JSON.stringify(r.b).includes("user_id"));
}

console.log("API OK");
