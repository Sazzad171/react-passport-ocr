import { PASSPORT_SCAN_ERROR, PassportScanError } from "./constants.js";
import {
  buildPrintedTextCanvas,
  buildScanCanvas,
  CROP_TOP_FRACTIONS,
} from "./imageSource.js";
import { parsePassportFromOcrText } from "./mrzParser.js";

// Tesseract loads these inside a web worker, so absolute URLs are required.
const getOcrPaths = (assetsUrl) => ({
  workerPath: `${assetsUrl}/worker.min.js`,
  corePath: assetsUrl,
  langPath: assetsUrl,
});

const MRZ_CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<";

const loadTesseract = async () => {
  const tesseract = await import("tesseract.js");
  return tesseract.default ?? tesseract;
};

/** `getParameters(PSM)` returns the Tesseract parameters for the worker. */
const createOcrWorker = async (assetsUrl, language, getParameters) => {
  try {
    const { createWorker, OEM, PSM } = await loadTesseract();
    const worker = await createWorker(language, OEM.LSTM_ONLY, getOcrPaths(assetsUrl));
    await worker.setParameters(getParameters(PSM));
    return { worker, PSM };
  } catch (error) {
    throw new PassportScanError(PASSPORT_SCAN_ERROR.SCAN_FAILED, error?.message);
  }
};

const recognizeCanvas = async (worker, canvas) => {
  try {
    const result = await worker.recognize(canvas, {}, { text: true });
    return result?.data?.text ?? "";
  } catch (error) {
    throw new PassportScanError(PASSPORT_SCAN_ERROR.SCAN_FAILED, error?.message);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
};

// Crops tried again in black/white when the normal (contrast-enhanced) crops
// found no MRZ at all, e.g. an MRZ on a strong background pattern.
const BINARY_CROP_TOP_FRACTIONS = [0.55, 0];

/**
 * Runs MRZ OCR over the decoded pages (tight MRZ crop first, wider crops
 * after). Stops at the first perfect reading - or one where every check
 * digit field is trusted - otherwise returns the best partial one:
 * { reading, page } or null when no passport MRZ was found.
 */
export const readMrzFromPages = async (pages, assetsUrl) => {
  const { worker } = await createOcrWorker(assetsUrl, "mrz", (PSM) => ({
    tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
    tessedit_char_whitelist: MRZ_CHARSET,
  }));
  let best = null;

  // Returns true when the search can stop.
  const tryCrop = async (page, cropTop, isBinary) => {
    const text = await recognizeCanvas(
      worker,
      buildScanCanvas(page, cropTop, { isBinary })
    );
    const reading = parsePassportFromOcrText(text);
    if (!reading) return false;
    if (!best || reading.score > best.reading.score) best = { reading, page };
    return reading.isPerfect || reading.isGoodEnough;
  };

  try {
    for (const page of pages) {
      for (const cropTop of CROP_TOP_FRACTIONS) {
        if (await tryCrop(page, cropTop, false)) return best;
      }
    }
    if (best) return best;
    for (const page of pages) {
      for (const cropTop of BINARY_CROP_TOP_FRACTIONS) {
        if (await tryCrop(page, cropTop, true)) return best;
      }
    }
    return best;
  } finally {
    worker.terminate().catch(() => {});
  }
};

/**
 * Reads the printed (non-MRZ) text of a page with the English model and
 * passes it to `findUnconfirmed(text)`. A second pass with another page
 * layout mode only runs when the first one left values unconfirmed (the two
 * modes catch different fields on security-pattern backgrounds).
 * Returns the unconfirmed keys; if OCR can't run, everything is unconfirmed.
 */
export const crossCheckPrintedText = async (
  page,
  findUnconfirmed,
  assetsUrl
) => {
  let worker;
  try {
    const ocr = await createOcrWorker(assetsUrl, "eng", (PSM) => ({
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
    }));
    worker = ocr.worker;
    let text = await recognizeCanvas(worker, buildPrintedTextCanvas(page));
    let unconfirmed = findUnconfirmed(text);
    if (unconfirmed.length) {
      await worker.setParameters({ tessedit_pageseg_mode: ocr.PSM.AUTO });
      const secondPassText = await recognizeCanvas(
        worker,
        buildPrintedTextCanvas(page)
      );
      text = `${text}\n${secondPassText}`;
      unconfirmed = findUnconfirmed(text);
    }
    return unconfirmed;
  } catch (error) {
    return findUnconfirmed("");
  } finally {
    worker?.terminate().catch(() => {});
  }
};
