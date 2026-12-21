import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import {
  msg,
  userRoleSchema,
  type LoginResult,
  type UserRole,
  type UserView,
} from '@texte-distant/shared';
import * as z from 'zod';
import {
  PRIVATE_MODE,
  readFileIfExists,
  SerialQueue,
  StorageError,
  writeFileAtomic,
} from '../storage/files.js';
import { errorDetail, NOT_FOUND, randomToken, slugId, UserError } from '../util.js';

export const USERS_FILE = 'users.json';
/** A dock session lasts 30 days from its login. */
export const SESSION_LIFETIME_MS = 30 * 24 * 3600 * 1000;

/** scrypt cost; lowered in tests only. */
export interface HashCost {
  N: number;
  r: number;
  p: number;
}
/** About 50 ms and 16 MiB per hash: slow for a guesser, quick enough for a login. */
export const DEFAULT_HASH_COST: HashCost = { N: 16_384, r: 8, p: 1 };
const KEY_BYTES = 32;
const SALT_BYTES = 16;
const MAX_MEMORY = 64 * 1024 * 1024;

const userRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: userRoleSchema,
  /** `scrypt$N$r$p$salt$hash` (base64url). */
  password: z.string(),
});
type UserRecord = z.output<typeof userRecordSchema>;

const sessionRecordSchema = z.object({
  /** SHA-256 of the token: a stolen file gives no usable session. */
  hash: z.string(),
  userId: z.string(),
  /** Epoch milliseconds. */
  expiresAt: z.number(),
});
type SessionRecord = z.output<typeof sessionRecordSchema>;

const usersFileSchema = z.object({
  version: z.literal(1),
  users: z.array(userRecordSchema).default([]),
  sessions: z.array(sessionRecordSchema).default([]),
});

/** Who makes a request: an account, or anyone while no account exists (open dock). */
export interface Principal {
  user: UserView | null;
  role: UserRole;
}

const OPEN_DOCK: Principal = { user: null, role: 'admin' };

export interface NewUser {
  name: string;
  role: UserRole;
  password: string;
}

export interface UserChange {
  name?: string | undefined;
  role?: UserRole | undefined;
  password?: string | undefined;
}

export interface AccountsOptions {
  cost?: HashCost;
  now?: () => number;
}

/**
 * Dock accounts and their sessions (PLAN.md §20, M10), kept in `users.json` (owner-only,
 * outside `config.json`). While no account exists the dock is open, as in 1.0. Passwords are
 * hashed with scrypt; sessions survive a restart and end after `SESSION_LIFETIME_MS`.
 * `change` is emitted after any change to the accounts or sessions, so that the WebSocket
 * checks again the sessions of the open docks.
 */
export class Accounts extends EventEmitter<{ change: [] }> {
  private readonly queue = new SerialQueue();
  private dummyHash: Promise<string> | null = null;

  private constructor(
    private readonly file: string,
    private records: UserRecord[],
    private sessions: SessionRecord[],
    private readonly cost: HashCost,
    private readonly now: () => number,
  ) {
    super();
  }

  /** Reads `users.json`; an unreadable file stops the start (the dock would be open). */
  static async open(dataDir: string, options: AccountsOptions = {}): Promise<Accounts> {
    const file = path.join(dataDir, USERS_FILE);
    const { cost = DEFAULT_HASH_COST, now = Date.now } = options;
    const content = await readFileIfExists(file);
    if (content === undefined) return new Accounts(file, [], [], cost, now);
    try {
      const data = usersFileSchema.parse(JSON.parse(content.toString('utf8')));
      return new Accounts(file, data.users, data.sessions, cost, now);
    } catch (error) {
      throw new StorageError(msg.users.unreadable(file, errorDetail(error)), { cause: error });
    }
  }

  /** At least one account exists: the dock asks for a login. */
  get enabled(): boolean {
    return this.records.length > 0;
  }

