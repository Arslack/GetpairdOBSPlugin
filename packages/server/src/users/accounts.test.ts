import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StorageError } from '../storage/files.js';
import {
  Accounts,
  hashPassword,
  SESSION_LIFETIME_MS,
  USERS_FILE,
  verifyPassword,
  type AccountsOptions,
} from './accounts.js';

const cost = { N: 16, r: 1, p: 1 };
let dir: string;
let now: number;

const open = (options: AccountsOptions = {}) =>
  Accounts.open(dir, { cost, now: () => now, ...options });

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'td-users-'));
  now = Date.UTC(2026, 11, 21);
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('password hashes', () => {
  it('match only the same password, with a new salt each time', async () => {
    const first = await hashPassword('motdepasse', cost);
    const second = await hashPassword('motdepasse', cost);
    expect(first).toMatch(/^scrypt\$16\$1\$1\$[\w-]+\$[\w-]+$/);
    expect(first).not.toBe(second);
    expect(await verifyPassword('motdepasse', first)).toBe(true);
    expect(await verifyPassword('motdepass', first)).toBe(false);
  });

  it('refuse a malformed hash', async () => {
    for (const stored of [
      '',
      'plain',
      'scrypt$x$1$1$a$b',
      'bcrypt$16$1$1$a$b',
      'scrypt$16$1$1$a',
    ]) {
      expect(await verifyPassword('x', stored), stored).toBe(false);
    }
  });

  it('do not depend on the Unicode form of the password', async () => {
    const stored = await hashPassword('été', cost);
    expect(await verifyPassword('e\u0301te\u0301', stored)).toBe(true);
  });
});

