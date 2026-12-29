import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'gates.mjs');

// Fixture text is assembled from parts so the gates do not flag this file
// when they run against a branch that contains it.
const SKIPPED_TEST = "it.sk" + "ip('adds numbers', () => {});";
const CONSOLE_CALL = 'console.' + "log('debugging');";
const DEBUGGER_STATEMENT = 'debug' + 'ger;';
const MARKER_COMMENT = '// TO' + 'DO: remove this';
const PLACEHOLDER_COMMENT = '// Dra' + 'ft copy: the fix text is checked later.';
const ATTRIBUTION_TRAILER = 'Co-Authored-' + 'By: Claude <noreply@example.com>';

// An empty file, not os.devNull: Git for Windows cannot read `\\.\nul` as a config file.
const EMPTY_CONFIG = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gates-config-')), 'empty');
fs.writeFileSync(EMPTY_CONFIG, '');

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
  GIT_CONFIG_GLOBAL: EMPTY_CONFIG,
  GIT_CONFIG_SYSTEM: EMPTY_CONFIG,
};

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, env: GIT_ENV, encoding: 'utf8' });
}

function write(cwd, file, content) {
  fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
  fs.writeFileSync(path.join(cwd, file), content);
}

function commit(cwd, message) {
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-q', '-m', message);
}

// A repository with one commit on `main` and a checked-out `feature` branch.
function repo(baseFiles = { 'src/app.js': 'export const one = 1;\n' }) {
  const cwd = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gates-test-')));
  git(cwd, 'init', '-q', '-b', 'main');
  for (const [file, content] of Object.entries(baseFiles)) write(cwd, file, content);
  commit(cwd, 'chore: base');
  git(cwd, 'checkout', '-q', '-b', 'feature');
  return cwd;
}

function gates(cwd, ...args) {
  const result = spawnSync(process.execPath, [SCRIPT, '--base', 'main', '--json', ...args], {
    cwd,
    env: GIT_ENV,
    encoding: 'utf8',
  });
  return { status: result.status, ...JSON.parse(result.stdout) };
}

function checks(result) {
  return result.failures.map((f) => f.check);
}

test('runs its checks when called through a symlinked skill folder', () => {
  const cwd = repo();
  write(cwd, 'src/app.js', `${CONSOLE_CALL}\n`);
  commit(cwd, 'feat: add output');
  // The installed layout: the skill folder is a symlink, and the script is called through it.
  const installed = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gates-link-'))), 'gates');
  fs.symlinkSync(path.dirname(path.dirname(SCRIPT)), installed, 'dir');

  const result = spawnSync(process.execPath, [path.join(installed, 'scripts', 'gates.mjs'), '--base', 'main'], {
    cwd,
    env: GIT_ENV,
    encoding: 'utf8',
  });

  assert.equal(result.status, 1);
  assert.match(result.stdout, /^Gates: FAILED/);
});

test('passes with exit 0 when the commands succeed and the branch is clean', () => {
  const cwd = repo();
  write(cwd, 'src/app.js', 'export const one = 1;\nexport const two = 2;\n');
  commit(cwd, 'feat: add two');

  const result = gates(cwd, '--test', 'exit 0', '--lint', 'exit 0');

  assert.equal(result.status, 0);
  assert.equal(result.passed, true);
  assert.deepEqual(result.failures, []);
});

test('exits 1 and names the check when the test or lint command fails', () => {
  const cwd = repo();
  write(cwd, 'src/app.js', 'export const one = 2;\n');
  commit(cwd, 'feat: change one');

  // Node, not `echo ...; exit 3`, so the command means the same in sh and cmd.exe.
  const failingTest = `node -e "process.stdout.write('1 failing'); process.exit(3)"`;
  const result = gates(cwd, '--test', failingTest, '--lint', 'exit 1');

  assert.equal(result.status, 1);
  assert.deepEqual(checks(result), ['test', 'lint']);
  assert.match(result.failures[0].detail, /1 failing/);
  assert.equal(result.failures[0].route, 'architect');
  assert.equal(result.failures[1].route, 'direct');
});

