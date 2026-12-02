import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { counterDefault, selectProfile } from '@texte-distant/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadProfiles, ProfileError } from './loader.js';

describe('loadProfiles', () => {
  it('loads the profiles of the repository (mtg, generic)', async () => {
    const profiles = await loadProfiles();
    expect(profiles.map((p) => p.id)).toEqual(['generic', 'mtg']);
    const mtg = selectProfile(profiles, 'Magic: The Gathering');
    expect(mtg.id).toBe('mtg');
    const life = mtg.playerCounters.find((c) => c.key === 'life');
    if (life === undefined) throw new Error('no life counter');
    expect(counterDefault(life, 'Duel Commander')).toBe('20');
    expect(counterDefault(life, 'Commander')).toBe('40');
  });

  describe('with invalid files', () => {
    let dir: string;
    beforeEach(async () => {
      dir = await mkdtemp(path.join(tmpdir(), 'texte-distant-profiles-'));
    });
    afterEach(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    it('names the file and the faulty field', async () => {
      await writeFile(path.join(dir, 'bad.json'), '{"id": "bad", "playerCounters": [{}]}');
      const error = await loadProfiles(dir).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ProfileError);
      expect((error as Error).message).toMatch(/bad\.json/);
      expect((error as Error).message).toMatch(/displayName/);
    });

    it('reports a missing folder in French', async () => {
      await expect(loadProfiles(path.join(dir, 'absent'))).rejects.toThrow(
        /Dossier des profils de jeu illisible/,
      );
    });

    it('refuses two profiles with the same id', async () => {
      const profile = '{"id": "x", "displayName": "X"}';
      await writeFile(path.join(dir, 'a.json'), profile);
      await writeFile(path.join(dir, 'b.json'), profile);
      await expect(loadProfiles(dir)).rejects.toThrow(/même identifiant/);
    });
  });
});
