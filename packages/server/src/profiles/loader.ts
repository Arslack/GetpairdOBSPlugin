import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { msg, gameProfileSchema, type GameProfile } from '@texte-distant/shared';
import { errorDetail, UserError } from '../util.js';

/** Error in a game profile file; see `UserError`. */
export class ProfileError extends UserError {
  override readonly name = 'ProfileError';
}

/** `profiles/` at the root of the repository (same depth from `src/` and `dist/`). */
export const DEFAULT_PROFILES_DIR = fileURLToPath(
  new URL('../../../../profiles/', import.meta.url),
);

/** Reads and validates every `*.json` of the folder, sorted by id. */
export async function loadProfiles(dir: string = DEFAULT_PROFILES_DIR): Promise<GameProfile[]> {
  let files: string[];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith('.json')).sort();
  } catch (error) {
    throw new ProfileError(msg.profiles.folderUnreadable(dir, errorDetail(error)), {
      cause: error,
    });
  }
  const profiles: GameProfile[] = [];
  for (const name of files) {
    const file = path.join(dir, name);
    let profile: GameProfile;
    try {
      profile = gameProfileSchema.parse(JSON.parse(await readFile(file, 'utf8')));
    } catch (error) {
      throw new ProfileError(msg.profiles.invalidFile(file, errorDetail(error)), { cause: error });
    }
    if (profiles.some((p) => p.id === profile.id)) {
      throw new ProfileError(msg.profiles.duplicate(profile.id));
    }
    profiles.push(profile);
  }
  return profiles.sort((a, b) => a.id.localeCompare(b.id));
}
