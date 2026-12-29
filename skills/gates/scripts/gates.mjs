#!/usr/bin/env node
// Mechanical quality gates for a feature branch.
//
// Run from the repository root of the project being checked:
//   node gates.mjs --base <branch> [--test "<cmd>"] [--lint "<cmd>"]
//                  [--protected <path,path>] [--notes <notes.md>] [--json]
//                  [--test-rerun "<cmd with {files}>"] [--allow-console <path,path>]
//
// Exit code: 0 when no check failed (warnings allowed), 1 when any check
// failed, 2 on a usage error.
//
// Patterns that this file itself would match are assembled from parts, so the
// script can be run against a branch that contains it.

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, stripVTControlCharacters } from 'node:util';

const OUTPUT_TAIL_LINES = 40;

// Skip markers only count in test files, and only on test-framework identifiers
// (`it`, `describe`, ...); `.skip(` on any other object is a normal method call.
const TEST_FILE = /(^|\/)(tests?|__tests__|specs?|e2e)\/|\.(test|spec)\.[^./]+$|(^|\/)test_[^/]+\.py$|_test\.(py|go)$/;
const SKIP_MARKER = new RegExp(
  [
    '(?<![\\w$.])(?:it|test|describe|context|suite|specify)(?:\\.\\w+)*\\.(?:sk' + 'ip|on' + 'ly|to' + 'do)\\b',
    '\\bthis\\.sk' + 'ip\\s*\\(',
    '\\bx(?:it|describe|test)\\s*\\(',
    'pytest\\.sk' + 'ip',
    '@pytest\\.mark\\.sk' + 'ip',
    '@unittest\\.sk' + 'ip',
  ].join('|'),
);

// An output line that reports a failure. ERROR is uppercase only, because the
// detail of an ordinary failure says "Error:". A test that writes no final
// newline glues its output to the runner's FAIL line, so FAIL may follow other
// text, but not an underscore: a code such as UPLOAD_FAILED is not a failure line.
const FAILURE_LINE = /(?<!_)FAIL(ED)?\b|\bERROR\b|\b[Uu]nhandled ([Ee]rror|[Rr]ejection)/;
// Characters a shell still reads inside double quotes.
const SHELL_UNSAFE = /["$`%!]/;

// Debug leftovers are not checked in prose and data files, where the words are ordinary text.
const PROSE_FILE = /\.(md|mdx|txt|rst|xml|html|json|ya?ml|csv|lock)$/i;
const DEBUG_LEFTOVERS = [
  { label: 'console output', pattern: new RegExp('\\bconsole\\.' + 'log\\s*\\('), allowedOnPaths: true },
  { label: 'debugger statement', pattern: new RegExp('^\\s*debug' + 'ger\\s*;?\\s*$') },
  { label: 'unresolved marker', pattern: new RegExp('\\b(?:TO' + 'DO|FIX' + 'ME)\\b') },
];

// Copy or a value that was never made final. Only the user can say whether it is.
const PLACEHOLDER_COPY = new RegExp(
  [
    '\\b(?:dra' + 'ft|place' + 'holder) (?:copy|text|wording)\\b',
    '\\bfor ' + 'QA\\b',
    '\\bto be con' + 'firmed\\b',
    '\\bTB' + '[CD]\\b',
    '\\blorem ' + 'ipsum\\b',
  ].join('|'),
  'i',
);

// Rule Zero of the git-standards skill.
const ATTRIBUTION = [
  /co-authored-by:.*\b(claude|anthropic|copilot|openai|chatgpt|gpt|gemini|cursor|codex|ai)\b/i,
  /generated (with|by) .*(claude|copilot|chatgpt|gpt|gemini|cursor|codex|\bai\b)/i,
  /claude-session/i,
  /claude\.ai\/code\/session_/i,
  /\bai-assisted\b/i,
  /written by ai\b/i,
];

const PROTECTED_DEFAULTS = [
  /^\.github\/workflows\//,
  /(^|\/)Dockerfile[^/]*$/,
  /(^|\/)docker-compose[^/]*\.ya?ml$/,
  /(^|\/)(package|package-lock)\.json$/,
  /(^|\/)(yarn\.lock|pnpm-lock\.yaml|bun\.lockb?)$/,
  /(^|\/)(pyproject\.toml|poetry\.lock|Pipfile|Pipfile\.lock|requirements[^/]*\.txt)$/,
  /(^|\/)(Cargo\.(toml|lock)|go\.(mod|sum)|Gemfile|Gemfile\.lock)$/,
  /(^|\/)tsconfig[^/]*\.json$/,
  /(^|\/)(vite|webpack|rollup|babel|eslint|prettier)\.config\.[^/]+$/,
  /(^|\/)\.(eslintrc|prettierrc|babelrc)[^/]*$/,
];

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function refExists(ref, cwd) {
  try {
    git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], cwd);
    return true;
  } catch {
    return false;
  }
}

