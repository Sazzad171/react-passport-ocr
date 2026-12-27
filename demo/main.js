import { createElement as h, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  PASSPORT_ACCEPT_ATTR,
  PASSPORT_FIELD_LABELS,
  PASSPORT_FILE_HINT,
  usePassportScan,
} from "../src/react/index.js";
import { createSampleFile } from "./sample.js";

const format = (value) => {
  if (!value) return "—";
  if (!(value instanceof Date)) return value;
  return value.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
};

const App = () => {
  const { scan, isScanning, result, error } = usePassportScan({
    assetsPath: "passport-ocr", // relative, so it also works under /repo-name/
  });
  const [sampleUrl, setSampleUrl] = useState(null);

  const trySample = async () => {
    const file = await createSampleFile();
    setSampleUrl(URL.createObjectURL(file));
    scan(file);
  };

  return h(
    "div",
    null,
    h("h1", null, "react-passport-ocr"),
    h("p", null, "Read passport data in your browser. Your file is not uploaded anywhere."),
    h(
      "div",
      { className: "actions" },
      h("button", { type: "button", disabled: isScanning, onClick: trySample }, "Try a sample"),
      h(
        "button",
        {
          type: "button",
          disabled: isScanning,
          onClick: () => document.getElementById("file").click(),
        },
        "Choose your file"
      ),
      h("input", {
        id: "file",
        type: "file",
        accept: PASSPORT_ACCEPT_ATTR,
        hidden: true,
        onChange: (event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          setSampleUrl(null);
          scan(file);
        },
      })
    ),
    h("p", { className: "note" }, `${PASSPORT_FILE_HINT}.`),
    sampleUrl && h("img", { src: sampleUrl, alt: "Sample specimen passport" }),
    h(
      "div",
      { role: "status" },
      isScanning && h("p", null, "Reading passport, please wait..."),
      error && h("p", null, `${error.code}: could not read this file.`),
      result &&
        h(
          "table",
          null,
          h(
            "tbody",
            null,
            Object.entries(PASSPORT_FIELD_LABELS).map(([key, label]) =>
              h(
                "tr",
                { key },
                h("th", null, label),
                h("td", null, format(result.data[key])),
                h("td", null, result.unconfirmedFields.includes(key) ? "⚠️ please check" : "")
              )
            )
          )
        )
    ),
    h("p", { className: "note" }, "OCR can be wrong. Always compare with the original passport.")
  );
};

createRoot(document.getElementById("root")).render(h(App));
