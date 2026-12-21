import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import {
  msg,
  userRoleSchema,
  type LoginResult,
  type SessionInfo,
  type userInputSchema,
  type userPatchSchema,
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
import {
  errorDetail,
  NOT_FOUND,
  randomToken,
  sha256,
  slugId,
  UserError,
  withoutUndefined,
} from '../util.js';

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

/** Rights of anyone while no account exists. */
const OPEN_DOCK: SessionInfo = { accounts: false, user: null, role: 'admin' };
/** Accounts exist, and the request has no valid session. */
export const SIGNED_OUT: SessionInfo = { accounts: true, user: null, role: null };

export type NewUser = z.output<typeof userInputSchema>;
export type UserChange = z.output<typeof userPatchSchema>;

export interface AccountsOptions {
  cost?: HashCost;
  now?: () => number;
}

interface UsersData {
  users: Map<string, UserRecord>;
  /** By the SHA-256 of their token. */
  sessions: Map<string, SessionRecord>;
}

/**
 * Dock accounts and their sessions (PLAN.md §20, M10), kept in `users.json` (owner-only,
 * outside `config.json`). While no account exists the dock is open, as in 1.0. Passwords are
 * hashed with scrypt; sessions survive a restart and end after `SESSION_LIFETIME_MS`.
 * Each change reads the file again first, so that one made meanwhile by
 * `texte-distant --set-password` is kept. `change` is emitted after any change to the accounts
 * or sessions, so that the WebSocket checks again the sessions of the open docks.
 */
export class Accounts extends EventEmitter<{ change: [] }> {
  private readonly queue = new SerialQueue();
  private dummyHash: Promise<string> | null = null;

  private constructor(
    private readonly file: string,
    private data: UsersData,
    private readonly cost: HashCost,
    private readonly now: () => number,
  ) {
    super();
  }

  /** Reads `users.json`; an unreadable file stops the start (the dock would be open). */
  static async open(dataDir: string, options: AccountsOptions = {}): Promise<Accounts> {
    const file = path.join(dataDir, USERS_FILE);
    const { cost = DEFAULT_HASH_COST, now = Date.now } = options;
    return new Accounts(file, await readUsers(file), cost, now);
  }

  /** At least one account exists: the dock asks for a login. */
  get enabled(): boolean {
    return this.data.users.size > 0;
  }

  get users(): UserView[] {
    return [...this.data.users.values()].map(view);
  }

  findByName(name: string): UserView | undefined {
    const record = this.byName(name);
    return record === undefined ? undefined : view(record);
  }

  /**
   * What the holder of `token` may do: `null` for no or an unknown session while accounts
   * exist; anyone is an administrator while none exists.
   */
  authenticate(token: string | undefined): SessionInfo | null {
    if (!this.enabled) return OPEN_DOCK;
    const session = this.session(token);
    const record = session && this.data.users.get(session.userId);
    return record === undefined ? null : { accounts: true, user: view(record), role: record.role };
  }

  /** New session for the right name and password, `null` otherwise. */
  async login(name: string, password: string): Promise<LoginResult | null> {
    const record = await this.queue.run(async () => {
      await this.reload();
      return this.byName(name);
    });
    if (record === undefined) {
      // Same work as for a known name: the answer time does not tell whether a name exists.
      this.dummyHash ??= hashPassword('-', this.cost);
      await verifyPassword(password, await this.dummyHash);
      return null;
    }
    if (!(await verifyPassword(password, record.password))) return null;
    return this.change(() => {
      // Removed, or given another password, while it was checked.
      const current = this.data.users.get(record.id);
      if (current?.password !== record.password) return null;
      return { token: this.openSession(current.id), user: view(current) };
    });
  }

  async logout(token: string): Promise<void> {
    const hash = tokenHash(token);
    if (!this.data.sessions.has(hash)) return;
    await this.change(() => this.data.sessions.delete(hash));
  }

  /** First administrator, created from the dock while no account exists; logged in at once. */
  async setup(input: Omit<NewUser, 'role'>): Promise<LoginResult> {
    const check = () => {
      if (this.enabled) throw new UserError(msg.users.alreadySetUp, { code: 'ALREADY_SET_UP' });
      this.checkFreeName(input.name);
    };
    check(); // before the slow hash, and again on the file read meanwhile
    const password = await hashPassword(input.password, this.cost);
    return this.change(() => {
      check();
      const record = this.add({ ...input, role: 'admin' }, password);
      return { token: this.openSession(record.id), user: view(record) };
    });
  }

  async create(input: NewUser): Promise<UserView> {
    this.checkFreeName(input.name);
    const password = await hashPassword(input.password, this.cost);
    return this.change(() => {
      this.checkFreeName(input.name);
      return view(this.add(input, password));
    });
  }

  /**
   * Changes an account. A new password closes the account's sessions, except `keepToken`
   * (the session changing its own password).
   */
  async update(id: string, change: UserChange, keepToken?: string): Promise<UserView> {
    const name = change.name?.trim();
    const check = () => {
      const record = this.record(id);
      if (name !== undefined) this.checkFreeName(name, id);
      if (change.role === 'operator' && record.role === 'admin') this.keepAnAdmin(id);
      return record;
    };
    check();
    const password =
      change.password === undefined ? undefined : await hashPassword(change.password, this.cost);
    return this.change(() => {
      const updated: UserRecord = {
        ...check(),
        ...withoutUndefined({ name, role: change.role, password }),
      };
      this.data.users.set(id, updated);
      if (password !== undefined) {
        const kept = keepToken === undefined ? null : tokenHash(keepToken);
        for (const [hash, session] of this.data.sessions) {
          if (session.userId === id && hash !== kept) this.data.sessions.delete(hash);
        }
      }
      return view(updated);
    });
  }

  /** Changes the password of `id` from its session `token`, after checking the current one. */
  async changeOwnPassword(
    id: string,
    token: string,
    current: string,
    password: string,
  ): Promise<void> {
    if (!(await verifyPassword(current, this.record(id).password))) {
      throw new UserError(msg.users.badCurrentPassword, { code: 'BAD_PASSWORD' });
    }
    await this.update(id, { password }, token);
  }

  async remove(id: string): Promise<void> {
    const check = () => {
      if (this.record(id).role === 'admin') this.keepAnAdmin(id);
    };
    check();
    await this.change(() => {
      check();
      this.data.users.delete(id);
      for (const [hash, session] of this.data.sessions) {
        if (session.userId === id) this.data.sessions.delete(hash);
      }
    });
  }

  /** Reads the file again, runs a change of the accounts, writes the file, then emits `change`. */
  private async change<T>(apply: () => T): Promise<T> {
    const result = await this.queue.run(async () => {
      await this.reload();
      const value = apply();
      await this.save();
      return value;
    });
    this.emit('change');
    return result;
  }

  private async reload(): Promise<void> {
    const data = await readUsers(this.file);
    // A file gone (or emptied) while accounts exist never opens the dock: only a restart does,
    // and the next save writes the accounts back.
    if (data.users.size > 0 || !this.enabled) this.data = data;
  }

  private add(input: NewUser, password: string): UserRecord {
    const name = input.name.trim();
    const record: UserRecord = { id: slugId(name, 'user'), name, role: input.role, password };
    this.data.users.set(record.id, record);
    return record;
  }

  private openSession(userId: string): string {
    const token = randomToken();
    const expiresAt = this.now() + SESSION_LIFETIME_MS;
    const hash = tokenHash(token);
    this.data.sessions.set(hash, { hash, userId, expiresAt });
    return token;
  }

  private session(token: string | undefined): SessionRecord | undefined {
    if (token === undefined) return undefined;
    const session = this.data.sessions.get(tokenHash(token));
    return session !== undefined && session.expiresAt > this.now() ? session : undefined;
  }

  private record(id: string): UserRecord {
    const record = this.data.users.get(id);
    if (record === undefined) throw new UserError(msg.users.notFound(id), { code: NOT_FOUND });
    return record;
  }

  private byName(name: string, exceptId?: string): UserRecord | undefined {
    const wanted = nameKey(name);
    return [...this.data.users.values()].find(
      (u) => u.id !== exceptId && nameKey(u.name) === wanted,
    );
  }

  private checkFreeName(name: string, exceptId?: string): void {
    if (this.byName(name, exceptId) !== undefined) {
      throw new UserError(msg.users.nameTaken(name.trim()), { code: 'NAME_TAKEN' });
    }
  }

  /** Refuses to remove or demote `id` when it is the last administrator. */
  private keepAnAdmin(id: string): void {
    if (![...this.data.users.values()].some((u) => u.id !== id && u.role === 'admin')) {
      throw new UserError(msg.users.lastAdmin, { code: 'LAST_ADMIN' });
    }
  }

  /** Writes the file, without the expired sessions. */
  private async save(): Promise<void> {
    const now = this.now();
    const sessions = [...this.data.sessions.values()].filter((s) => s.expiresAt > now);
    const data = { version: 1, users: [...this.data.users.values()], sessions };
    await writeFileAtomic(this.file, `${JSON.stringify(data, null, 2)}\n`, PRIVATE_MODE);
  }
}

/** Accounts and sessions of `file`; none when it does not exist. */
async function readUsers(file: string): Promise<UsersData> {
  const content = await readFileIfExists(file);
  let users: UserRecord[] = [];
  let sessions: SessionRecord[] = [];
  if (content !== undefined) {
    try {
      ({ users, sessions } = usersFileSchema.parse(JSON.parse(content.toString('utf8'))));
    } catch (error) {
      throw new StorageError(msg.users.unreadable(file, errorDetail(error)), { cause: error });
    }
  }
  return {
    users: new Map(users.map((u) => [u.id, u])),
    sessions: new Map(sessions.map((s) => [s.hash, s])),
  };
}

function view({ id, name, role }: UserRecord): UserView {
  return { id, name, role };
}

function nameKey(name: string): string {
  return name.trim().normalize('NFC').toLowerCase();
}

function tokenHash(token: string): string {
  return sha256(token).toString('hex');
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
