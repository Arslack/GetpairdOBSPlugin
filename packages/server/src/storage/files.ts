import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { msg } from '@texte-distant/shared';
import { errorDetail, UserError } from '../util.js';

/** Owner read/write only (Linux / macOS; ignored on Windows, where the profile folder is private). */
export const PRIVATE_MODE = 0o600;

/** Storage failure; see `UserError`. */
export class StorageError extends UserError {
  override readonly name = 'StorageError';
}

/**
 * Writes through a temporary file then a rename, so that a crash never leaves a half-written
 * file. On Windows the rename is retried briefly when an antivirus or indexer holds the file.
 */
export async function writeFileAtomic(
  file: string,
  content: string | Uint8Array,
  mode?: number,
): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, content, mode === undefined ? undefined : { mode });
    for (let attempt = 0; ; attempt++) {
      try {
        await rename(tmp, file);
        return;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if (attempt >= 4 || !['EPERM', 'EACCES', 'EBUSY'].includes(code ?? '')) throw error;
        await sleep(50 * (attempt + 1));
      }
    }
  } catch (error) {
    await rm(tmp, { force: true });
    throw error;
  }
}

/** File contents, or `undefined` when the file does not exist. */
export async function readFileIfExists(file: string): Promise<Buffer | undefined> {
  try {
    return await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw new StorageError(msg.storage.unreadable(file, errorDetail(error)), {
      cause: error,
    });
  }
}

/** Runs async tasks one after the other (e.g. writes to the same file). */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task, task);
    this.tail = result.catch(() => undefined);
    return result;
  }

  /** Resolves once every task queued so far has ended. */
  idle(): Promise<void> {
    return this.run(() => Promise.resolve());
  }
}