/**
 * The ref the branch is compared with: origin/<base> when it exists, else the
 * local base, which goes stale when PRs merge on the remote. The fetch is best
 * effort (offline is fine) and names its destination, because a fetch by branch
 * name can leave origin/<base> stale.
 */
function resolveBaseRef(base, cwd) {
  try {
    execFileSync('git', ['fetch', '--quiet', 'origin', `+refs/heads/${base}:refs/remotes/origin/${base}`], {
      cwd,
      stdio: 'ignore',
    });
  } catch {
    /* offline, no access or no origin: use what is already here */
  }
  return refExists(`origin/${base}`, cwd) ? `origin/${base}` : base;
}

/** Lines the branch added, as { file, line, text }, from a zero-context diff. */
export function parseAddedLines(diff) {
  const added = [];
  let file = null;
  let line = 0;
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('+++ ')) {
      file = raw === '+++ /dev/null' ? null : raw.slice(4).replace(/^b\//, '');
    } else if (raw.startsWith('@@')) {
      const match = /\+(\d+)/.exec(raw);
      line = match ? Number(match[1]) : 0;
    } else if (raw.startsWith('+') && file) {
      added.push({ file, line, text: raw.slice(1) });
      line += 1;
    }
  }
  return added;
}

/**
 * The conflict between the base and the branch as { files, messages }, false
 * when they merge cleanly, or null when git cannot check (older than 2.38, or
 * no shared history). The exit status decides, because git can report a
 * conflict that names no file. `git merge-tree` reads the two commits only, so
 * the checkout is not touched.
 */
