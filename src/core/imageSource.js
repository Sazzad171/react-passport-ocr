import { PASSPORT_SCAN_ERROR, PassportScanError } from "./constants.js";

// The MRZ sits at the bottom of the photo page. Try progressively larger
// areas (as a fraction of the image height, measured from the top edge of
// the crop) so a tight crop is used first and the full page is the fallback.
const CROP_TOP_FRACTIONS = [0.7, 0.55, 0.4, 0];
const TARGET_WIDTH = 1600;
const MAX_PDF_PAGES = 2;

const isPdf = (file) =>
  file.type === "application/pdf" || /\.pdf$/i.test(file.name || "");

const loadImageElement = (file) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Image could not be decoded"));
    };
    img.src = url;
  });

const loadImage = async (file) => {
  if (typeof createImageBitmap === "function") {
    try {
      // Honors EXIF orientation, so phone photos are upright.
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        dispose: () => bitmap.close?.(),
      };
    } catch (_) {
      // fall through to <img> decoding
    }
  }
  const img = await loadImageElement(file);
  return {
    source: img,
    width: img.naturalWidth,
    height: img.naturalHeight,
    dispose: () => {},
  };
};

const loadPdfPages = async (file, assetsUrl) => {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = `${assetsUrl}/pdf.worker.min.mjs`;

  const data = await file.arrayBuffer();
  const pdf = await pdfjs.getDocument({ data, isEvalSupported: false })
    .promise;
  const pages = [];
  try {
    const pageCount = Math.min(pdf.numPages, MAX_PDF_PAGES);
    for (let i = 1; i <= pageCount; i++) {
      const page = await pdf.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(Math.max(TARGET_WIDTH / base.width, 1), 4);
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const context = canvas.getContext("2d");
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: context, viewport }).promise;

      pages.push({
        source: canvas,
        width: canvas.width,
        height: canvas.height,
        dispose: () => {
          canvas.width = 0;
          canvas.height = 0;
        },
      });
    }
  } finally {
    pdf.destroy?.();
  }
  return pages;
};

/**
 * Decodes the uploaded file into drawable "pages":
 * one for an image, up to the first two for a PDF.
 */
export const loadPassportPages = async (file, assetsUrl) => {
  try {
    return isPdf(file) ? await loadPdfPages(file, assetsUrl) : [await loadImage(file)];
  } catch (error) {
    // Corrupt / password-protected PDF, undecodable image, etc.
    throw new PassportScanError(
      PASSPORT_SCAN_ERROR.UNREADABLE,
      error?.message
    );
  }
};

// Grayscale + contrast stretch (2nd..98th percentile). Keeps MRZ characters
// crisp on photos with uneven lighting; the OCR model works on gray images.
const enhanceContrast = (context, width, height) => {
  const image = context.getImageData(0, 0, width, height);
  const px = image.data;
  const histogram = new Uint32Array(256);

  for (let i = 0; i < px.length; i += 4) {
    const gray = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
    px[i] = px[i + 1] = px[i + 2] = gray;
    histogram[gray | 0]++;
  }

  const total = width * height;
  let low = 0;
  let high = 255;
  for (let sum = 0; low < 255 && (sum += histogram[low]) < total * 0.02; low++);
  for (let sum = 0; high > 0 && (sum += histogram[high]) < total * 0.02; high--);
  if (high - low < 20) {
    context.putImageData(image, 0, 0);
    return;
  }

  const scale = 255 / (high - low);
  for (let i = 0; i < px.length; i += 4) {
    const v = Math.max(0, Math.min(255, (px[i] - low) * scale));
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  context.putImageData(image, 0, 0);
};

/**
 * Draws the part of the page from `cropTopFraction` down to the bottom,
 * scaled to `targetWidth`, on a white canvas.
 */
const drawPageArea = (page, cropTopFraction, targetWidth) => {
  const sy = Math.floor(page.height * cropTopFraction);
  const sh = page.height - sy;
  const scale = Math.min(Math.max(targetWidth / page.width, 0.25), 3);
  const width = Math.max(1, Math.round(page.width * scale));
  const height = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(
    page.source,
    0,
    sy,
    page.width,
    sh,
    0,
    0,
    width,
    height
  );
  return { canvas, context };
};

// Printed text (names, dates ...) sits on a light security pattern. Turning
// the page into pure black/white with a dark threshold removes the pattern
// and keeps the (darker) printed text.
const PRINTED_TEXT_WIDTH = 2000;
const MAX_TEXT_THRESHOLD = 110;

/** Otsu threshold of a grayscale histogram, capped so only dark ink survives. */
const getTextThreshold = (histogram, total) => {
  let sumAll = 0;
  for (let i = 0; i < 256; i++) sumAll += i * histogram[i];

  let sumBackground = 0;
  let weightBackground = 0;
  let bestVariance = 0;
  let threshold = MAX_TEXT_THRESHOLD;
  for (let t = 0; t < 256; t++) {
    weightBackground += histogram[t];
    if (!weightBackground) continue;
    const weightForeground = total - weightBackground;
    if (!weightForeground) break;
    sumBackground += t * histogram[t];
    const meanBackground = sumBackground / weightBackground;
    const meanForeground = (sumAll - sumBackground) / weightForeground;
    const variance =
      weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      threshold = t;
    }
  }
  return Math.min(threshold, MAX_TEXT_THRESHOLD);
};

/** Grayscale + pure black/white with a dark (pattern-removing) threshold. */
const binarize = (context, width, height) => {
  const image = context.getImageData(0, 0, width, height);
  const px = image.data;
  const histogram = new Array(256).fill(0);
  for (let i = 0; i < px.length; i += 4) {
    const gray = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
    px[i] = gray;
    histogram[gray | 0]++;
  }
  const threshold = getTextThreshold(histogram, px.length / 4);
  for (let i = 0; i < px.length; i += 4) {
    const value = px[i] <= threshold ? 0 : 255;
    px[i] = px[i + 1] = px[i + 2] = value;
  }
  context.putImageData(image, 0, 0);
};

/**
 * Canvas for one MRZ OCR attempt: bottom part of the page, scaled to a
 * reliable width, contrast-enhanced (or binarized, the fallback for MRZs on
 * a strong background pattern).
 */
export const buildScanCanvas = (page, cropTopFraction, { isBinary } = {}) => {
  const { canvas, context } = drawPageArea(page, cropTopFraction, TARGET_WIDTH);
  if (isBinary) binarize(context, canvas.width, canvas.height);
  else enhanceContrast(context, canvas.width, canvas.height);
  return canvas;
};

/** Whole page, scaled up and binarized, for reading the printed text. */
export const buildPrintedTextCanvas = (page) => {
  const { canvas, context } = drawPageArea(page, 0, PRINTED_TEXT_WIDTH);
  binarize(context, canvas.width, canvas.height);
  return canvas;
};

export { CROP_TOP_FRACTIONS };
