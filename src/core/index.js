/**
 * Framework-independent passport reader. Runs entirely in the browser: the
 * file is never uploaded.
 *
 *   1. OCR the MRZ (2 x 44 characters) with an MRZ-trained Tesseract model and
 *      validate the ICAO 9303 check digits field by field.
 *   2. OCR the printed text with the English model and cross-check names,
 *      passport number and dates against it.
 *
 * The heavy libraries are imported lazily, on the first scan only.
 */
import {
  PASSPORT_SCAN_ERROR,
  PassportScanError,
  validatePassportFile,
} from "./constants.js";

export * from "./constants.js";
export { parsePassportFromOcrText } from "./mrzParser.js";

export const DEFAULT_ASSETS_PATH = "/passport-ocr";

const toAssetsUrl = (assetsPath) =>
  new URL(assetsPath, window.location.href).href.replace(/\/+$/, "");

/**
 * Reads a passport image or PDF.
 *
 * Throws PassportScanError with code INVALID_FILE, UNREADABLE or SCAN_FAILED.
 * See index.d.ts for the result shape.
 */
export const extractPassportData = async (
  file,
  { assetsPath = DEFAULT_ASSETS_PATH, maxSizeMB } = {}
) => {
  const fileError = validatePassportFile(file, { maxSizeMB });
  if (fileError) {
    throw new PassportScanError(PASSPORT_SCAN_ERROR.INVALID_FILE, fileError);
  }

  const assetsUrl = toAssetsUrl(assetsPath);
  const { loadPassportPages } = await import("./imageSource.js");
  const { readMrzFromPages, crossCheckPrintedText } = await import(
    "./mrzOcr.js"
  );
  const { findUnconfirmedFields } = await import("./vizVerifier.js");

  const pages = await loadPassportPages(file, assetsUrl);
  try {
    const mrz = await readMrzFromPages(pages, assetsUrl);
    if (!mrz) throw new PassportScanError(PASSPORT_SCAN_ERROR.UNREADABLE);

    const { data, invalidFields, isCompositeValid } = mrz.reading;
    const unconfirmedFields = await crossCheckPrintedText(
      mrz.page,
      (text) => findUnconfirmedFields(data, text),
      assetsUrl
    );

    return {
      data,
      invalidFields,
      unconfirmedFields,
      isPerfect:
        isCompositeValid &&
        invalidFields.length === 0 &&
        unconfirmedFields.length === 0,
    };
  } finally {
    pages.forEach((page) => page.dispose());
  }
};
