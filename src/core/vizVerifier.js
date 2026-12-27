// Cross-checks values read from the MRZ against the printed part of the
// passport page (the "visual inspection zone", VIZ), read with a normal
// English OCR model.
//
// Labels differ per country and language ("Surname", "Nom", "বংশগত নাম ..."),
// so instead of pairing labels with values, every MRZ value is searched for
// anywhere in the printed text. A value that can't be found is reported as
// "unconfirmed" and the user is asked to cross-check it.

// Month names / abbreviations seen on passports (EN, FR, ES, DE ...).
const MONTHS = {
  JAN: 1, JANV: 1, ENE: 1,
  FEB: 2, FEV: 2, FEVR: 2,
  MAR: 3, MARS: 3, MAER: 3, MRZ: 3,
  APR: 4, AVR: 4, AVRIL: 4, ABR: 4,
  MAY: 5, MAI: 5,
  JUN: 6, JUIN: 6,
  JUL: 7, JUIL: 7,
  AUG: 8, AOU: 8, AOUT: 8, AGO: 8,
  SEP: 9, SEPT: 9, SET: 9,
  OCT: 10, OKT: 10,
  NOV: 11,
  DEC: 12, DIC: 12, DEZ: 12,
};

/**
 * The page OCR also reads the MRZ itself; those lines must not "confirm" the
 * MRZ values. Drops lines that contain "<" (or how OCR misreads it), a long
 * unbroken run of characters (MRZ lines have no spaces), or mostly single
 * characters (wide MRZ font read letter by letter).
 */
const removeMrzLines = (text) =>
  String(text ?? "")
    .split(/\r?\n/)
    .filter((line) => {
      if (/[<«‹]/.test(line)) return false;
      const tokens = line.split(/[^A-Za-z0-9]+/).filter(Boolean);
      if (tokens.some((token) => token.length >= 20)) return false;
      return tokens.filter((token) => token.length === 1).length < 12;
    })
    .join("\n");

/** Upper-case, accents removed, everything except A-Z / 0-9 -> space. */
const normalizeText = (text) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();

// OCR mixes these up in printed text too; compare them as equal.
const normalizeLookAlikes = (value) =>
  value.replace(/O/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/B/g, "8");

const editDistance = (a, b) => {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        previous + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      previous = current;
    }
  }
  return row[b.length];
};

/** Every word of the MRZ name must appear in the printed text (1 typo allowed for longer words). */
const isNameConfirmed = (name, words) =>
  normalizeText(name)
    .split(" ")
    .filter(Boolean)
    .every((part) =>
      words.some(
        (word) =>
          word === part || (part.length >= 5 && editDistance(word, part) <= 1)
      )
    );

const isDocumentNumberConfirmed = (documentNumber, compactText) =>
  normalizeLookAlikes(compactText).includes(
    normalizeLookAlikes(normalizeText(documentNumber).replace(/ /g, ""))
  );

/** All day/month/year combinations printed on the page, e.g. "19 JAN 2007", "31 DEC/DEC 91", "17.03.1995". */
const findPrintedDates = (text) => {
  const dates = [];
  const add = (day, month, year) => {
    const d = Number(day);
    if (!month || d < 1 || d > 31) return;
    dates.push({ day: d, month, year: String(year) });
  };

  const monthNames = /(\d{1,2}) ?([A-Z]{3,5})(?: ([A-Z]{3,5}))? ?(\d{4}|\d{2})(?!\d)/g;
  for (const [, day, name1, name2, year] of text.matchAll(monthNames)) {
    add(day, MONTHS[name1] ?? MONTHS[name2], year);
  }
  const numeric = /(?<!\d)(\d{1,2}) (\d{1,2}) (\d{4}|\d{2})(?!\d)/g;
  for (const [, day, month, year] of text.matchAll(numeric)) {
    const m = Number(month);
    if (m >= 1 && m <= 12) add(day, m, year);
  }
  return dates;
};

const isDateConfirmed = (date, printedDates) => {
  if (!(date instanceof Date)) return false;
  const fullYear = String(date.getFullYear());
  return printedDates.some(
    (printed) =>
      printed.day === date.getDate() &&
      printed.month === date.getMonth() + 1 &&
      (printed.year === fullYear || printed.year === fullYear.slice(2))
  );
};

/**
 * Returns the keys of MRZ values (out of names, passport number and dates)
 * that could NOT be found on the printed page. Missing (null) values are
 * skipped; those are already reported as unreadable.
 */
export const findUnconfirmedFields = (data, printedText) => {
  const text = normalizeText(removeMrzLines(printedText));
  const words = text.split(" ").filter(Boolean);
  const compactText = text.replace(/ /g, "");
  const printedDates = findPrintedDates(text);

  const checks = {
    lastName: () => isNameConfirmed(data.lastName, words),
    firstName: () => isNameConfirmed(data.firstName, words),
    documentNumber: () =>
      isDocumentNumberConfirmed(data.documentNumber, compactText),
    dateOfBirth: () => isDateConfirmed(data.dateOfBirth, printedDates),
    expireDate: () => isDateConfirmed(data.expireDate, printedDates),
  };

  return Object.keys(checks).filter((key) => data[key] && !checks[key]());
};
