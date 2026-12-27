import { parse as parseMrz } from "mrz";
import { mrzCountryToAlpha2 } from "./countryCodes.js";

// Passport MRZ (ICAO 9303 TD3) = 2 lines x 44 characters. Parsing and check
// digit validation are done by the `mrz` package (with `autocorrect`, which
// fixes O/0, I/1 ... confusions based on each field's allowed characters).
// This file only finds the MRZ lines in noisy OCR text and decides, field by
// field, which values can be trusted.
const TD3_LINE_LENGTH = 44;

// OCR often glues a few stray characters (page border, background pattern) to
// the start / end of an MRZ line, e.g. "0A1238..." or "...033050XJ0".
const MAX_STRAY_CHARS = 6;
// Line 1 starts with "P" + subtype ("<" or a letter) + 3-char issuing state.
const LINE1_START = /P[A-Z<][A-Z0-9]{3}/g;
// Shortest useful line 1: header (5) + a name.
const MIN_LINE1_CHARS = 10;
// Line 2 positions 0-27 hold every field the form needs (passport no,
// nationality, date of birth, sex, expiry). A line cut off after that (photo
// edge, tilt, glare) is still usable; the rest is padded with "<".
const MIN_LINE2_CHARS = 28;

// A result is only used when at least this many of the check-digit protected
// fields (passport no, date of birth, expiry) are valid. Below that it is
// almost certainly not a readable passport MRZ (or just OCR noise).
const MIN_TRUSTED_CHECKED_FIELDS = 2;

function range(from, to) {
  return Array.from({ length: to - from }, (_, i) => from + i);
}

/**
 * Names end at the first run of 3+ "<" (only "<" and "<<" separate name
 * parts). Anything after it is filler, or noise OCR picked up there (e.g.
 * from a tilted photo) that must not become a fake given name.
 */
const removeNameFieldNoise = (line1) => {
  const nameField = line1.slice(5);
  const fillerStart = nameField.search(/<<</);
  if (fillerStart < 0) return line1;
  return `${line1.slice(0, 5)}${nameField.slice(0, fillerStart)}`.padEnd(
    TD3_LINE_LENGTH,
    "<"
  );
};

const toLine1 = (value) =>
  removeNameFieldNoise(
    value.slice(0, TD3_LINE_LENGTH).padEnd(TD3_LINE_LENGTH, "<")
  );

/**
 * Possible 44-char line-1 values inside an OCR line: one per place where a
 * passport header ("P" + subtype + state) starts. When OCR lost the "P<" at
 * the start (photo cropped at the edge), the header is rebuilt from the
 * nationality read on line 2: "BGDUDDIN<<MD<MOHI" -> "P<BGDUDDIN<<MD<MOHI".
 */
const getLine1Candidates = (line, nationality) => {
  if (
    !line ||
    line.length < MIN_LINE1_CHARS ||
    line.length > TD3_LINE_LENGTH + MAX_STRAY_CHARS
  ) {
    return [];
  }
  const candidates = [...line.matchAll(LINE1_START)].map((match) =>
    toLine1(line.slice(match.index))
  );
  if (!candidates.length && /^[A-Z]{3}$/.test(nationality)) {
    const stateStart = line.indexOf(nationality);
    const nameField = stateStart >= 0 ? line.slice(stateStart + 3) : "";
    // Only when the header is missing at the very start of the line (lost,
    // or 1-2 noise characters) - never when another document type is there
    // (I< identity card, V< visa, A< / C< ...): those are not passports.
    const prefix = stateStart > 0 ? line.slice(0, stateStart) : "";
    const isOtherDocument = /^[ACIV][A-Z<]$/.test(prefix);
    // The rebuilt line must look like a name field: letters, then "<<".
    if (
      stateStart >= 0 &&
      stateStart <= 2 &&
      !isOtherDocument &&
      /^[A-Z]+(<[A-Z]+)*<</.test(nameField)
    ) {
      candidates.push(toLine1(`P<${line.slice(stateStart)}`));
    }
  }
  return candidates;
};

// Line 2 core: nationality(3) dob(6) chk(1) sex(1) expiry(6) chk(1), digits
// possibly misread as look-alike letters (fixed later by `autocorrect`).
const DIGIT_LIKE = "[0-9OQDILZSGB]";
const LINE2_CORE = new RegExp(
  `[A-Z0-9<]{3}${DIGIT_LIKE}{7}[MF<]${DIGIT_LIKE}{7}`,
  "y"
);
const LINE2_CORE_START = 10; // nationality position in line 2
const MIN_LINE2_CORE_CHARS = 18;
const MAX_ANCHORED_LINE_CHARS = 60;

