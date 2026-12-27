export const PASSPORT_FILE_MAX_SIZE_MB = 5;

const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "application/pdf"];
const ALLOWED_EXTENSIONS = ["jpg", "jpeg", "png", "pdf"];

// Value for <input accept="...">
export const PASSPORT_ACCEPT_ATTR = [
  ...ALLOWED_MIME_TYPES,
  ...ALLOWED_EXTENSIONS.map((ext) => `.${ext}`),
].join(",");

export const PASSPORT_FILE_HINT = `JPG, PNG or PDF, max ${PASSPORT_FILE_MAX_SIZE_MB}MB`;

export const PASSPORT_SCAN_ERROR = {
  INVALID_FILE: "INVALID_FILE",
  UNREADABLE: "UNREADABLE",
  SCAN_FAILED: "SCAN_FAILED",
};

// Form labels for the scanned fields (used in the "cross-check" warning).
export const PASSPORT_FIELD_LABELS = {
  firstName: "First name",
  lastName: "Last name",
  gender: "Gender",
  dateOfBirth: "Date of birth",
  nationality: "Nationality",
  documentNumber: "Passport number",
  expireDate: "Passport expiry date",
};

export class PassportScanError extends Error {
  constructor(code, message) {
    super(message ?? code);
    this.name = "PassportScanError";
    this.code = code;
  }
}

const getExtension = (fileName = "") =>
  fileName.includes(".") ? fileName.split(".").pop().toLowerCase() : "";

/**
 * Returns an error message for an unsupported file, or null when it is OK.
 * Checks type (images + PDF only) and size (default max 5MB).
 */
export const validatePassportFile = (
  file,
  { maxSizeMB = PASSPORT_FILE_MAX_SIZE_MB } = {}
) => {
  if (!file) return "Please choose a file.";

  const mime = (file.type || "").toLowerCase();
  const isTypeAllowed = mime
    ? ALLOWED_MIME_TYPES.includes(mime)
    : ALLOWED_EXTENSIONS.includes(getExtension(file.name));
  if (!isTypeAllowed) {
    return "Only JPG, PNG or PDF files are allowed.";
  }

  if (file.size === 0) return "The selected file is empty.";
  if (file.size > maxSizeMB * 1024 * 1024) {
    return `File size must be ${maxSizeMB}MB or less.`;
  }
  return null;
};