test('flags a skip marker and a debug leftover only on lines the branch added', () => {
  const cwd = repo({
    // Present before the branch: must not be flagged.
    'src/app.test.js': `${SKIPPED_TEST}\n`,
    'src/app.js': `${CONSOLE_CALL}\n`,
  });
  write(cwd, 'src/app.test.js', `${SKIPPED_TEST}\nit('works', () => {});\n${SKIPPED_TEST}\n`);
  write(cwd, 'src/app.js', `${CONSOLE_CALL}\nexport const two = 2;\n${CONSOLE_CALL}\n${MARKER_COMMENT}\n`);
  commit(cwd, 'feat: add two');

  const result = gates(cwd);

  assert.equal(result.status, 1);
  assert.deepEqual(
    result.failures.map((f) => `${f.check} ${f.where} ${f.route}`).sort(),
    ['debug-leftover src/app.js:3 direct', 'debug-leftover src/app.js:4 direct', 'skip-marker src/app.test.js:3 qa'],
  );
});

test('does not treat a skip method in source code or debug words in prose as hits', () => {
  const cwd = repo();
  write(cwd, 'src/stream.js', 'reader.sk' + 'ip(4);\n');
  write(cwd, 'docs/guide.md', `Remove every ${CONSOLE_CALL} and ${MARKER_COMMENT}\n`);
  commit(cwd, 'feat: add stream');

  const result = gates(cwd);

  assert.equal(result.status, 0);
  assert.deepEqual(result.failures, []);
});

test('flags copy marked as not final on added lines and routes it to the user, but not ordinary words or prose', () => {
  const cwd = repo({ 'src/old.js': `${PLACEHOLDER_COMMENT}\n` });
  const placeholders = [
    PLACEHOLDER_COMMENT,
    "const intro = 'Place" + "holder text';",
    '// Wording for ' + 'QA',
    "const fee = 'To be con" + "firmed';",
    '// Limit: TB' + 'D',
    '// Limit: TB' + 'C',
    "const body = 'Lorem ip" + "sum dolor';",
  ];
  const ordinary = ["const status = 'draft';", '<input placeholder="Text" />', 'const copy = draftCopy;', "const label = 'Confirmed';"];
  write(cwd, 'src/old.js', `${PLACEHOLDER_COMMENT}\nexport const two = 2;\n`);
  write(cwd, 'src/copy.js', [...placeholders, ...ordinary, ''].join('\n'));
  write(cwd, 'docs/guide.md', `${PLACEHOLDER_COMMENT}\n`);
  commit(cwd, 'feat: add copy');

  const result = gates(cwd);

  assert.equal(result.status, 1);
  assert.deepEqual(
    result.failures.map((f) => `${f.check} ${f.where} ${f.route}`),
    placeholders.map((_, i) => `placeholder-copy src/copy.js:${i + 1} user`),
  );
});

test('--notes honors marked copy the user accepted as final', () => {
  const cwd = repo();
  write(cwd, 'src/copy.js', `${PLACEHOLDER_COMMENT}\n`);
  commit(cwd, 'feat: add copy');
  const notes = path.join(cwd, 'notes.md');

  const first = gates(cwd, '--notes', notes);
  fs.writeFileSync(notes, fs.readFileSync(notes, 'utf8').replace('- status: open', '- status: accepted by user'));
  const second = gates(cwd, '--notes', notes);

  assert.deepEqual(first.findings, [1]);
  assert.equal(second.status, 0);
  assert.deepEqual(second.findings, []);
  assert.deepEqual(second.warnings.map((w) => w.check), ['placeholder-copy']);
});

test('in a test file, flags framework skip markers but not a skip call on another object', () => {
  const cwd = repo();
  write(
    cwd,
    'src/timer.test.js',
    [
      'timer().sk' + 'ip();',
      'player.on' + 'ly = true;',
      'describe.on' + "ly('timer', () => {});",
      'test.describe.on' + "ly('chain', () => {});",
      'it.sk' + "ip('pauses', () => {});",
      '',
    ].join('\n'),
  );
  commit(cwd, 'test: add timer tests');

  const result = gates(cwd);

  assert.equal(result.status, 1);
  assert.deepEqual(
    result.failures.map((f) => `${f.check} ${f.where}`),
    ['skip-marker src/timer.test.js:3', 'skip-marker src/timer.test.js:4', 'skip-marker src/timer.test.js:5'],
  );
});