/**
 * Line 2 aligned on its core block wherever it appears in the OCR line, so
 * characters lost / added at the start (cropped photo, "EH0" read as "J")
 * only cost the passport number (it gets "<" padding -> not trusted).
 */
const getAnchoredLine2Candidates = (line) => {
  if (line.length > MAX_ANCHORED_LINE_CHARS) return [];
  const candidates = [];
  for (let i = 0; i <= line.length - MIN_LINE2_CORE_CHARS; i++) {
    LINE2_CORE.lastIndex = i;
    if (!LINE2_CORE.test(line)) continue;
    const before = line
      .slice(Math.max(0, i - LINE2_CORE_START), i)
      .padStart(LINE2_CORE_START, "<");
    const after = line
      .slice(i)
      .padEnd(TD3_LINE_LENGTH - LINE2_CORE_START, "<")
      .slice(0, TD3_LINE_LENGTH - LINE2_CORE_START);
    candidates.push(before + after);
  }
  return candidates;
};

/**
 * 44-char versions of an OCR'd line 2. Line 2 is covered by check digits, so
 * the correctly aligned candidate scores best:
 *  - too long  -> every 44-char window (stray characters at the edges)
 *  - too short -> left-aligned (end of the line cut off / lost) and, when only
 *                 a few characters are missing, right-aligned
 *  - any       -> aligned on the nationality/dob/sex/expiry block
 * Fields that end up misaligned fail their check digit -> blank.
 */
const getLine2Candidates = (line) => {
  const candidates = getAnchoredLine2Candidates(line);
  if (
    line.length >= MIN_LINE2_CHARS &&
    line.length <= TD3_LINE_LENGTH + MAX_STRAY_CHARS
  ) {
    if (line.length < TD3_LINE_LENGTH) {
      candidates.push(line.padEnd(TD3_LINE_LENGTH, "<"));
      if (line.length >= TD3_LINE_LENGTH - MAX_STRAY_CHARS) {
        candidates.push(line.padStart(TD3_LINE_LENGTH, "<"));
      }
    } else {
      range(0, line.length - TD3_LINE_LENGTH + 1).forEach((start) =>
        candidates.push(line.slice(start, start + TD3_LINE_LENGTH))
      );
    }
  }
  return [...new Set(candidates)];
};

// Line 1 of a non-passport document: I< / A< / C< identity cards, V< visas,
// followed by a real country code (so OCR noise like "ILRES..." doesn't count).
const OTHER_DOCUMENT_START = /^.{0,2}[ACIV][A-Z<]([A-Z]{3})[A-Z<]/;
const isOtherDocumentLine = (line) => {
  const match = OTHER_DOCUMENT_START.exec(line ?? "");
  return !!match && !!mrzCountryToAlpha2(match[1]);
};

/**
 * Finds candidate MRZ line pairs in raw OCR output: [line1, line2,
 * isLine1Missing]. Lines are cleaned down to the MRZ alphabet first. Line 1
 * is looked for in the line above line 2, or two lines above (OCR sometimes
 * puts a noise line in between). When no line 1 is found at all, line 2 is
 * still used with an empty name field (names stay blank).
 */
export const findTd3LinePairs = (ocrText) => {
  const lines = String(ocrText ?? "")
    .split(/\r?\n/)
    .map((line) => line.toUpperCase().replace(/[^A-Z0-9<]/g, ""))
    .filter((line) => line.length > 0);

  const pairs = [];
  lines.forEach((line, i) => {
    // Line 2 of another document type (visa, ID card ...) is never used.
    if (isOtherDocumentLine(lines[i - 1])) return;
    getLine2Candidates(line).forEach((line2) => {
      const nationality = line2.slice(LINE2_CORE_START, LINE2_CORE_START + 3);
      const line1Candidates = [lines[i - 1], lines[i - 2]].flatMap((above) =>
        getLine1Candidates(above, nationality)
      );
      line1Candidates.forEach((line1) => pairs.push([line1, line2, false]));
      if (!line1Candidates.length) {
        pairs.push([toLine1(`P<${nationality}`), line2, true]);
      }
    });
  });
  return pairs;
};

// Plausible date ranges (a check digit alone can pass by chance, 1 in 10).
const MAX_AGE_YEARS = 120;
const EXPIRY_YEARS_BACK = 20;
const EXPIRY_YEARS_AHEAD = 11; // passports are valid for at most 10 years

/**
 * MRZ dates are YYMMDD. Returns a local-midnight Date, or null when it is not
 * a real / plausible date for that field.
 */
