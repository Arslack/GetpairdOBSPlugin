import { createInterface } from 'node:readline';
import { msg, userRoleSchema, type UserRole } from '@texte-distant/shared';
import { UserError } from '../util.js';
import type { Accounts } from './accounts.js';

const SET_PASSWORD_FLAG = '--set-password';

export interface SetPasswordArgs {
  name: string;
  /** Role of a new account (`admin` by default), or the new role of an existing one. */
  role: UserRole | undefined;
}

/** `--set-password <name> [--role admin|operator]`; `null` without the flag. */
export function parseSetPasswordArgs(argv: readonly string[]): SetPasswordArgs | null {
  const at = argv.indexOf(SET_PASSWORD_FLAG);
  if (at < 0) return null;
  const name = argv[at + 1]?.trim();
  if (name === undefined || name === '' || name.startsWith('--')) {
    throw new UserError(msg.setPassword.usage);
  }
  const roleAt = argv.indexOf('--role');
  if (roleAt < 0) return { name, role: undefined };
  const value = argv[roleAt + 1] ?? '';
  const role = userRoleSchema.safeParse(value);
  if (!role.success) throw new UserError(msg.setPassword.invalidRole(value));
  return { name, role: role.data };
}

export interface SetPasswordIo {
  /** Reads a password: hidden on a terminal, a line of the standard input otherwise. */
  readPassword: (prompt: string) => Promise<string>;
  log: (line: string) => void;
}

/**
 * `texte-distant --set-password <name>`: creates the account (administrator by default) or
 * changes its password, for a forgotten password or a server without dock. The server must be
 * stopped: it reads the file again before its own changes, but checks the sessions in memory,
 * so the sessions closed here would stay open until its next change.
 */
export async function setPassword(
  accounts: Accounts,
  args: SetPasswordArgs,
  io: SetPasswordIo,
): Promise<void> {
  const password = await io.readPassword(msg.setPassword.prompt(args.name));
  if (password === '') throw new UserError(msg.setPassword.cancelled);
  if ((await io.readPassword(msg.setPassword.confirm)) !== password) {
    throw new UserError(msg.setPassword.mismatch);
  }
  const existing = accounts.findByName(args.name);
  if (existing === undefined) {
    const role = args.role ?? 'admin';
    await accounts.create({ name: args.name, role, password });
    io.log(msg.setPassword.created(args.name, role));
    return;
  }
  await accounts.update(existing.id, { password, role: args.role });
  io.log(msg.setPassword.changed(existing.name));
}

/** Terminal input for `setPassword`. */
export function terminalIo(): SetPasswordIo {
  return {
    readPassword: (prompt) => (process.stdin.isTTY ? readHidden(prompt) : readLine(prompt)),
    log: (line) => console.log(line),
  };
}

let lines: AsyncIterator<string> | null = null;

/** Lines of a piped standard input, shared by both questions. */
function lineReader(): AsyncIterator<string> {
  lines ??= createInterface({ input: process.stdin })[Symbol.asyncIterator]();
  return lines;
}

async function readLine(prompt: string): Promise<string> {
  process.stdout.write(prompt);
  const next = await lineReader().next();
  process.stdout.write('\n');
  return next.done === true ? '' : next.value;
}

/** Reads a line without echoing it; Ctrl+C cancels. */
function readHidden(prompt: string): Promise<string> {
  const { stdin, stdout } = process;
  stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  stdin.resume();
  return new Promise((resolve, reject) => {
    let value = '';
    const end = () => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          end();
          resolve(value);
          return;
        }
        if (char === '\u0003' || char === '\u0004') {
          end();
          reject(new UserError(msg.setPassword.cancelled));
          return;
        }
        if (char === '\u007f' || char === '\b') value = Array.from(value).slice(0, -1).join('');
        else if (char >= ' ') value += char;
      }
    };
    stdin.on('data', onData);
  });
}
