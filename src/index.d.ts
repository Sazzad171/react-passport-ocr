import type { ReactElement, ReactNode } from "react";

export type PassportField =
  | "firstName"
  | "lastName"
  | "gender"
  | "dateOfBirth"
  | "nationality"
  | "documentNumber"
  | "expireDate";

/** A value is null when it could not be read reliably. */
export interface PassportData {
  firstName: string | null;
  lastName: string | null;
  gender: "Male" | "Female" | null;
  /** Local midnight. */
  dateOfBirth: Date | null;
  /** ISO 3166-1 alpha-2, e.g. "BD". */
  nationality: string | null;
  documentNumber: string | null;
  /** Local midnight. */
  expireDate: Date | null;
}

export interface PassportScanResult {
  data: PassportData;
  /** Fields that could not be read (null in `data`). */
  invalidFields: PassportField[];
  /** Read from the MRZ but not found in the printed text. */
  unconfirmedFields: PassportField[];
  /** Everything read, all check digits valid, confirmed by the printed text. */
  isPerfect: boolean;
}

export interface PassportScanOptions {
  /** Where the runtime files are served. Default "/passport-ocr". */
  assetsPath?: string;
  /** Default 5. */
  maxSizeMB?: number;
}

export type PassportScanErrorCode = "INVALID_FILE" | "UNREADABLE" | "SCAN_FAILED";

export class PassportScanError extends Error {
  constructor(code: PassportScanErrorCode, message?: string);
  code: PassportScanErrorCode;
}

export const PASSPORT_SCAN_ERROR: Record<PassportScanErrorCode, PassportScanErrorCode>;
export const PASSPORT_ACCEPT_ATTR: string;
export const PASSPORT_FILE_HINT: string;
export const PASSPORT_FILE_MAX_SIZE_MB: number;
export const PASSPORT_FIELD_LABELS: Record<PassportField, string>;
export const DEFAULT_ASSETS_PATH: string;

/** Returns an error message, or null when the file is acceptable. */
export function validatePassportFile(
  file: File | null | undefined,
  options?: Pick<PassportScanOptions, "maxSizeMB">
): string | null;

export function extractPassportData(
  file: File,
  options?: PassportScanOptions
): Promise<PassportScanResult>;

export function parsePassportFromOcrText(text: string): {
  data: PassportData;
  invalidFields: PassportField[];
  isCompositeValid: boolean;
  isPerfect: boolean;
  isGoodEnough: boolean;
  score: number;
} | null;

export interface UsePassportScanOptions extends PassportScanOptions {
  onResult?: (result: PassportScanResult, file: File) => void;
  onError?: (error: PassportScanError, file: File) => void;
}

export function usePassportScan(options?: UsePassportScanOptions): {
  isScanning: boolean;
  result: PassportScanResult | null;
  error: PassportScanError | null;
  scan: (file: File) => Promise<PassportScanResult | null>;
  reset: () => void;
};

export interface PassportScannerProps extends UsePassportScanOptions {
  disabled?: boolean;
  className?: string;
  children?:
    | ReactNode
    | ((state: {
        isScanning: boolean;
        result: PassportScanResult | null;
        error: PassportScanError | null;
      }) => ReactNode);
}

export function PassportScanner(props: PassportScannerProps): ReactElement;