const parseMrzDate = (value, kind) => {
  if (!/^\d{6}$/.test(String(value ?? ""))) return null;
  const yy = Number(value.slice(0, 2));
  const month = Number(value.slice(2, 4));
  const day = Number(value.slice(4, 6));
  const today = new Date();
  const thisYear = today.getFullYear();

  let year = 2000 + yy;
  // A birth date can't be in the future -> it belongs to the 1900s.
  if (kind === "birth" && year > thisYear) year -= 100;

  const date = new Date(year, month - 1, day);
  const isRealDate =
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day;
  if (!isRealDate) return null;

  const isPlausible =
    kind === "birth"
      ? date <= today && year >= thisYear - MAX_AGE_YEARS
      : year >= thisYear - EXPIRY_YEARS_BACK &&
        year <= thisYear + EXPIRY_YEARS_AHEAD;
  return isPlausible ? date : null;
};

// A passport number is 6-9 letters/digits padded with "<" at the end only.
// Leading "<" means the start of line 2 was lost and padded back -> the
// value can't be trusted even if its check digit happens to match.
const DOCUMENT_NUMBER_FIELD = /^[A-Z0-9]{6,9}<*$/;

const toNameText = (value) =>
  String(value ?? "")
    .replace(/[^A-Z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * Parses one line pair. Each passenger field is either a trusted value or
 * null (could not be read reliably -> leave it blank).
 *
 * Returns null when the pair is not a passport MRZ at all, otherwise:
 *   { data, invalidFields, isCompositeValid, isPerfect, isGoodEnough, score }
 */
export const parseMrzLines = (line1, line2, isLine1Missing = false) => {
  let result;
  try {
    result = parseMrz([line1, line2], { autocorrect: true });
  } catch (error) {
    return null; // wrong length / not an MRZ
  }
  const { fields, details } = result;
  if (result.format !== "TD3" || !String(fields.documentCode).startsWith("P")) {
    return null;
  }

  const isValid = (field) =>
    details.find((detail) => detail.field === field)?.valid === true;
  const isChecked = (field) => isValid(field) && isValid(`${field}CheckDigit`);

  const documentNumber =
    isChecked("documentNumber") &&
    DOCUMENT_NUMBER_FIELD.test(line2.slice(0, 9))
      ? String(fields.documentNumber).replace(/</g, "")
      : null;
  const dateOfBirth = isChecked("birthDate")
    ? parseMrzDate(fields.birthDate, "birth")
    : null;
  const expireDate = isChecked("expirationDate")
    ? parseMrzDate(fields.expirationDate, "expiry")
    : null;
  const gender =
    fields.sex === "male" ? "Male" : fields.sex === "female" ? "Female" : null;
  const nationality = isValid("nationality")
    ? mrzCountryToAlpha2(fields.nationality)
    : null;
  // Names have no check digit; they are cross-checked with the printed page.
  const lastName = toNameText(fields.lastName) || null;
  const firstName = toNameText(fields.firstName) || null;

  const data = {
    firstName,
    lastName,
    gender,
    dateOfBirth,
    nationality, // ISO alpha-2
    documentNumber,
    expireDate,
  };
  const invalidFields = Object.keys(data).filter((key) => !data[key]);
  const trustedCheckedFields = [documentNumber, dateOfBirth, expireDate].filter(
    Boolean
  ).length;
  const isCompositeValid = isValid("compositeCheckDigit");

  if (trustedCheckedFields < MIN_TRUSTED_CHECKED_FIELDS) return null;
  // Without line 1 there is less structure to rely on: the nationality on
  // line 2 must be a real country too.
  if (isLine1Missing && !nationality) return null;

  return {
    data,
    invalidFields,
    isCompositeValid,
    // Every field trusted AND the composite check digit (covers the whole
    // line 2) is valid.
    isPerfect: invalidFields.length === 0 && isCompositeValid,
    // All check-digit fields trusted: other crops are unlikely to do better.
    isGoodEnough: trustedCheckedFields === 3 && !!(lastName || firstName),
    score:
      trustedCheckedFields * 10 +
      (isCompositeValid ? 5 : 0) +
      (Object.keys(data).length - invalidFields.length),
  };
};

/**
 * Raw OCR text -> the best MRZ reading in it (see parseMrzLines), or null
 * when no passport MRZ could be found.
 */
export const parsePassportFromOcrText = (ocrText) => {
  let best = null;
  for (const [line1, line2, isLine1Missing] of findTd3LinePairs(ocrText)) {
    const candidate = parseMrzLines(line1, line2, isLine1Missing);
    if (!candidate) continue;
    if (candidate.isPerfect) return candidate;
    if (!best || candidate.score > best.score) best = candidate;
  }
  return best;
};