describe('Accounts', () => {
  it('is open while no account exists', async () => {
    const accounts = await open();
    expect(accounts.enabled).toBe(false);
    expect(accounts.authenticate(undefined)).toEqual({
      accounts: false,
      user: null,
      role: 'admin',
    });
    expect(await accounts.login('admin', 'x')).toBeNull();
  });

  it('creates the first administrator once, logged in at once', async () => {
    const accounts = await open();
    const { token, user } = await accounts.setup({ name: ' Alice ', password: 'secret12' });
    expect(user).toMatchObject({ name: 'Alice', role: 'admin' });
    expect(accounts.authenticate(token)).toEqual({ accounts: true, user, role: 'admin' });
    expect(accounts.authenticate(undefined)).toBeNull();
    await expect(accounts.setup({ name: 'Bob', password: 'secret12' })).rejects.toMatchObject({
      code: 'ALREADY_SET_UP',
    });
  });

  it('logs in by name, whatever its case, and keeps sessions over a restart', async () => {
    const accounts = await open();
    await accounts.create({ name: 'Régie', role: 'operator', password: 'secret12' });
    expect(await accounts.login('régie', 'wrong')).toBeNull();
    expect(await accounts.login('nobody', 'secret12')).toBeNull();
    const result = await accounts.login('RÉGIE', 'secret12');
    expect(result?.user).toMatchObject({ name: 'Régie', role: 'operator' });

    const reopened = await open();
    expect(reopened.authenticate(result?.token)?.user?.name).toBe('Régie');
    expect(reopened.authenticate('other-token')).toBeNull();
  });

  it('never writes a password or a session token in clear, and keeps the file private', async () => {
    const accounts = await open();
    const { token } = await accounts.setup({ name: 'Alice', password: 'secret12' });
    const content = await readFile(path.join(dir, USERS_FILE), 'utf8');
    expect(content).not.toContain('secret12');
    expect(content).not.toContain(token);
    if (process.platform !== 'win32') {
      expect((await stat(path.join(dir, USERS_FILE))).mode & 0o777).toBe(0o600);
    }
  });

  it('ends a session after its lifetime and at logout', async () => {
    const accounts = await open();
    const { token } = await accounts.setup({ name: 'Alice', password: 'secret12' });
    now += SESSION_LIFETIME_MS - 1;
    expect(accounts.authenticate(token)).not.toBeNull();
    now += 1;
    expect(accounts.authenticate(token)).toBeNull();

    const second = await accounts.login('Alice', 'secret12');
    await accounts.logout(second?.token ?? '');
    expect(accounts.authenticate(second?.token)).toBeNull();
    // Expired sessions are dropped from the file.
    const file = JSON.parse(await readFile(path.join(dir, USERS_FILE), 'utf8')) as {
      sessions: unknown[];
    };
    expect(file.sessions).toEqual([]);
  });

  it('refuses a name already taken, whatever its case', async () => {
    const accounts = await open();
    await accounts.create({ name: 'Alice', role: 'admin', password: 'secret12' });
    const bob = await accounts.create({ name: 'Bob', role: 'operator', password: 'secret12' });
    await expect(
      accounts.create({ name: 'alice', role: 'operator', password: 'secret12' }),
    ).rejects.toMatchObject({ code: 'NAME_TAKEN' });
    await expect(accounts.update(bob.id, { name: 'ALICE' })).rejects.toMatchObject({
      code: 'NAME_TAKEN',
    });
    expect((await accounts.update(bob.id, { name: 'bob' })).name).toBe('bob');
  });

  it('closes the sessions of an account whose password changes', async () => {
    const accounts = await open();
    const bob = await accounts.create({ name: 'Bob', role: 'operator', password: 'secret12' });
    const first = await accounts.login('Bob', 'secret12');
    const second = await accounts.login('Bob', 'secret12');
    await accounts.update(bob.id, { password: 'nouveau12' });
    expect(accounts.authenticate(first?.token)).toBeNull();
    expect(accounts.authenticate(second?.token)).toBeNull();
    expect(await accounts.login('Bob', 'secret12')).toBeNull();
    expect(await accounts.login('Bob', 'nouveau12')).not.toBeNull();
  });

  it('keeps the session changing its own password, after checking the current one', async () => {
    const accounts = await open();
    const bob = await accounts.create({ name: 'Bob', role: 'operator', password: 'secret12' });
    const kept = await accounts.login('Bob', 'secret12');
    const other = await accounts.login('Bob', 'secret12');
    const token = kept?.token ?? '';
    await expect(
      accounts.changeOwnPassword(bob.id, token, 'wrong', 'nouveau12'),
    ).rejects.toMatchObject({ code: 'BAD_PASSWORD' });
    await accounts.changeOwnPassword(bob.id, token, 'secret12', 'nouveau12');
    expect(accounts.authenticate(token)?.user?.name).toBe('Bob');
    expect(accounts.authenticate(other?.token)).toBeNull();
  });

  it('keeps at least one administrator', async () => {
    const accounts = await open();
    const alice = await accounts.create({ name: 'Alice', role: 'admin', password: 'secret12' });
    await expect(accounts.remove(alice.id)).rejects.toMatchObject({ code: 'LAST_ADMIN' });
    await expect(accounts.update(alice.id, { role: 'operator' })).rejects.toMatchObject({
      code: 'LAST_ADMIN',
    });
    const bob = await accounts.create({ name: 'Bob', role: 'admin', password: 'secret12' });
    await accounts.update(alice.id, { role: 'operator' });
    await expect(accounts.remove(bob.id)).rejects.toMatchObject({ code: 'LAST_ADMIN' });
  });

  it('removes an account with its sessions and tells its listeners', async () => {
    const accounts = await open();
    await accounts.create({ name: 'Alice', role: 'admin', password: 'secret12' });
    const bob = await accounts.create({ name: 'Bob', role: 'operator', password: 'secret12' });
    const session = await accounts.login('Bob', 'secret12');
    let changes = 0;
    accounts.on('change', () => changes++);
    await accounts.remove(bob.id);
    expect(changes).toBe(1);
    expect(accounts.authenticate(session?.token)).toBeNull();
    expect(accounts.users.map((u) => u.name)).toEqual(['Alice']);
    await expect(accounts.remove(bob.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('keeps a change made meanwhile by another process (--set-password)', async () => {
    const server = await open();
    await server.create({ name: 'Alice', role: 'admin', password: 'secret12' });
    const cli = await open();
    await cli.create({ name: 'Bob', role: 'operator', password: 'secret12' });
    expect(await server.login('Bob', 'secret12')).not.toBeNull();
    await server.create({ name: 'Carol', role: 'operator', password: 'secret12' });
    expect((await open()).users.map((u) => u.name)).toEqual(['Alice', 'Bob', 'Carol']);
  });

  it('stays closed when its file disappears while it runs', async () => {
    const accounts = await open();
    await accounts.create({ name: 'Alice', role: 'admin', password: 'secret12' });
    await rm(path.join(dir, USERS_FILE));
    expect(await accounts.login('Alice', 'secret12')).not.toBeNull();
    expect(accounts.enabled).toBe(true);
    expect(accounts.authenticate(undefined)).toBeNull();
    expect((await open()).users.map((u) => u.name)).toEqual(['Alice']);
  });

  it('refuses to start on an unreadable file rather than open the dock', async () => {
    await writeFile(path.join(dir, USERS_FILE), '{"version":1,"users":[{"id":1}]}');
    await expect(open()).rejects.toBeInstanceOf(StorageError);
    await writeFile(path.join(dir, USERS_FILE), 'not json');
    await expect(open()).rejects.toBeInstanceOf(StorageError);
  });
});
