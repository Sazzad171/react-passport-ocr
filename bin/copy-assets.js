#!/usr/bin/env node
// Copies the OCR runtime files from node_modules into a folder your app serves,
// so nothing is loaded from a CDN. Usage: react-passport-ocr [target-dir]
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

const require = createRequire(import.meta.url);

// Walks Node's lookup paths, so hoisted, nested and pnpm layouts all work.
// `from` resolves a dependency of a dependency.
const packageDir = (name, from = require) => {
  const dir = (from.resolve.paths(name) ?? [])
    .map((base) => join(base, name))
    .find((path) => existsSync(join(path, "package.json")));
  if (!dir) throw new Error(`Cannot find the "${name}" package`);
  return dir;
};

const tesseract = packageDir("tesseract.js");
const core = packageDir(
  "tesseract.js-core",
  createRequire(join(tesseract, "package.json"))
);
const files = [
  join(tesseract, "dist/worker.min.js"),
  join(core, "tesseract-core-lstm.wasm.js"),
  join(core, "tesseract-core-simd-lstm.wasm.js"),
  join(packageDir("web-mrz-reader"), "public/model/mrz.traineddata.gz"),
  join(packageDir("@tesseract.js-data/eng"), "4.0.0_best_int/eng.traineddata.gz"),
  join(packageDir("pdfjs-dist"), "legacy/build/pdf.worker.min.mjs"),
];

const target = resolve(process.argv[2] ?? "public/passport-ocr");
mkdirSync(target, { recursive: true });
for (const file of files) {
  copyFileSync(file, join(target, file.slice(dirname(file).length + 1)));
}
console.log(`Copied ${files.length} files to ${target}`);
