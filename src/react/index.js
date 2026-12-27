"use client";

import { createElement, useCallback, useEffect, useRef, useState } from "react";
import { extractPassportData, PASSPORT_ACCEPT_ATTR } from "../core/index.js";

export * from "../core/index.js";

/**
 * Scan state for your own UI. `scan(file)` resolves to the result, or null
 * when it failed or was superseded by a newer scan / reset().
 */
export const usePassportScan = ({
  assetsPath,
  maxSizeMB,
  onResult,
  onError,
} = {}) => {
  const [state, setState] = useState({
    isScanning: false,
    result: null,
    error: null,
  });
  const session = useRef(0);
  const callbacks = useRef({});
  callbacks.current = { onResult, onError };

  // Drop the result of a scan still running when the component unmounts.
  useEffect(() => () => void (session.current += 1), []);

  const reset = useCallback(() => {
    session.current += 1;
    setState({ isScanning: false, result: null, error: null });
  }, []);

  const scan = useCallback(
    async (file) => {
      const current = ++session.current;
      setState({ isScanning: true, result: null, error: null });
      let result;
      try {
        result = await extractPassportData(file, { assetsPath, maxSizeMB });
      } catch (error) {
        if (current !== session.current) return null;
        setState({ isScanning: false, result: null, error });
        callbacks.current.onError?.(error, file);
        return null;
      }
      if (current !== session.current) return null;
      setState({ isScanning: false, result, error: null });
      callbacks.current.onResult?.(result, file);
      return result;
    },
    [assetsPath, maxSizeMB]
  );

  return { ...state, scan, reset };
};

/**
 * Unstyled "choose a passport" button. `children` may be a node or a function
 * of { isScanning, result, error }.
 */
export const PassportScanner = ({
  assetsPath,
  maxSizeMB,
  onResult,
  onError,
  disabled = false,
  className,
  children,
}) => {
  const inputRef = useRef(null);
  const { scan, isScanning, result, error } = usePassportScan({
    assetsPath,
    maxSizeMB,
    onResult,
    onError,
  });

  const handleChange = (event) => {
    const file = event.target.files?.[0];
    // Reset so choosing the same file again still triggers onChange.
    event.target.value = "";
    if (file) scan(file);
  };

  const content =
    typeof children === "function"
      ? children({ isScanning, result, error })
      : children ?? (isScanning ? "Scanning..." : "Scan passport");

  return createElement(
    "span",
    null,
    createElement(
      "button",
      {
        type: "button",
        className,
        disabled: disabled || isScanning,
        "aria-busy": isScanning,
        onClick: () => inputRef.current?.click(),
      },
      content
    ),
    createElement("input", {
      ref: inputRef,
      type: "file",
      accept: PASSPORT_ACCEPT_ATTR,
      onChange: handleChange,
      hidden: true,
    })
  );
};