test('flags AI attribution in a branch commit message and routes it to the user', () => {
  const cwd = repo();
  write(cwd, 'src/app.js', 'export const one = 3;\n');
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-q', '-m', 'feat: change one', '-m', ATTRIBUTION_TRAILER);

  const result = gates(cwd);

  assert.equal(result.status, 1);
  assert.deepEqual(checks(result), ['ai-attribution']);
  assert.equal(result.failures[0].route, 'user');
});

test('reports protected-file changes and a moved base as warnings without failing', () => {
  const cwd = repo();
  write(cwd, 'package.json', '{}\n');
  write(cwd, 'infra/deploy.tf', 'resource {}\n');
  commit(cwd, 'chore: add manifest');
  git(cwd, 'checkout', '-q', 'main');
  write(cwd, 'README.md', 'moved\n');
  commit(cwd, 'docs: move base ahead');
  git(cwd, 'checkout', '-q', 'feature');

  const result = gates(cwd, '--protected', 'infra');

  assert.equal(result.status, 0);
  assert.equal(result.passed, true);
  assert.deepEqual(
    result.warnings.map((w) => `${w.check} ${w.where}`).sort(),
    ['branch-freshness main', 'protected-file infra/deploy.tf', 'protected-file package.json'],
  );
});

test('fails on a merge conflict with the base, naming the files, without running the commands or touching the checkout', () => {
  const cwd = repo({ 'src/app.js': 'export const one = 1;\n', 'src/other.js': 'export const other = 1;\n' });
  write(cwd, 'src/app.js', 'export const one = 2;\n');
  commit(cwd, 'feat: change one');
  git(cwd, 'checkout', '-q', 'main');
  write(cwd, 'src/app.js', 'export const one = 3;\n');
  write(cwd, 'src/other.js', 'export const other = 2;\n');
  commit(cwd, 'feat: change one differently');
  git(cwd, 'checkout', '-q', 'feature');
  const ran = (name) => `node -e "require('fs').writeFileSync('${name}', '')"`;

  const result = gates(cwd, '--test', ran('test-ran'), '--lint', ran('lint-ran'));

  assert.equal(result.status, 1);
  assert.deepEqual(
    result.failures.map((f) => `${f.check} ${f.where} ${f.severity} ${f.route}`),
    ['merge-conflict main blocker architect'],
  );
  assert.match(result.failures[0].detail, /src\/app\.js/);
  assert.doesNotMatch(result.failures[0].detail, /src\/other\.js/);
  // Neither command left its file, and no merge was started.
  assert.equal(git(cwd, 'status', '--porcelain'), '');
  assert.equal(fs.readFileSync(path.join(cwd, 'src/app.js'), 'utf8'), 'export const one = 2;\n');
});

test('fails on a merge conflict for which git names no file, giving its message, without running the test command', () => {
  // The base splits a folder in two, so git cannot tell where the branch's new file in it belongs.
  const names = ['one', 'two', 'three', 'four'];
  const cwd = repo(Object.fromEntries(names.map((name) => [`old/${name}.js`, `export const ${name} = '${name}';\n`])));
  write(cwd, 'old/new.js', 'export const added = true;\n');
  commit(cwd, 'feat: add a file to the folder');
  git(cwd, 'checkout', '-q', 'main');
  fs.mkdirSync(path.join(cwd, 'a'));
  fs.mkdirSync(path.join(cwd, 'b'));
  names.forEach((name, i) => git(cwd, 'mv', `old/${name}.js`, `${i < 2 ? 'a' : 'b'}/${name}.js`));
  commit(cwd, 'refactor: split the folder');
  git(cwd, 'checkout', '-q', 'feature');

  const result = gates(cwd, '--test', `node -e "require('fs').writeFileSync('test-ran', '')"`);

  assert.equal(result.status, 1);
  assert.deepEqual(
    result.failures.map((f) => `${f.check} ${f.where} ${f.severity} ${f.route}`),
    ['merge-conflict main blocker architect'],
  );
  assert.match(result.failures[0].detail, /CONFLICT \(directory rename split\)/);
  assert.equal(fs.existsSync(path.join(cwd, 'test-ran')), false);
});

