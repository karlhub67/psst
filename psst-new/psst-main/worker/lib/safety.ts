// Text safety for the public feed, comments, usernames and nicknames. Pure functions, no I/O, no secrets.
//
// This is a best-effort filter, not a guarantee: it stops the obvious cases (links, files, contact details,
// threats, sexual or hateful words, including common disguises like "f u c k" or "fuuuck"). Reports and
// auto-hiding back it up. Everything here is plain text, there is no photo or file upload anywhere.

const FOLD: Record<string, string> = { "ß": "ss", "æ": "ae", "œ": "oe", "ø": "o", "đ": "d", "ł": "l", "ð": "d", "þ": "th", "ı": "i" };
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", "$": "s", "!": "i", "|": "i", "€": "e", "+": "t" };

/** Words that are never allowed, found anywhere inside a single word ("fuckyou", "bigshit"). Long enough not to hit normal words. */
const STRONG = [
  "fuck", "shit", "bitch", "cunt", "nigga", "nigger", "faggot", "pussy", "whore", "slut", "porn", "blowjob", "handjob", "dildo",
  "masturbat", "pedophil", "kantot", "putang", "tangina", "pekpek", "burat", "jakol", "bullshit", "motherfuck",
  "nigg", "asshole", "dickhead", "bastard", "cumshot", "jizz", "bukkake", "gangbang", "threesome", "orgy", "deepthroat",
  "porno", "pornhub", "xvideos", "xnxx", "rule34", "shemale", "wetback", "towelhead",
  "bayag", "libog", "iyot", "hindot", "salsal", "puki",
];
/** Words that are only blocked as a whole word (they appear inside normal words otherwise). */
const WEAK = new Set([
  "ass", "dick", "cock", "sex", "sexy", "nude", "nudes", "naked", "tits", "boobs", "anal", "cum", "horny", "orgasm", "xxx", "hentai", "milf",
  "onlyfans", "escort", "hooker", "prostitute", "incest", "pedo", "molest", "rape", "rapist", "kys", "retard", "retarded", "fag", "tranny",
  "chink", "kike", "spic", "coon", "damn", "wtf", "stfu", "fck", "fuk", "fcuk", "sh1t", "btch", "dik", "suicide", "nazi", "heil", "genocide", "gago", "bobo", "tanga", "ulol", "puta", "pokpok", "kupal", "tarantado", "pakyu", "tite", "lastog", "engot", "slutty",
]);

/** "fuck" -> /f+u+c+k+/ so stretched words ("fuuuck") still match. */
const stretch = (w: string) => Array.from(w).map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "+").join("");
const STRONG_RE = STRONG.map((w) => new RegExp(stretch(w)));
const WEAK_RE = [...WEAK].map((w) => new RegExp("^" + stretch(w) + "$"));

function fold(input: string): string {
  return input.normalize("NFKD").replace(/[̀-ͯ​-‏⁠﻿]/g, "").toLowerCase().replace(/[ßæœøđłðþı]/g, (c) => FOLD[c]);
}

/** Words in the text. With leet=true, look-alike characters are mapped back to letters (5hit -> shit). Runs of single letters are joined ("f u c k"). */
function words(input: string, leet: boolean): string[] {
  const folded = fold(input);
  const mapped = leet ? Array.from(folded).map((c) => LEET[c] ?? c).join("") : folded;
  const raw = mapped.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const out: string[] = [];
  let run = "";
  for (const w of raw) {
    if (Array.from(w).length === 1) { run += w; continue; }
    if (run.length >= 3) out.push(run);
    run = "";
    out.push(w);
  }
  if (run.length >= 3) out.push(run);
  return out;
}

/** True when the text contains a word we never allow. */
export function hasBadWord(input: string): boolean {
  for (const leet of [false, true]) {
    for (const w of words(input, leet)) {
      if (WEAK_RE.some((r) => r.test(w)) || STRONG_RE.some((r) => r.test(w))) return true;
    }
  }
  const flat = fold(input).replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ");
  return /\b(?:son of a bitch|go to hell|kill yourself|kill urself|hang yourself|die in a fire)\b/.test(flat);
}