  get users(): UserView[] {
    return this.records.map(view);
  }

  findByName(name: string): UserView | undefined {
    const record = this.byName(name);
    return record === undefined ? undefined : view(record);
  }

  /**
   * Who holds `token`: `null` for no or an unknown session while accounts exist; anyone is an
   * administrator while none exists.
   */
  authenticate(token: string | undefined): Principal | null {
    if (!this.enabled) return OPEN_DOCK;
    const session = this.session(token);
    const record = session && this.records.find((u) => u.id === session.userId);
    return record === undefined ? null : { user: view(record), role: record.role };
  }

  /** New session for the right name and password, `null` otherwise. */
  async login(name: string, password: string): Promise<LoginResult | null> {
    const record = this.byName(name);
    if (record === undefined) {
      // Same work as for a known name: the answer time does not tell whether a name exists.
      this.dummyHash ??= hashPassword('-', this.cost);
      await verifyPassword(password, await this.dummyHash);
      return null;
    }
    if (!(await verifyPassword(password, record.password))) return null;
    return this.queue.run(async () => {
      const current = this.records.find((u) => u.id === record.id);
      if (current === undefined) return null;
      const token = this.openSession(current.id);
      await this.save();
      return { token, user: view(current) };
    });
  }

  async logout(token: string): Promise<void> {
    const hash = tokenHash(token);
    await this.change(() => {
      this.sessions = this.sessions.filter((s) => s.hash !== hash);
    });
  }

  /** First administrator, created from the dock while no account exists; logged in at once. */
  async setup(input: Omit<NewUser, 'role'>): Promise<LoginResult> {
    const password = await hashPassword(input.password, this.cost);
    return this.change(() => {
      if (this.enabled) throw new UserError(msg.users.alreadySetUp, { code: 'ALREADY_SET_UP' });
      const record = this.add({ ...input, role: 'admin' }, password);
      return { token: this.openSession(record.id), user: view(record) };
    });
  }

  async create(input: NewUser): Promise<UserView> {
    const password = await hashPassword(input.password, this.cost);
    return this.change(() => view(this.add(input, password)));
  }

  /**
   * Changes an account. A new password closes the account's sessions, except `keepToken`
   * (the session changing its own password).
   */
  async update(id: string, change: UserChange, keepToken?: string): Promise<UserView> {
    const password =
      change.password === undefined ? undefined : await hashPassword(change.password, this.cost);
    return this.change(() => {
      const record = this.record(id);
      const name = change.name?.trim();
      if (name !== undefined && this.byName(name, id) !== undefined) {
        throw new UserError(msg.users.nameTaken(name), { code: 'NAME_TAKEN' });
      }
      if (change.role === 'operator' && record.role === 'admin') this.keepAnAdmin(id);
      const updated: UserRecord = {
        ...record,
        ...(name === undefined ? {} : { name }),
        ...(change.role === undefined ? {} : { role: change.role }),
        ...(password === undefined ? {} : { password }),
      };
      this.records = this.records.map((u) => (u.id === id ? updated : u));
      if (password !== undefined) {
        const kept = keepToken === undefined ? null : tokenHash(keepToken);
        this.sessions = this.sessions.filter((s) => s.userId !== id || s.hash === kept);
      }
      return view(updated);
    });
  }

  /** Changes the password of the session's account, after checking its current one. */
  async changeOwnPassword(token: string, current: string, password: string): Promise<void> {
    const user = this.authenticate(token)?.user;
    if (user === undefined || user === null) {
      throw new UserError(msg.users.noAccounts, { code: 'NO_ACCOUNTS' });
    }
    if (!(await verifyPassword(current, this.record(user.id).password))) {
      throw new UserError(msg.users.badCurrentPassword, { code: 'BAD_PASSWORD' });
    }
    await this.update(user.id, { password }, token);
  }

