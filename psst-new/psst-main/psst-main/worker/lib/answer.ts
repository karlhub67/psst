// Forgiving comparison for card-password answers. Pure functions, no secrets, no I/O.
//
// normalizeAnswer("Reading books!")        -> "readingbooks"
// normalizeAnswer("January 9, 2000")       -> "date:2000-01-09"
// normalizeAnswer("01/09/2000")            -> "date:2000-01-09"   (MM/DD/YYYY)
// normalizeAnswer("1-9-2000")              -> "date:2000-01-09"
// normalizeAnswer("25/12/2000")            -> "date:2000-12-25"   (DD/MM only when the day is above 12)

const FOLD: Record<string, string> = { "ß": "ss", "æ": "ae", "œ": "oe", "ø": "o", "đ": "d", "ł": "l", "ð": "d", "þ": "th", "ı": "i" };

const MONTHS: Record<string, number> = {
  january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4, may: 5, june: 6, jun: 6,
  july: 7, jul: 7, august: 8, aug: 8, september: 9, sept: 9, sep: 9, october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
  // Spanish / Filipino spellings that differ from English
  enero: 1, febrero: 2, pebrero: 2, marzo: 3, marso: 3, abril: 4, mayo: 5, junio: 6, hunyo: 6, julio: 7, hulyo: 7, agosto: 8,
  septiembre: 9, setyembre: 9, octubre: 10, oktubre: 10, noviembre: 11, nobyembre: 11, diciembre: 12, disyembre: 12,
};

/** Lower-case, accents removed (José -> jose). Keeps letters, digits and spaces/punctuation for the callers to deal with. */
function fold(input: string): string {
  return input.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[ßæœøđłðþı]/g, (c) => FOLD[c]);
}

function validDate(y: number, m: number, d: number): string | null {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (y < 1000 || y > 2999 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null; // e.g. Feb 30
  return `date:${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** If the WHOLE answer is a calendar date, return "date:YYYY-MM-DD". Otherwise null. */
export function parseDate(raw: string): string | null {
  const s = fold(raw).trim().replace(/\s+/g, " ");
  if (!s) return null;
  let m: RegExpMatchArray | null;

  // 2000-01-09, 2000/1/9, 2000.1.9
  if ((m = s.match(/^(\d{4})[\s/.\-]+(\d{1,2})[\s/.\-]+(\d{1,2})$/))) return validDate(+m[1], +m[2], +m[3]);

  // 01/09/2000, 1-9-2000, 1.9.2000, 1 9 2000. MM/DD first; DD/MM only when the first number can't be a month.
  if ((m = s.match(/^(\d{1,2})[\s/.\-]+(\d{1,2})[\s/.\-]+(\d{4})$/))) {
    const a = +m[1], b = +m[2], y = +m[3];
    if (a <= 12) return validDate(y, a, b);
    return validDate(y, b, a); // a > 12, so a must be the day
  }

  // January 9 2000, Jan. 9th, 2000, 9 January 2000, 9th of January, 2000
  const cleaned = s.replace(/[,.]/g, " ").replace(/\bof\b/g, " ").replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/\s+/g, " ").trim();
  if ((m = cleaned.match(/^([a-z]+) (\d{1,2}) (\d{4})$/)) && MONTHS[m[1]]) return validDate(+m[3], MONTHS[m[1]], +m[2]);
  if ((m = cleaned.match(/^(\d{1,2}) ([a-z]+) (\d{4})$/)) && MONTHS[m[2]]) return validDate(+m[3], MONTHS[m[2]], +m[1]);
  return null;
}

/**
 * What gets hashed and compared. Dates compare by value. Everything else ignores case, accents, spaces and punctuation.
 * Returns "" when there is nothing usable (callers must reject that).
 */
export function normalizeAnswer(raw: string): string {
  const d = parseDate(raw);
  if (d) return d;
  return fold(raw).replace(/[^\p{L}\p{N}]+/gu, "");
}
