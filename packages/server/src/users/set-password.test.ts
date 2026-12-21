import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Accounts } from './accounts.js';
import { parseSetPasswordArgs, setPassword, type SetPasswordIo } from './set-password.js';

let dir: string;
let accounts: Accounts;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'td-set-password-'));
  accounts = await Accounts.open(dir, { cost: { N: 16, r: 1, p: 1 } });
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** Terminal answering `answers` in turn. */
function io(...answers: string[]): SetPasswordIo & { lines: string[] } {
  const lines: string[] = [];
  return {
    lines,
    readPassword: () => Promise.resolve(answers.shift() ?? ''),
    log: (line) => lines.push(line),
  };
}

describe('parseSetPasswordArgs', () => {
  it('reads the name and the optional role', () => {
    expect(parseSetPasswordArgs(['node', 'x'])).toBeNull();
    expect(parseSetPasswordArgs(['x', '--set-password', 'Alice'])).toEqual({
      name: 'Alice',
      role: undefined,
    });
    expect(parseSetPasswordArgs(['x', '--set-password', 'Bob', '--role', 'operator'])).toEqual({
      name: 'Bob',
      role: 'operator',
    });
  });

  it('refuses a missing name or an unknown role', () => {
    expect(() => parseSetPasswordArgs(['x', '--set-password'])).toThrow('--set-password');
    expect(() => parseSetPasswordArgs(['x', '--set-password', '--role', 'admin'])).toThrow();
    expect(() => parseSetPasswordArgs(['x', '--set-password', 'A', '--role', 'boss'])).toThrow(
      'boss',
    );
  });
});

describe('setPassword', () => {
  it('creates an administrator by default', async () => {
    const terminal = io('secret12', 'secret12');
    await setPassword(accounts, { name: 'Alice', role: undefined }, terminal);
    expect(accounts.users).toMatchObject([{ name: 'Alice', role: 'admin' }]);
    expect(terminal.lines).toHaveLength(1);
    expect(await accounts.login('Alice', 'secret12')).not.toBeNull();
  });

  it('changes the password of an existing account and closes its sessions', async () => {
    await accounts.create({ name: 'Alice', role: 'admin', password: 'oldpass1' });
    const session = await accounts.login('Alice', 'oldpass1');
    await setPassword(accounts, { name: 'alice', role: undefined }, io('x', 'x'));
    expect(accounts.authenticate(session?.token)).toBeNull();
    expect(await accounts.login('Alice', 'x')).not.toBeNull();
  });

  it('stops on an empty or mistyped password', async () => {
    await expect(
      setPassword(accounts, { name: 'Alice', role: undefined }, io('')),
    ).rejects.toThrow();
    await expect(
      setPassword(accounts, { name: 'Alice', role: undefined }, io('secret12', 'secret13')),
    ).rejects.toThrow();
    expect(accounts.enabled).toBe(false);
  });
});