function mergeConflicts(base, cwd) {
  const result = spawnSync('git', ['merge-tree', '--write-tree', '--name-only', base, 'HEAD'], {
    cwd,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status === 0) return false;
  if (result.status !== 1) return null;
  // A tree ID and one conflicting file per line, a blank line, then git's messages.
  const [names, ...messages] = result.stdout.split('\n\n');
  return { files: names.trim().split('\n').slice(1), messages: messages.join('\n\n').trim() };
}

// Whether the file is one of the paths, or inside one of them.
function isUnder(file, paths) {
  return paths.map((p) => p.replace(/\/+$/, '')).some((p) => file === p || file.startsWith(`${p}/`));
}

function runCommand(command, cwd) {
  const result = spawnSync(command, { cwd, shell: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const stdout = result.stdout || '';
  // Stderr starts on its own line, so no failure line is glued to the end of stdout.
  const separator = stdout && !stdout.endsWith('\n') ? '\n' : '';
  const output = `${stdout}${separator}${result.stderr || ''}`.trimEnd();
  return { ok: result.status === 0, output, tail: output.split('\n').slice(-OUTPUT_TAIL_LINES).join('\n') };
}

// Whether the line holds the path whole, not as part of a longer path.
function namesPath(line, file) {
  const escaped = file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<=^|[\\s"'\`])${escaped}(?=$|[\\s"'\`:>,])`).test(line);
}

/**
 * The test files to rerun after a failed test command. Empty unless every
 * failure line of the output names a test file and the branch changed none of
 * them, so a failure that cannot be pinned on an untouched test is not rerun.
 */
function filesToRerun(output, base, cwd) {
  // Both lists are relative to cwd, and NUL-separated so no path is quoted.
  const paths = (...args) => git(args, cwd).split('\0').filter(Boolean);
  const testFiles = paths('ls-files', '-z').filter((file) => TEST_FILE.test(file));
  const named = stripVTControlCharacters(output)
    .replaceAll('\\', '/')
    .split(/\r?\n/)
    .filter((line) => FAILURE_LINE.test(line))
    .map((line) => testFiles.filter((file) => namesPath(line, file)));
  if (named.some((files) => files.length === 0)) return [];

  const files = [...new Set(named.flat())];
  const changed = new Set(paths('diff', '--name-only', '--relative', '-z', `${base}...HEAD`));
  return files.some((file) => changed.has(file) || SHELL_UNSAFE.test(file)) ? [] : files;
}

/** Runs every gate and returns { passed, failures, warnings }. */
export function runGates({ cwd = process.cwd(), base, test, testRerun, lint, protectedPaths = [], consolePaths = [] }) {
  const failures = [];
  const warnings = [];

  const conflict = mergeConflicts(base, cwd);
  if (conflict === null) {
    warnings.push({
      check: 'merge-conflict',
      where: base,
      detail: `Could not check for merge conflicts with ${base} (needs git 2.38 or later).`,
    });
  } else if (conflict) {
    const files = conflict.files.join(', ');
    failures.push({
      check: 'merge-conflict',
      title: files ? `Merge conflict in ${files}` : `Merge conflict with ${base}`,
      severity: 'blocker',
      route: 'architect',
      where: base,
      detail: files
        ? `This branch conflicts with ${base} in: ${files}. The test and lint commands were not run.`
        : `This branch conflicts with ${base}. The test and lint commands were not run. Git names no file:\n${conflict.messages}`,
    });
  }
  // A conflicted branch changes before it ships, so a test or lint run now is wasted.
  const conflicted = Boolean(conflict);

  if (!conflicted && test && test !== 'none') {
    const result = runCommand(test, cwd);
    if (!result.ok) {
      const files = testRerun && testRerun !== 'none' ? filesToRerun(result.output, base, cwd) : [];
      let rerun = null;
      if (files.length > 0) {
        const quoted = files.map((file) => `"${file}"`).join(' ');
        // A replacer function, so a `$` in a path is never read as a pattern.
        rerun = runCommand(testRerun.replaceAll('{files}', () => quoted), cwd);
      }
      if (rerun?.ok) {
        warnings.push({
          check: 'flaky-test',
          where: files.join(', '),
          detail: `Failed, then passed on one rerun: ${files.join(', ')}`,
        });
      } else {
        failures.push({
          check: 'test',
          title: 'Test command failed',
          severity: 'blocker',
          route: 'architect',
          where: 'n/a',
          detail: rerun
            ? `\`${test}\` exited non-zero, and the rerun of ${files.join(', ')} failed too. Rerun output:\n${rerun.tail}`
            : `\`${test}\` exited non-zero. Last output:\n${result.tail}`,
        });
      }
    }
  }

  if (!conflicted && lint && lint !== 'none') {
    const result = runCommand(lint, cwd);
    if (!result.ok) {
      failures.push({
        check: 'lint',
        title: 'Lint command failed',
        severity: 'important',
        route: 'direct',
        where: 'n/a',
        detail: `\`${lint}\` exited non-zero. Last output:\n${result.tail}`,
      });
    }
  }

  // Three dots: only what this branch added, even when the base has moved ahead.
  const added = parseAddedLines(git(['diff', '--unified=0', '--no-color', `${base}...HEAD`], cwd));
  for (const { file, line, text } of added) {
    if (TEST_FILE.test(file) && SKIP_MARKER.test(text)) {
      failures.push({
        check: 'skip-marker',
        title: `Skip marker introduced in ${file}`,
        severity: 'important',
        route: 'qa',
        where: `${file}:${line}`,
        file,
        text: text.trim(),
        detail: `This branch added a skipped, focused, or pending test: \`${text.trim()}\``,
      });
    }
    if (!PROSE_FILE.test(file)) {
      for (const { label, pattern, allowedOnPaths } of DEBUG_LEFTOVERS) {
        if (pattern.test(text) && !(allowedOnPaths && isUnder(file, consolePaths))) {
          failures.push({
            check: 'debug-leftover',
            title: `Debug leftover (${label}) in ${file}`,
            severity: 'blocker',
            route: 'direct',
            where: `${file}:${line}`,
            file,
            text: text.trim(),
            detail: `This branch added: \`${text.trim()}\``,
          });
        }
      }
      if (PLACEHOLDER_COPY.test(text)) {
        failures.push({
          check: 'placeholder-copy',
          title: `Copy marked as not final in ${file}`,
          severity: 'important',
          route: 'user',
          where: `${file}:${line}`,
          file,
          text: text.trim(),
          detail: `This branch added: \`${text.trim()}\`. Is this final?`,
        });
      }
    }
  }

  const commits = git(['log', `${base}..HEAD`, '--format=%H%x1f%B%x1e'], cwd)
    .split('\x1e')
    .map((entry) => entry.trim())
    .filter(Boolean);
  for (const entry of commits) {
    const [hash, message = ''] = entry.split('\x1f');
    const offending = message.split('\n').find((messageLine) => ATTRIBUTION.some((p) => p.test(messageLine)));
    if (offending) {
      failures.push({
        check: 'ai-attribution',
        title: `AI attribution in commit ${hash.slice(0, 7)}`,
        severity: 'blocker',
        route: 'user',
        where: `commit ${hash}`,
        detail: `Commit message line: \`${offending.trim()}\`. The history must be rewritten by the user.`,
      });
    }
  }

  const changed = git(['diff', '--name-only', `${base}...HEAD`], cwd).split('\n').filter(Boolean);
  for (const file of changed) {
    if (PROTECTED_DEFAULTS.some((p) => p.test(file)) || isUnder(file, protectedPaths)) {
      warnings.push({ check: 'protected-file', where: file, detail: `Sensitive file changed: ${file}` });
    }
  }

  const behind = Number(git(['rev-list', '--count', `HEAD..${base}`], cwd).trim());
  if (behind > 0) {
    warnings.push({
      check: 'branch-freshness',
      where: base,
      detail: `${base} is ${behind} commit(s) ahead of this branch. A rebase may be needed.`,
    });
  }

  return { passed: failures.length === 0, failures, warnings };
}

function formatFinding(number, failure) {
  return [
    `### F${number} - ${failure.title}`,
    '- source: gates',
    `- severity: ${failure.severity}`,
    `- route: ${failure.route}`,
    `- where: ${failure.where}`,
    `- proof: gate check ${failure.check}`,
    '- status: open',
    `- detail: ${failure.detail.replace(/\n/g, '\n  ')}`,
  ].join('\n');
}

/**
 * Appends failures to the `## Findings` section of the notes file, after
 * classifying each against the findings already there. Location-keyed checks
 * (skip-marker, debug-leftover, placeholder-copy: file + added-line text; ai-attribution: commit)
 * are matched whatever the finding's status:
 *   accepted by user             -> honored: nothing is written
 *   open or planned              -> already recorded: nothing is written
 *   resolved (fixed or answered) -> escalated: written once with route user
 * merge-conflict, test, and lint failures only match open or planned findings.
 * Returns { written, honored }: the finding numbers written, and the honored
 * failures as { failure, number, title }.
 */
export function appendFindings(notesPath, failures) {
  let text = fs.existsSync(notesPath) ? fs.readFileSync(notesPath, 'utf8') : '';
  if (!/^## Findings\s*$/m.test(text)) {
    text = `${text.trimEnd()}${text.trim() ? '\n\n' : ''}## Findings\n`;
  }

  const lines = text.split('\n');
  const start = lines.findIndex((l) => /^## Findings\s*$/.test(l));
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end === -1) end = lines.length;

  const entries = lines
    .slice(start, end)
    .join('\n')
    .split(/^(?=### F\d+ - )/m)
    .map((block) => {
      const head = /^### F(\d+) - (.*)$/m.exec(block);
      if (!head) return null;
      return {
        number: Number(head[1]),
        title: head[2].trim(),
        status: (/^- status: (.*)$/m.exec(block) || [])[1]?.trim() ?? '',
        where: (/^- where: (.*)$/m.exec(block) || [])[1]?.trim() ?? '',
        block,
      };
    })
    .filter(Boolean);

  const lineKeyed = new Set(['skip-marker', 'debug-leftover', 'placeholder-copy']);
  const locationKeyed = new Set([...lineKeyed, 'ai-attribution']);
  const matches = (entry, failure) => {
    if (!entry.block.includes(`- proof: gate check ${failure.check}\n`)) return false;
    if (lineKeyed.has(failure.check)) {
      return entry.where.replace(/:\d+$/, '') === failure.file && entry.block.includes('`' + failure.text + '`');
    }
    return entry.where === failure.where;
  };
  const isLive = (entry) => entry.status === 'open' || /^planned\b/.test(entry.status);

  let next = Math.max(0, ...[...text.matchAll(/^### F(\d+) - /gm)].map((m) => Number(m[1]))) + 1;
  const written = [];
  const honored = [];
  const blocks = [];
  for (const failure of failures) {
    const found = entries.filter((entry) => matches(entry, failure));
    if (locationKeyed.has(failure.check)) {
      const accepted = found.find((entry) => entry.status === 'accepted by user');
      if (accepted) {
        honored.push({ failure, number: accepted.number, title: accepted.title });
        continue;
      }
    }
    if (found.some(isLive)) continue;
    if (locationKeyed.has(failure.check)) {
      const resolved = found.filter((entry) => /^resolved\b/.test(entry.status)).pop();
      if (resolved) {
        failure.route = 'user';
        failure.detail = `Repeats F${resolved.number} (${resolved.status}). ${failure.detail}`;
      }
    }
    blocks.push(formatFinding(next, failure));
    written.push(next);
    next += 1;
  }
  if (blocks.length === 0) return { written, honored };

  const section = lines.slice(start, end).join('\n').trimEnd();
  const rest = lines.slice(end).join('\n');
  const updated = [
    lines.slice(0, start).join('\n'),
    `${section}\n\n${blocks.join('\n\n')}\n`,
    rest ? `\n${rest}` : '',
  ].join(start > 0 ? '\n' : '');
  fs.writeFileSync(notesPath, updated.endsWith('\n') ? updated : `${updated}\n`);
  return { written, honored };
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        base: { type: 'string' },
        test: { type: 'string' },
        'test-rerun': { type: 'string' },
        lint: { type: 'string' },
        protected: { type: 'string' },
        'allow-console': { type: 'string' },
        notes: { type: 'string' },
        json: { type: 'boolean', default: false },
      },
    }));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    return 2;
  }
  if (!values.base) {
    process.stderr.write('Missing --base <branch>.\n');
    return 2;
  }
  const testRerun = values['test-rerun'];
  if (testRerun !== undefined && testRerun !== 'none' && !testRerun.includes('{files}')) {
    process.stderr.write('--test-rerun needs {files} where the test files go.\n');
    return 2;
  }
  const cwd = process.cwd();
  const base = resolveBaseRef(values.base, cwd);
  if (!refExists(base, cwd)) {
    process.stderr.write(`Base branch "${values.base}" does not exist in this repository.\n`);
    return 2;
  }

  const pathList = (value) => (value ? value.split(',').map((p) => p.trim()).filter(Boolean) : []);
  const gateResult = runGates({
    cwd,
    base,
    test: values.test,
    testRerun,
    lint: values.lint,
    protectedPaths: pathList(values.protected),
    consolePaths: pathList(values['allow-console']),
  });
  const { written: findings, honored } = values.notes
    ? appendFindings(path.resolve(values.notes), gateResult.failures)
    : { written: [], honored: [] };
  const honoredFailures = new Set(honored.map((h) => h.failure));
  const failures = gateResult.failures.filter((f) => !honoredFailures.has(f));
  const warnings = [
    ...gateResult.warnings,
    ...honored.map(({ failure, number, title }) => ({
      check: failure.check,
      where: failure.where,
      detail: `Accepted by user (F${number}): ${title}`,
    })),
  ];
  const result = { passed: failures.length === 0, failures, warnings };

  if (values.json) {
    process.stdout.write(`${JSON.stringify({ ...result, findings }, null, 2)}\n`);
  } else {
    const out = [`Gates: ${result.passed ? 'PASSED' : 'FAILED'}`];
    for (const f of result.failures) out.push(`  FAIL  [${f.check}] ${f.where} - ${f.title} (route: ${f.route})`);
    for (const w of result.warnings) out.push(`  WARN  [${w.check}] ${w.detail}`);
    if (values.notes) out.push(`  ${findings.length} finding(s) written to ${values.notes}`);
    process.stdout.write(`${out.join('\n')}\n`);
  }
  return result.passed ? 0 : 1;
}

// Compare real paths: when the script is reached through a symlink (an installed
// skill folder), argv[1] is the link while import.meta.url is the target.
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  process.exitCode = main();
}
