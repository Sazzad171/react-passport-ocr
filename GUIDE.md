# How to run, publish and host

All commands run in the project folder. You need Node.js 20 or newer.

## 1. Run the demo on your computer

```sh
npm install        # first time only
npm run demo
```

Open the address it prints (usually http://localhost:5173) and click **Try a sample**.
Press `Ctrl+C` to stop.

## 2. Run the tests

```sh
npm test
```

## 3. Before you publish anything

- If this code came from work for an employer, get their written permission. Publishing to npm and hosting the demo both make the code public.
- Put the copyright holder's name in `LICENSE`.
- Never commit a real passport scan.

## 4. Host the demo free on Vercel

No GitHub needed. From the project folder:

```sh
npx vercel login    # first time only
npx vercel          # preview deployment; accept the default answers
npx vercel --prod   # public address
```

`vercel.json` already sets the build command and output folder. Run
`npx vercel --prod` again after each change.

Vercel's free (Hobby) plan is for personal, non-commercial use. Check its current terms.

### Or on Netlify

Import the GitHub repository on https://app.netlify.com. `netlify.toml` already sets the
build command (`npm run demo:build`), publish folder (`demo/dist`) and Node version.
Leave the base directory empty.

## 5. Publish to npm (first time)

1. Create an account at https://www.npmjs.com and turn on two-factor authentication.
2. Then:

```sh
npm login
npm pack --dry-run   # check the list of files
npm publish
```

## 6. Publish an update

```sh
npm version patch    # fix: 0.1.0 -> 0.1.1  (use "minor" for a new feature)
npm publish
```

A published version number can never be reused.