// A path with characters that a shell or a pattern would interpret.
const ROUTE_TEST = 'src/(app)/[slug]/home page.test.js';
const UNIT_TEST = 'src/unit.test.js';

// A repository whose test command prints `stdout` as it is, then `output` on
// stderr, and fails. Its rerun command records the files it was given, one line
// per run, and exits with `rerunExit`.
function failingSuite({ stdout = '', output, rerunExit }) {
  const cwd = repo({
    [ROUTE_TEST]: '// route test\n',
    [UNIT_TEST]: '// unit test\n',
    'suite.cjs': [
      `process.stdout.write(${JSON.stringify(stdout)});`,
      `console.error(${JSON.stringify(output)});`,
      'process.exitCode = 1;',
      '',
    ].join('\n'),
    'rerun.cjs': [
      "require('fs').appendFileSync('.git/reruns', JSON.stringify(process.argv.slice(2)) + '\\n');",
      "console.error('output of the rerun');",
      `process.exit(${rerunExit});`,
      '',
    ].join('\n'),
  });
  return {
    cwd,
    run: () => gates(cwd, '--test', 'node suite.cjs', '--test-rerun', 'node rerun.cjs {files}'),
    reruns: () => {
      const file = path.join(cwd, '.git', 'reruns');
      return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
    },
  };
}

test('passes with a flaky-test warning naming the files when the failing test files pass on one rerun', () => {
  const suite = failingSuite({
    output: [
      `\u001b[41m FAIL \u001b[49m ${ROUTE_TEST}\u001b[2m > \u001b[22mpage > loads`,
      'Error: Test timed out in 5000ms.',
      ` FAIL  ${UNIT_TEST} > adds`,
    ].join('\n'),
    rerunExit: 0,
  });

  const result = suite.run();

  assert.equal(result.status, 0);
  assert.deepEqual(result.failures, []);
  assert.deepEqual(
    result.warnings.map((w) => `${w.check} ${w.where}`),
    [`flaky-test ${ROUTE_TEST}, ${UNIT_TEST}`],
  );
  assert.deepEqual(suite.reruns(), [[ROUTE_TEST, UNIT_TEST]]);
});

test('fails with a test finding for the Architect, holding the rerun output, when the rerun fails too', () => {
  const suite = failingSuite({ output: ` FAIL  ${UNIT_TEST} > adds`, rerunExit: 1 });

  const result = suite.run();

  assert.equal(result.status, 1);
  assert.deepEqual(result.failures.map((f) => `${f.check} ${f.route}`), ['test architect']);
  assert.match(result.failures[0].detail, /output of the rerun/);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(suite.reruns(), [[UNIT_TEST]]);
});

test('fails without a rerun when the branch changed one of the failing test files', () => {
  // The changed file is reported by an ERROR line, beside a failure in an untouched file.
  const suite = failingSuite({ output: `FAILED ${ROUTE_TEST}::loads\nERROR ${UNIT_TEST}::adds`, rerunExit: 0 });
  write(suite.cwd, UNIT_TEST, '// unit test, changed\n');
  commit(suite.cwd, 'test: change the unit test');

  const result = suite.run();

  assert.equal(result.status, 1);
  assert.deepEqual(checks(result), ['test']);
  assert.deepEqual(result.warnings, []);
  assert.deepEqual(suite.reruns(), []);
});

test('fails without a rerun when the failure line of a changed test file is glued to unfinished output', () => {
  const untouched = `FAIL ${ROUTE_TEST}`;
  const glued = {
    // ERROR, because FAIL is also recognized directly after other text.
    'to the end of stdout': { stdout: 'done', output: `ERROR ${UNIT_TEST}::adds\n${untouched}` },
    'within stderr': { output: `doneFAIL ${UNIT_TEST}\n${untouched}` },
  };
  for (const [where, printed] of Object.entries(glued)) {
    const suite = failingSuite({ ...printed, rerunExit: 0 });
    write(suite.cwd, UNIT_TEST, '// unit test, changed\n');
    commit(suite.cwd, 'test: change the unit test');

    const result = suite.run();

    assert.equal(result.status, 1, where);
    assert.deepEqual(checks(result), ['test'], where);
    assert.deepEqual(suite.reruns(), [], where);
  }
});

