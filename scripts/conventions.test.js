// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkBranch, checkCommit, checkSubject } from './conventions.js';

describe('branch names', () => {
  it('accepts the four types with a milestone or an issue and three words', () => {
    for (const branch of [
      'feature/M4-websocket-server-protocol',
      'bugfix/12-timer-freeze-outage',
      'hotfix/15-secret-key-missing',
      'refacto/M4-split-station-manager',
    ]) {
      assert.equal(checkBranch(branch), null, branch);
    }
  });

  it('refuses other types, a lower-case milestone or another word count', () => {
    for (const branch of [
      'feat/M4-websocket-server-protocol',
      'feature/m4-websocket-server-protocol',
      'feature/M4-websocket-server',
      'feature/M4-websocket-server-protocol-v2',
      'feature/M4-Websocket-server-protocol',
      'main',
    ]) {
      assert.notEqual(checkBranch(branch), null, branch);
    }
  });
});

describe('commit subjects and pull request titles', () => {
  it('accepts the documented forms', () => {
    for (const subject of [
      'feat(color-rules) : M4 : lock default color rules',
      'bugfix(timer) : 12 : keep counting during outage',
      'bugfix(timer) : #12 : keep counting',
      'docs(contributing) : M4 : add branch and commit conventions',
      'refacto/M4 : rename the timer field',
    ]) {
      assert.equal(checkSubject(subject), null, subject);
    }
  });

  it('refuses other types, missing parts, spacing and long descriptions', () => {
    for (const subject of [
      'fix(timer) : M4 : keep counting',
      'refactor(timer) : M4 : split the code',
      'feat(color rules) : M4 : lock rules',
      'feat(color-rules-default) : M4 : lock rules',
      'feat(color-rules): M4: lock rules',
      'feat(color-rules) : lock default color rules',
      'feat(color-rules) : M4 : lock the default color rules now',
      'Merge pull request #3 from Arslack/m2-sources',
    ]) {
      assert.notEqual(checkSubject(subject), null, subject);
    }
  });
});

describe('commit messages', () => {
  it('accepts a body in sentences and trailers', () => {
    const message = [
      'feat(ws-server) : M4 : add websocket server',
      '',
      'The server now pushes the values to the docks.',
      '',
      'Co-Authored-By: Someone <someone@example.com>',
    ].join('\n');
    assert.equal(checkCommit(message), null);
  });

  it('refuses a bullet list in the body', () => {
    const message = 'feat(ws-server) : M4 : add websocket server\n\n- first\n- second';
    assert.match(checkCommit(message) ?? '', /bullet/);
  });
});
