// @ts-check
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  changelogSection,
  isReleaseVersion,
  releaseChangelog,
  VERSION_FILES,
  versionOfTag,
} from './version.js';

const CHANGELOG = `# Changelog

## [Unreleased]

### Ajouté

- Packaging.

## [1.0.0] - 2026-01-01

- First.
`;

describe('versions', () => {
  it('accepts only X.Y.Z releases', () => {
    for (const version of ['0.1.0', '1.2.3', '10.0.12']) assert.ok(isReleaseVersion(version));
    for (const version of ['1.2', '01.2.3', '1.2.3-rc.1', 'v1.2.3', '']) {
      assert.ok(!isReleaseVersion(version), version);
    }
  });

  it('reads vX.Y.Z tags', () => {
    assert.equal(versionOfTag('v1.2.3'), '1.2.3');
    assert.equal(versionOfTag('refs/tags/v1.2.3'), '1.2.3');
    assert.equal(versionOfTag('1.2.3'), null);
    assert.equal(versionOfTag('v1.2.3-rc.1'), null);
  });

  it('lists files that all hold the same version', () => {
    const versions = VERSION_FILES.map(
      ({ file }) =>
        JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')).version,
    );
    assert.equal(new Set(versions).size, 1, versions.join(', '));
  });
});

describe('changelog', () => {
  it('extracts the section of a version', () => {
    assert.equal(changelogSection(CHANGELOG, '1.0.0'), '- First.');
    assert.equal(changelogSection(CHANGELOG, 'Unreleased'), '### Ajouté\n\n- Packaging.');
    assert.equal(changelogSection(CHANGELOG, '2.0.0'), null);
  });

  it('turns the unreleased changes into a release', () => {
    const released = releaseChangelog(CHANGELOG, '1.1.0', '2026-12-04');
    assert.equal(changelogSection(released, '1.1.0'), '### Ajouté\n\n- Packaging.');
    assert.equal(changelogSection(released, 'Unreleased'), '');
    assert.throws(() => releaseChangelog(released, '1.1.0', '2026-12-05'));
  });
});
