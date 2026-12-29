import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const coordinator = fs.readFileSync(path.join(repo, 'skills', 'coordinator', 'SKILL.md'), 'utf8');

function exists(...parts) {
  return fs.existsSync(path.join(repo, ...parts));
}

// The names in the bullet that defines a placeholder: its "is ..." list and the
// one for the Architect's Remediation Mode. Later backticks are not names.
function launchNames(placeholder) {
  const bullet = coordinator.match(
    new RegExp(`^- \`${placeholder}\` is ([^.]*)\\. For the Architect's Remediation Mode it is (\`[^\`]*\`)`, 'm'),
  );
  assert.ok(bullet, `the coordinator has no "${placeholder}" bullet`);

  const names = [...`${bullet[1]} ${bullet[2]}`.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
  assert.ok(names.includes('architect'), `architect is not among the "${placeholder}" names`);
  return names;
}

test('every command the coordinator launches is a command or a skill here', () => {
  const missing = launchNames('<command>').filter(
    (name) => !exists('commands', `${name}.md`) && !exists('skills', name, 'SKILL.md'),
  );

  assert.deepEqual(missing, []);
});

test('every skill the coordinator launches is a skill here', () => {
  const missing = launchNames('<skill>').filter((name) => !exists('skills', name, 'SKILL.md'));

  assert.deepEqual(missing, []);
});
