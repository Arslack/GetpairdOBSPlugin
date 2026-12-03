import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import path from 'node:path';
import { msg } from '@texte-distant/shared';
import * as z from 'zod';
import { readFileIfExists, SerialQueue, StorageError, writeFileAtomic } from './files.js';

export const SECRETS_FILE = 'secrets.json';
export const KEY_FILE = 'secret.key';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32;
const IV_BYTES = 12;
/** Owner read/write only (Linux / macOS; ignored on Windows, where the profile folder is private). */
const PRIVATE_MODE = 0o600;

const encryptedFileSchema = z.object({
  version: z.literal(1),
  algorithm: z.literal(ALGORITHM),
  iv: z.string(),
  tag: z.string(),
  data: z.string(),
});

const secretsSchema = z.record(z.string(), z.record(z.string(), z.string()));
export type SecretValues = Record<string, string>;

/**
 * Secrets of each Source (cookies, API keys), encrypted with AES-256-GCM in `secrets.json`.
 * The key is generated on first start in `secret.key`. Values are never logged.
 */
export class SecretStore {
  private readonly queue = new SerialQueue();

  private constructor(
    private readonly file: string,
    private readonly key: Buffer,
    private readonly secrets: Map<string, SecretValues>,
  ) {}

  static async open(dataDir: string): Promise<SecretStore> {
    const file = path.join(dataDir, SECRETS_FILE);
    const content = await readFileIfExists(file);
    // A new key is only made for new secrets: never over secrets encrypted with a lost key.
    const key = await loadOrCreateKey(
      path.join(dataDir, KEY_FILE),
      content === undefined ? null : file,
    );
    const secrets = content === undefined ? {} : decrypt(file, key, content.toString('utf8'));
    return new SecretStore(file, key, new Map(Object.entries(secrets)));
  }

  /** Copy of the secrets of a Source (empty when it has none). */
  get(sourceId: string): SecretValues {
    return { ...this.secrets.get(sourceId) };
  }

  set(sourceId: string, values: SecretValues): Promise<void> {
    this.secrets.set(sourceId, { ...values });
    return this.persist();
  }

  delete(sourceId: string): Promise<void> {
    if (!this.secrets.delete(sourceId)) return Promise.resolve();
    return this.persist();
  }

  /** Resolves once every write started so far has ended. */
  idle(): Promise<void> {
    return this.queue.idle();
  }

  private persist(): Promise<void> {
    const content = encrypt(this.key, Object.fromEntries(this.secrets));
    return this.queue.run(() => writeFileAtomic(this.file, content, PRIVATE_MODE));
  }
}

async function loadOrCreateKey(file: string, secretsFile: string | null): Promise<Buffer> {
  const existing = await readFileIfExists(file);
  if (existing !== undefined) {
    if (existing.length !== KEY_BYTES) throw new StorageError(msg.storage.invalidKey(file));
    return existing;
  }
  if (secretsFile !== null) throw new StorageError(msg.storage.missingKey(file, secretsFile));
  const key = randomBytes(KEY_BYTES);
  await writeFileAtomic(file, key, PRIVATE_MODE);
  return key;
}

function encrypt(key: Buffer, secrets: Record<string, SecretValues>): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(secrets), 'utf8'), cipher.final()]);
  const file: z.infer<typeof encryptedFileSchema> = {
    version: 1,
    algorithm: ALGORITHM,
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

function decrypt(file: string, key: Buffer, content: string): Record<string, SecretValues> {
  try {
    const envelope = encryptedFileSchema.parse(JSON.parse(content));
    const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(envelope.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(envelope.data, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    return secretsSchema.parse(JSON.parse(plain));
  } catch (error) {
    throw new StorageError(msg.storage.undecipherable(file), { cause: error });
  }
}