const TLD = "com|net|org|io|ph|ly|gg|xyz|info|biz|ru|cn|app|dev|link|site|online|shop|store|vip";
const LINK_RES = [
  /(?:https?|ftp|file|data|javascript|mailto|tel):/i,
  /\bwww\s*\./i,
  new RegExp(`\\b[a-z0-9][a-z0-9-]*\\.(?:${TLD})\\b`, "i"),
  /\bdot\s*(?:com|net|org|ph)\b|\(\s*dot\s*\)|\[\s*dot\s*\]/i,
  /\bbit\s*\.\s*ly\b|\bt\s*\.\s*me\b|\bwa\s*\.\s*me\b/i,
];
const FILE_RE = /\b[\w-]+\.(?:jpe?g|png|gif|webp|bmp|heic|svg|mp4|mov|avi|mkv|webm|mp3|wav|pdf|docx?|zip|rar|apk|exe)\b/i;
const MARKUP_RES = [/!\s*\[/, /\]\s*\(/, /<\s*\/?\s*[a-z!]/i, /\bimg\b\s*src/i, /&(?:lt|gt|#\d+|#x[0-9a-f]+);/i];

/** Why this text isn't allowed in a post or comment, or null when it is fine. */
export function checkPostText(input: string): string | null {
  const text = input.normalize("NFKC");
  if (LINK_RES.some((r) => r.test(text))) return "Links aren't allowed.";
  if (FILE_RE.test(text) || MARKUP_RES.some((r) => r.test(text))) return "Photos, files and code aren't allowed. Text only.";
  if (/@\s*[a-z0-9_.]{2,}/i.test(text)) return "Emails, @handles and mentions aren't allowed.";
  if (/(?:\+?\d[\s().\-_]?){9,}/.test(text)) return "Please don't share phone numbers or other contact details.";
  if (hasBadWord(text)) return "That includes a word that isn't allowed here.";
  const flat = fold(text).replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ");
  if (/\b(?:kill|rape|stab)\s+(?:you|u|him|her|them|yourself|urself)\b/.test(flat)) return "Threats aren't allowed.";
  return null;
}

export const RESERVED_USERNAMES = new Set([
  "admin", "administrator", "moderator", "support", "helpdesk", "official", "staff", "system", "service", "psst", "psstapp", "psstteam",
  "security", "owner", "root", "anonymous", "deleted", "unknown", "nobody", "everyone", "mystery", "sender", "recipient",
]);

/** Names that pretend to be the service or its staff. */
const IMPERSONATION = /admin|moderator|helpdesk|official|psst|support/;
const impersonates = (name: string) => IMPERSONATION.test(fold(name).replace(/[^a-z]/g, ""));

export type Checked = { ok: true; value: string } | { ok: false; error: string };

/** Usernames: one person per name (the database enforces that), all lower case, letters and numbers only, 8-20, start with a letter. */
export function validUsername(raw: string): Checked {
  const v = raw.trim().toLowerCase();
  if (!/^[a-z][a-z0-9]{7,19}$/.test(v)) return { ok: false, error: "Username: 8-20 lowercase letters or numbers, starting with a letter. No spaces or symbols." };
  if (RESERVED_USERNAMES.has(v) || impersonates(v)) return { ok: false, error: "That username isn't available." };
  if (hasBadWord(v) || LINK_RES.some((r) => r.test(v))) return { ok: false, error: "That username isn't allowed. Pick another." };
  return { ok: true, value: v };
}

/** Nicknames: 8-20 characters, letters, numbers, spaces and . _ ' - only, nothing disturbing, no links. */
export function validNickname(raw: string): Checked {
  const v = raw.normalize("NFKC").trim().replace(/\s+/g, " ");
  const len = Array.from(v).length;
  if (len < 8 || len > 20) return { ok: false, error: "Nickname: 8-20 characters." };
  if (!/^[\p{L}\p{N}][\p{L}\p{N} ._'-]*$/u.test(v)) return { ok: false, error: "Nickname: letters, numbers, spaces and . _ ' - only." };
  if ((v.match(/\p{L}/gu) ?? []).length < 3) return { ok: false, error: "Nickname needs at least 3 letters." };
  if (/(.)\1{3,}/u.test(v)) return { ok: false, error: "Too many repeated characters." };
  if (RESERVED_USERNAMES.has(v.toLowerCase().replace(/[^a-z]/g, "")) || impersonates(v) || hasBadWord(v) || LINK_RES.some((r) => r.test(v)) || FILE_RE.test(v)) {
    return { ok: false, error: "That nickname isn't allowed. Pick another." };
  }
  return { ok: true, value: v };
}

/** Why this bio or hobbies text isn't allowed on a profile, or null when it is fine. Same rules as posts (no slurs, swearing, porn, threats, links, contact details). */
export function checkProfileText(input: string): string | null {
  const text = input.trim();
  return text ? checkPostText(text) : null;
}
