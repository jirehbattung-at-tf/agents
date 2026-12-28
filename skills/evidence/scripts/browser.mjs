#!/usr/bin/env node
// Drives a headless Chromium against the local app for the evidence skill:
// signs in once and saves the session, checks the saved session still works,
// screenshots pages at given widths, and runs browser checks.
//
//   node browser.mjs sign-in --base-url <url> --script <sign-in.mjs> --save-storage <file>
//   node browser.mjs session --base-url <url> [--storage <file> --sign-in-path <path>]
//   node browser.mjs pages   --base-url <url> [--storage <file> --sign-in-path <path>] --out <dir> --side before|after --pages '<json>'
//   node browser.mjs checks  --base-url <url> [--storage <file> --sign-in-path <path>] --out <dir> --script <checks.mjs>
//
// --pages is a JSON array of { "path": "/x", "label": "x", "widths": [1280, 390] }.
// A sign-in script's default export is async ({ page, baseURL }) => void.
// A checks script's default export is an array of
//   { name, path, width?, height?, run: async (page) => void }; run throws when the check fails.
//
// Exit code: 0 done, 1 a check failed, 2 bad call,
// 3 environment (app unreachable, no saved session, or the session has expired).

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const DEFAULT_HEIGHT = 800;
const DEFAULT_WIDTH = 1280;

class EnvironmentError extends Error {}

function usage(message) {
  console.error(`browser: ${message}`);
  process.exit(2);
}

const { positionals, values: opt } = parseArgs({
  allowPositionals: true,
  options: {
    'base-url': { type: 'string' },
    storage: { type: 'string' },
    'save-storage': { type: 'string' },
    'sign-in-path': { type: 'string' },
    script: { type: 'string' },
    out: { type: 'string' },
    side: { type: 'string' },
    pages: { type: 'string' },
  },
});
const mode = positionals[0];
if (!opt['base-url']) usage('--base-url is required');
const baseURL = opt['base-url'].replace(/\/$/, '');
if (opt.storage && !fs.existsSync(opt.storage)) {
  console.error(`browser: no saved session at ${opt.storage}; run the project's local sign-in`);
  process.exit(3);
}

const kebab = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Opens `pathname` and fails as an environment error when the app does not
// answer or the saved session no longer signs in.
async function open(page, pathname) {
  try {
    await page.goto(baseURL + pathname, { waitUntil: 'networkidle' });
  } catch (err) {
    throw new EnvironmentError(`${baseURL}${pathname} did not load: ${err.message.split('\n')[0]}`);
  }
  const landed = new URL(page.url()).pathname;
  if (opt['sign-in-path'] && landed.startsWith(opt['sign-in-path']) && !pathname.startsWith(opt['sign-in-path'])) {
    throw new EnvironmentError(`session expired: ${pathname} redirected to ${landed}`);
  }
}

async function newPage(browser, width = DEFAULT_WIDTH, height = DEFAULT_HEIGHT) {
  const context = await browser.newContext({
    storageState: opt.storage,
    viewport: { width, height },
    acceptDownloads: true,
  });
  // A dev server compiles a route on its first request, which can take minutes.
  context.setDefaultNavigationTimeout(180_000);
  return { context, page: await context.newPage() };
}

async function importDefault(file) {
  if (!file) usage('--script is required');
  return (await import(pathToFileURL(path.resolve(file)).href)).default;
}

const browser = await chromium.launch();
let exitCode = 0;
try {
  if (mode === 'sign-in') {
    if (!opt['save-storage']) usage('--save-storage is required');
    const signIn = await importDefault(opt.script);
    const { context, page } = await newPage(browser);
    try {
      await signIn({ page, baseURL });
    } catch (err) {
      throw new EnvironmentError(`sign-in failed: ${err.message.split('\n')[0]}`);
    }
    fs.mkdirSync(path.dirname(path.resolve(opt['save-storage'])), { recursive: true });
    await context.storageState({ path: opt['save-storage'] });
    console.log(`browser: session saved to ${opt['save-storage']}`);
  } else if (mode === 'session') {
    const { page } = await newPage(browser);
    await open(page, '/');
    console.log('browser: app answers and the session signs in');
  } else if (mode === 'pages') {
    if (!opt.out || !['before', 'after'].includes(opt.side) || !opt.pages) usage('pages needs --out, --side before|after and --pages');
    fs.mkdirSync(opt.out, { recursive: true });
    for (const entry of JSON.parse(opt.pages)) {
      for (const width of entry.widths?.length ? entry.widths : [DEFAULT_WIDTH]) {
        const { context, page } = await newPage(browser, width);
        await open(page, entry.path);
        const file = path.join(opt.out, `${opt.side}-${kebab(entry.label)}-${width}.png`);
        await page.screenshot({ path: file, fullPage: false });
        console.log(`browser: ${file}`);
        await context.close();
      }
    }
  } else if (mode === 'checks') {
    if (!opt.out) usage('checks needs --out');
    fs.mkdirSync(opt.out, { recursive: true });
    const results = [];
    for (const check of await importDefault(opt.script)) {
      const { context, page } = await newPage(browser, check.width, check.height);
      await open(page, check.path);
      const result = { name: check.name, passed: true };
      try {
        await check.run(page);
      } catch (err) {
        if (err instanceof EnvironmentError) throw err;
        Object.assign(result, { passed: false, error: err.message.replace(/\s+/g, ' ').trim().slice(0, 300) });
        exitCode = 1;
      }
      result.screenshot = path.join(opt.out, `check-${kebab(check.name)}.png`);
      await page.screenshot({ path: result.screenshot, fullPage: false });
      results.push(result);
      console.log(`browser: ${result.passed ? 'PASS' : 'FAIL'} ${check.name}${result.error ? ` - ${result.error}` : ''}`);
      await context.close();
    }
    fs.writeFileSync(path.join(opt.out, 'results.json'), `${JSON.stringify(results, null, 2)}\n`);
  } else {
    usage(`unknown mode "${mode ?? ''}"; use sign-in, session, pages, or checks`);
  }
} catch (err) {
  if (!(err instanceof EnvironmentError)) throw err;
  console.error(`browser: ${err.message}`);
  exitCode = 3;
} finally {
  await browser.close();
}
process.exit(exitCode);