test('allows console output only under the listed paths, and still flags a debugger statement and a marker there', () => {
  const cwd = repo();
  write(cwd, 'scripts/report.js', `${CONSOLE_CALL}\n${DEBUGGER_STATEMENT}\n${MARKER_COMMENT}\n`);
  write(cwd, 'scripts-old/report.js', `${CONSOLE_CALL}\n`);
  write(cwd, 'src/cli.js', `${CONSOLE_CALL}\n`);
  write(cwd, 'src/app.js', `${CONSOLE_CALL}\n`);
  commit(cwd, 'feat: add report');

  const result = gates(cwd, '--allow-console', 'scripts, src/cli.js');

  assert.equal(result.status, 1);
  assert.deepEqual(
    result.failures.map((f) => `${f.check} ${f.where}`).sort(),
    [
      'debug-leftover scripts-old/report.js:1',
      'debug-leftover scripts/report.js:2',
      'debug-leftover scripts/report.js:3',
      'debug-leftover src/app.js:1',
    ],
  );
});

test('reports only the branch\'s own changes when the base moved on origin and both local copies are stale', () => {
  const cwd = repo();
  const origin = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gates-origin-'))), 'origin.git');
  git(cwd, 'init', '-q', '--bare', origin);
  git(cwd, 'remote', 'add', 'origin', origin);
  git(cwd, 'push', '-q', 'origin', 'main', 'main:other');
  // From here a plain `git fetch origin main` succeeds but leaves origin/main where it is.
  git(cwd, 'config', 'remote.origin.fetch', '+refs/heads/other:refs/remotes/origin/other');
  // Merged on origin only: local main and origin/main both miss this commit.
  write(cwd, 'src/dependency.js', `${CONSOLE_CALL}\n`);
  write(cwd, 'Dockerfile', 'FROM scratch\n');
  git(cwd, 'add', '-A');
  git(cwd, 'commit', '-q', '-m', 'feat: add dependency', '-m', ATTRIBUTION_TRAILER);
  git(cwd, 'push', '-q', 'origin', 'HEAD:main');
  write(cwd, 'src/feature.js', `${CONSOLE_CALL}\n`);
  write(cwd, 'package.json', '{}\n');
  commit(cwd, 'feat: add feature');

  const result = gates(cwd);

  assert.equal(result.status, 1);
  assert.deepEqual(
    result.failures.map((f) => `${f.check} ${f.where}`),
    ['debug-leftover src/feature.js:1'],
  );
  assert.deepEqual(
    result.warnings.map((w) => `${w.check} ${w.where}`),
    ['protected-file package.json'],
  );
});

test('compares with the base on origin when the repository has no local copy of it', () => {
  const cwd = repo();
  const origin = path.join(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'gates-origin-'))), 'origin.git');
  git(cwd, 'init', '-q', '--bare', origin);
  git(cwd, 'remote', 'add', 'origin', origin);
  git(cwd, 'push', '-q', 'origin', 'main');
  // Neither main nor origin/main is left here: only the remote has the base.
  git(cwd, 'branch', '-q', '-D', 'main');
  git(cwd, 'update-ref', '-d', 'refs/remotes/origin/main');
  write(cwd, 'src/feature.js', `${CONSOLE_CALL}\n`);
  commit(cwd, 'feat: add feature');

  const result = gates(cwd);

  assert.equal(result.status, 1);
  assert.deepEqual(
    result.failures.map((f) => `${f.check} ${f.where}`),
    ['debug-leftover src/feature.js:1'],
  );
});

