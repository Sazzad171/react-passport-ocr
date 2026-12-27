import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePassportFromOcrText, validatePassportFile } from "../src/core/index.js";
import { findUnconfirmedFields } from "../src/core/vizVerifier.js";

// Made-up holder; never put a real passport in tests or issues.
const checkDigit = (value) =>
  [...value].reduce((sum, char, i) => {
    const n = char === "<" ? 0 : parseInt(char, 36);
    return sum + n * [7, 3, 1][i % 3];
  }, 0) % 10;
const field = (value) => `${value}${checkDigit(value)}`;

const number = field("A01234567");
const birth = field("900115");
const expiry = field("320630");
const optional = field("<<<<<<<<<<<<<<");
const LINE1 = "P<BGDRAHMAN<<KARIM<<<<<<<<<<<<<<<<<<<<<<<<<<";
const LINE2 = `${number}BGD${birth}M${expiry}${optional}${checkDigit(
  number + birth + expiry + optional
)}`;

test("reads every field from a valid MRZ", () => {
  const { data, isPerfect } = parsePassportFromOcrText(`${LINE1}\n${LINE2}`);
  assert.equal(isPerfect, true);
  assert.deepEqual(
    { ...data, dateOfBirth: data.dateOfBirth.getFullYear(), expireDate: data.expireDate.getFullYear() },
    {
      firstName: "KARIM",
      lastName: "RAHMAN",
      gender: "Male",
      dateOfBirth: 1990,
      nationality: "BD",
      documentNumber: "A01234567",
      expireDate: 2032,
    }
  );
});

test("blanks a field whose check digit fails", () => {
  const broken = LINE2.replace("900115", "900116");
  const { data, isPerfect } = parsePassportFromOcrText(`${LINE1}\n${broken}`);
  assert.equal(data.dateOfBirth, null);
  assert.equal(isPerfect, false);
});

test("ignores text without an MRZ", () => {
  assert.equal(parsePassportFromOcrText("HELLO WORLD"), null);
});

test("cross-checks against printed text, not the MRZ itself", () => {
  const { data } = parsePassportFromOcrText(`${LINE1}\n${LINE2}`);
  const printed = "RAHMAN\nKARIM\nA01234567\n15 JAN 1990\n30 JUN 2032";
  assert.deepEqual(findUnconfirmedFields(data, printed), []);
  assert.equal(findUnconfirmedFields(data, `${LINE1}\n${LINE2}`).length, 5);
});

test("rejects unsupported and oversized files", () => {
  assert.match(validatePassportFile({ type: "text/plain", size: 1 }), /JPG/);
  assert.match(validatePassportFile({ type: "image/png", size: 2e6 }, { maxSizeMB: 1 }), /1MB/);
  assert.equal(validatePassportFile({ type: "image/png", size: 10 }), null);
});