  async remove(id: string): Promise<void> {
    await this.change(() => {
      if (this.record(id).role === 'admin') this.keepAnAdmin(id);
      this.records = this.records.filter((u) => u.id !== id);
      this.sessions = this.sessions.filter((s) => s.userId !== id);
    });
  }

  /** Runs a change of the accounts, writes the file, then emits `change`. */
  private async change<T>(apply: () => T): Promise<T> {
    const result = await this.queue.run(async () => {
      const value = apply();
      await this.save();
      return value;
    });
    this.emit('change');
    return result;
  }

  private add(input: NewUser, password: string): UserRecord {
    const name = input.name.trim();
    if (this.byName(name) !== undefined) {
      throw new UserError(msg.users.nameTaken(name), { code: 'NAME_TAKEN' });
    }
    const record: UserRecord = { id: slugId(name, 'user'), name, role: input.role, password };
    this.records = [...this.records, record];
    return record;
  }

  private openSession(userId: string): string {
    const token = randomToken();
    const expiresAt = this.now() + SESSION_LIFETIME_MS;
    this.sessions = [...this.sessions, { hash: tokenHash(token), userId, expiresAt }];
    return token;
  }

  private session(token: string | undefined): SessionRecord | undefined {
    if (token === undefined) return undefined;
    const hash = tokenHash(token);
    return this.sessions.find((s) => s.hash === hash && s.expiresAt > this.now());
  }

  private record(id: string): UserRecord {
    const record = this.records.find((u) => u.id === id);
    if (record === undefined) throw new UserError(msg.users.notFound(id), { code: NOT_FOUND });
    return record;
  }

  private byName(name: string, exceptId?: string): UserRecord | undefined {
    const wanted = nameKey(name);
    return this.records.find((u) => u.id !== exceptId && nameKey(u.name) === wanted);
  }

  /** Refuses to remove or demote `id` when it is the last administrator. */
  private keepAnAdmin(id: string): void {
    if (!this.records.some((u) => u.id !== id && u.role === 'admin')) {
      throw new UserError(msg.users.lastAdmin, { code: 'LAST_ADMIN' });
    }
  }

  /** Writes the file, without the expired sessions. */
  private async save(): Promise<void> {
    const now = this.now();
    this.sessions = this.sessions.filter((s) => s.expiresAt > now);
    const data = { version: 1, users: this.records, sessions: this.sessions };
    await writeFileAtomic(this.file, `${JSON.stringify(data, null, 2)}\n`, PRIVATE_MODE);
  }
}

function view({ id, name, role }: UserRecord): UserView {
  return { id, name, role };
}

function nameKey(name: string): string {
  return name.trim().normalize('NFC').toLowerCase();
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function deriveKey(password: string, salt: Buffer, cost: HashCost): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(
      password.normalize('NFC'),
      salt,
      KEY_BYTES,
      { ...cost, maxmem: MAX_MEMORY },
      (error, key) => (error === null ? resolve(key) : reject(error)),
    ),
  );
}

/** `scrypt$N$r$p$salt$hash`, with a new random salt. */
export async function hashPassword(password: string, cost: HashCost): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKey(password, salt, cost);
  const { N, r, p } = cost;
  return ['scrypt', N, r, p, salt.toString('base64url'), key.toString('base64url')].join('$');
}

/** `password` matches `stored` (from `hashPassword`); `false` for a malformed `stored`. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, n, r, p, salt, hash, ...rest] = stored.split('$');
  if (scheme !== 'scrypt' || salt === undefined || hash === undefined || rest.length > 0) {
    return false;
  }
  const cost = { N: Number(n), r: Number(r), p: Number(p) };
  if (!Object.values(cost).every((v) => Number.isSafeInteger(v) && v > 0)) return false;
  const expected = Buffer.from(hash, 'base64url');
  try {
    const key = await deriveKey(password, Buffer.from(salt, 'base64url'), cost);
    return key.length === expected.length && timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}