test('--notes appends findings in the finding format, numbered after existing ones', () => {
  const cwd = repo();
  write(cwd, 'src/app.js', `export const one = 1;\n${CONSOLE_CALL}\n`);
  commit(cwd, 'feat: add output');
  const notes = path.join(cwd, 'notes.md');
  fs.writeFileSync(
    notes,
    [
      '## Decisions',
      'Chose the simple approach.',
      '',
      '## Findings',
      '',
      '### F1 - Earlier finding',
      '- source: qa',
      '- status: resolved (abc1234)',
      '',
      '## Test Ledger',
      'One test.',
      '',
    ].join('\n'),
  );

  const first = gates(cwd, '--notes', notes);
  const second = gates(cwd, '--notes', notes);
  const text = fs.readFileSync(notes, 'utf8');

  assert.deepEqual(first.findings, [2]);
  // The same open finding is not recorded twice on a re-run.
  assert.deepEqual(second.findings, []);
  const expected = [
    '### F2 - Debug leftover (console output) in src/app.js',
    '- source: gates',
    '- severity: blocker',
    '- route: direct',
    '- where: src/app.js:2',
    '- proof: gate check debug-leftover',
    '- status: open',
    `- detail: This branch added: \`${CONSOLE_CALL}\``,
  ].join('\n');
  assert.ok(text.includes(expected), text);
  // The finding lands inside the Findings section, and the other sections survive.
  assert.ok(text.indexOf('### F1') < text.indexOf('### F2'));
  assert.ok(text.indexOf('### F2') < text.indexOf('## Test Ledger'));
  assert.ok(text.startsWith('## Decisions\nChose the simple approach.\n'));
  assert.ok(text.trimEnd().endsWith('One test.'));
});

test('--notes creates the file and the Findings section when they are missing', () => {
  const cwd = repo();
  write(cwd, 'src/app.js', `${CONSOLE_CALL}\n`);
  commit(cwd, 'feat: add output');
  const notes = path.join(cwd, 'notes.md');

  gates(cwd, '--notes', notes);

  assert.match(fs.readFileSync(notes, 'utf8'), /^## Findings\n\n### F1 - Debug leftover/);
});

// A notes file whose Findings section holds the given finding blocks.
function notesWith(cwd, ...findings) {
  const notes = path.join(cwd, 'notes.md');
  fs.writeFileSync(notes, ['## Findings', '', ...findings.map((f) => `${f.join('\n')}\n`), '## Test Ledger', ''].join('\n'));
  return notes;
}

test('--notes honors failures accepted by the user, even after their lines moved', () => {
  const cwd = repo();
  write(cwd, 'src/app.test.js', `it('works', () => {});\nit('still works', () => {});\n${SKIPPED_TEST}\n`);
  write(cwd, 'src/app.js', `export const one = 1;\n${CONSOLE_CALL}\n`);
  commit(cwd, 'feat: add tests');
  // Recorded when the added lines sat at line 1; the branch has since moved them.
  const notes = notesWith(
    cwd,
    [
      '### F1 - Skip marker in src/app.test.js',
      '- source: gates',
      '- route: qa',
      '- where: src/app.test.js:1',
      '- proof: gate check skip-marker',
      '- status: accepted by user',
      `- detail: This branch added a skipped, focused, or pending test: \`${SKIPPED_TEST}\``,
      '  QA: kept on purpose.',
    ],
    [
      '### F2 - Debug leftover in src/app.js',
      '- source: gates',
      '- route: direct',
      '- where: src/app.js:1',
      '- proof: gate check debug-leftover',
      '- status: accepted by user',
      `- detail: This branch added: \`${CONSOLE_CALL}\``,
    ],
  );
  const before = fs.readFileSync(notes, 'utf8');

  const result = gates(cwd, '--notes', notes);

  assert.equal(result.status, 0);
  assert.equal(result.passed, true);
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.findings, []);
  assert.deepEqual(
    result.warnings.map((w) => `${w.check} ${w.where} ${w.detail}`).sort(),
    [
      'debug-leftover src/app.js:2 Accepted by user (F2): Debug leftover in src/app.js',
      'skip-marker src/app.test.js:3 Accepted by user (F1): Skip marker in src/app.test.js',
    ],
  );
  assert.equal(fs.readFileSync(notes, 'utf8'), before);
});

