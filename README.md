# react-passport-ocr

[![npm](https://img.shields.io/npm/v/react-passport-ocr)](https://www.npmjs.com/package/react-passport-ocr)
[![license](https://img.shields.io/npm/l/react-passport-ocr)](LICENSE)

<!-- After deploying, remove this comment's markers and put your Vercel address here:
**[Live demo](https://YOUR-DEMO.vercel.app)**
-->

[npm](https://www.npmjs.com/package/react-passport-ocr) · [Source](https://github.com/Sazzad171/react-passport-ocr) · [Report a bug](https://github.com/Sazzad171/react-passport-ocr/issues)

Read passport data from a JPG, PNG or PDF, entirely in the browser. The file is never uploaded and nothing is loaded from a CDN.

It reads the MRZ (the two machine-readable lines), validates the ICAO 9303 check digits field by field, and cross-checks the result against the printed text. A field that cannot be read reliably is `null` rather than a guess.

To run the demo, publish or host, see [GUIDE.md](https://github.com/Sazzad171/react-passport-ocr/blob/master/GUIDE.md).

## Install

```sh
npm install react-passport-ocr
npx react-passport-ocr public/passport-ocr
```

The second command copies the OCR runtime files (about 13 MB) into your static folder. Run it again after upgrading; adding it as a `postinstall` or `prebuild` script does that for you.

## Use

```jsx
import { PassportScanner } from "react-passport-ocr";

<PassportScanner
  onResult={({ data, unconfirmedFields }) => fillForm(data, unconfirmedFields)}
  onError={(error) => alert(error.message)}
/>;
```

With your own UI:

```jsx
import { usePassportScan } from "react-passport-ocr";

const { scan, isScanning, result, error, reset } = usePassportScan();
// <input type="file" onChange={(e) => scan(e.target.files[0])} />
```

Without React: `import { extractPassportData } from "react-passport-ocr/core"`.

## Next.js

Tested with Next.js 16 (App Router) and 12.3 (Pages Router). Copy the files to `public/passport-ocr` as above.

In the App Router, use it from a client component, because callbacks cannot be passed from a server component:

```jsx
"use client";
import { PassportScanner } from "react-passport-ocr";

export default function Scan() {
  return <PassportScanner onResult={({ data }) => console.log(data)} />;
}
```

Next.js 12 needs the SWC minifier, or the production build fails on `pdfjs-dist`:

```js
// next.config.js
module.exports = { swcMinify: true };
```

## Options

| Option | Default | |
| --- | --- | --- |
| `assetsPath` | `/passport-ocr` | URL where the runtime files are served |
| `maxSizeMB` | `5` | Largest accepted file |

## Result

| Key | |
| --- | --- |
| `data` | `firstName`, `lastName`, `gender`, `dateOfBirth`, `nationality` (alpha-2), `documentNumber`, `expireDate` |
| `invalidFields` | Could not be read; `null` in `data` |
| `unconfirmedFields` | Read from the MRZ but not found in the printed text |
| `isPerfect` | Everything read, valid and confirmed |

Errors carry a `code`: `INVALID_FILE`, `UNREADABLE` or `SCAN_FAILED`.

## Limitations

- **Always let a person verify the result.** Check digits do not catch every misread (for example `6` and `G` give the same digit), and names have none. Highlight `unconfirmedFields`.
- Passports only (TD3). No ID cards or visas.
- The printed-text check uses the English model, so it covers Latin script.
- It does not detect forged or altered documents.
- Your server must send `.mjs` files with a JavaScript MIME type (needed for PDFs).

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](https://github.com/Sazzad171/react-passport-ocr/blob/master/CONTRIBUTING.md). Report security problems as described in [SECURITY.md](https://github.com/Sazzad171/react-passport-ocr/blob/master/SECURITY.md).

## License

MIT © Sazzad Bin Jafor
