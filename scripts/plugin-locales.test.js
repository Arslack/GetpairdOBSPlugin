// @ts-check
// The texts of the OBS plugin live in obs-plugin/data/locale: French and English must have the
// same keys (same rule as packages/shared/src/i18n, which the `Messages` type enforces).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

/** @param {string} name */
function keys(name) {
  const text = readFileSync(
    new URL(`../obs-plugin/data/locale/${name}.ini`, import.meta.url),
    'utf8',
  );
  return text
    .split('\n')
    .filter((line) => line.trim() !== '' && !line.startsWith('#'))
    .map((line) => {
      const match = /^([A-Za-z][\w.]*)="(.*)"$/.exec(line);
      assert.ok(match, `${name}: line not of the form Key="text": ${line}`);
      assert.ok(match[2]?.trim(), `${name}: empty text for ${match[1]}`);
      return match[1];
    });
}

describe('OBS plugin texts', () => {
  it('has the same keys in French and English', () => {
    const fr = keys('fr-FR');
    const en = keys('en-US');
    assert.equal(new Set(fr).size, fr.length, 'duplicate key in fr-FR');
    assert.deepEqual([...fr].sort(), [...en].sort());
  });
});