test('--notes honors an accepted finding even when an open or planned duplicate exists', () => {
  const cwd = repo();
  write(cwd, 'src/app.test.js', `${SKIPPED_TEST}\n`);
  write(cwd, 'src/app.js', `export const one = 1;\n${CONSOLE_CALL}\n`);
  commit(cwd, 'feat: add tests');
  // Notes written by older gates: each accepted finding was later duplicated as open or planned.
  const notes = notesWith(
    cwd,
    [
      '### F1 - Skip marker in src/app.test.js',
      '- source: gates',
      '- route: qa',
      '- where: src/app.test.js:1',
      '- proof: gate check skip-marker',
      '- status: accepted by user',
      `- detail: This branch added a skipped, focused, or pending test: \`${SKIPPED_TEST}\``,
    ],
    [
      '### F2 - Skip marker in src/app.test.js',
      '- source: gates',
      '- route: qa',
      '- where: src/app.test.js:1',
      '- proof: gate check skip-marker',
      '- status: open',
      `- detail: This branch added a skipped, focused, or pending test: \`${SKIPPED_TEST}\``,
    ],
    [
      '### F3 - Debug leftover in src/app.js',
      '- source: gates',
      '- route: direct',
      '- where: src/app.js:2',
      '- proof: gate check debug-leftover',
      '- status: planned (3.1)',
      `- detail: This branch added: \`${CONSOLE_CALL}\``,
    ],
    [
      '### F4 - Debug leftover in src/app.js',
      '- source: gates',
      '- route: direct',
      '- where: src/app.js:2',
      '- proof: gate check debug-leftover',
      '- status: accepted by user',
      `- detail: This branch added: \`${CONSOLE_CALL}\``,
    ],
  );
  const before = fs.readFileSync(notes, 'utf8');

  const result = gates(cwd, '--notes', notes);

  assert.equal(result.status, 0);
  assert.equal(result.passed, true);
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.findings, []);
  assert.deepEqual(
    result.warnings.map((w) => `${w.check} ${w.detail}`).sort(),
    [
      'debug-leftover Accepted by user (F4): Debug leftover in src/app.js',
      'skip-marker Accepted by user (F1): Skip marker in src/app.test.js',
    ],
  );
  assert.equal(fs.readFileSync(notes, 'utf8'), before);
});

test('--notes escalates a repeat of an answered finding to the user once', () => {
  const cwd = repo();
  write(cwd, 'src/app.test.js', `${SKIPPED_TEST}\n`);
  commit(cwd, 'test: add skipped test');
  const notes = notesWith(cwd, [
    '### F1 - Skip marker in src/app.test.js',
    '- source: gates',
    '- route: qa',
    '- where: src/app.test.js:1',
    '- proof: gate check skip-marker',
    '- status: resolved (answered, no change)',
    `- detail: This branch added a skipped, focused, or pending test: \`${SKIPPED_TEST}\``,
    '  QA: false positive.',
  ]);

  const first = gates(cwd, '--notes', notes);
  const second = gates(cwd, '--notes', notes);
  const text = fs.readFileSync(notes, 'utf8');

  assert.equal(first.status, 1);
  assert.deepEqual(first.findings, [2]);
  assert.equal(first.failures[0].route, 'user');
  assert.ok(text.includes('### F2 - '), text);
  const f2 = text.slice(text.indexOf('### F2 - '));
  assert.match(f2, /^- route: user$/m);
  assert.match(f2, /^- status: open$/m);
  assert.match(f2, /^- detail: Repeats F1 \(resolved \(answered, no change\)\)\. /m);
  // The re-run still fails but does not write the escalation again.
  assert.equal(second.status, 1);
  assert.deepEqual(second.findings, []);
  assert.equal(text.match(/^### F\d+ - /gm).length, 2);
});

test('--notes never honors a failing test command, even with an accepted test finding', () => {
  const cwd = repo();
  write(cwd, 'src/app.js', 'export const one = 2;\n');
  commit(cwd, 'feat: change one');
  const notes = notesWith(cwd, [
    '### F1 - Test command failed',
    '- source: gates',
    '- route: architect',
    '- where: n/a',
    '- proof: gate check test',
    '- status: accepted by user',
    '- detail: `exit 1` exited non-zero.',
  ]);

  const result = gates(cwd, '--test', 'exit 1', '--notes', notes);

  assert.equal(result.status, 1);
  assert.equal(result.passed, false);
  assert.deepEqual(checks(result), ['test']);
  assert.deepEqual(result.findings, [2]);
  assert.equal(result.failures[0].route, 'architect');
});
