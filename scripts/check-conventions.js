// @ts-check
/**
 * CI check of the naming rules (CONTRIBUTING.md) for a pull request:
 *
 *   BRANCH=<head branch> PR_TITLE=<title> node scripts/check-conventions.js <base sha> <head sha>
 *
 * Merge commits are skipped (stacked pull requests are merged with them).
 */
import { execFileSync } from 'node:child_process';
import { checkBranch, checkCommit, checkSubject } from './conventions.js';

const [base, head] = process.argv.slice(2);
const errors = [];

if (process.env['BRANCH']) errors.push(checkBranch(process.env['BRANCH']));
if (process.env['PR_TITLE']) errors.push(checkSubject(process.env['PR_TITLE']));
if (base && head) {
  const log = execFileSync('git', ['log', '--no-merges', '--format=%B%x00', `${base}..${head}`], {
    encoding: 'utf8',
  });
  for (const message of log.split('\0')) {
    if (message.trim() !== '') errors.push(checkCommit(message.trim()));
  }
}

const failures = errors.filter((error) => error !== null);
for (const failure of failures) console.error(`✗ ${failure}`);
if (failures.length > 0) {
  console.error('See CONTRIBUTING.md (branches, commits, pull requests).');
  process.exitCode = 1;
} else {
  console.log('✓ Branch, title and commits follow CONTRIBUTING.md');
}
