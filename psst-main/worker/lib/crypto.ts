// All crypto uses WebCrypto (built into Workers). No secrets are ever written to files.
const te = new TextEncoder();
const td = new TextDecoder();

export const b64 = (u: Uint8Array): string => btoa(String.fromCharCode(...u));
export const unb64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (u: Uint8Array): string => b64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hex = (u: Uint8Array): string => Array.from(u, (b) => b.toString(16).padStart(2, "0")).join("");

export const randomBytes = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n));
/** Unguessable id/token: 192 random bits by default. */
export const randomToken = (prefix: string, bytes = 24): string => `${prefix}_${b64url(randomBytes(bytes))}`;

export async function sha256Hex(s: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", te.encode(s))));
}

export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", te.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, te.encode(message))));
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function aesKey(secret: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", te.encode("psst-aes:" + secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** AES-256-GCM. Output "v1.<iv>.<ciphertext>" (base64). Empty text stays empty. */
export async function encrypt(secret: string, plain: string): Promise<string> {
  if (!plain) return "";
  const iv = randomBytes(12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret), te.encode(plain)));
  return `v1.${b64(iv)}.${b64(ct)}`;
}

export async function decrypt(secret: string, packed: string): Promise<string> {
  if (!packed) return "";
  const [v, iv, ct] = packed.split(".");
  if (v !== "v1" || !iv || !ct) throw new Error("bad ciphertext");
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await aesKey(secret), unb64(ct));
  return td.decode(pt);
}

const PBKDF2_ITER = 100_000; // the maximum Cloudflare Workers allows

async function pbkdf2(password: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey("raw", te.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITER }, key, 256);
  return hex(new Uint8Array(bits));
}

export async function hashPassword(password: string): Promise<{ hash: string; salt: string }> {
  const salt = randomBytes(16);
  return { hash: await pbkdf2(password, salt), salt: b64(salt) };
}

export async function verifyPassword(password: string, hash: string, salt: string): Promise<boolean> {
  return safeEqual(await pbkdf2(password, unb64(salt)), hash);
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
export function randomCode(groups: number, size = 4): string {
  const bytes = randomBytes(groups * size);
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]);
  return Array.from({ length: groups }, (_, g) => chars.slice(g * size, g * size + size).join("")).join("-");
}
