#!/usr/bin/env node
// @ts-check
// Version of the project (see scripts/version.js):
//
//   node scripts/release-version.js set 1.2.0      # before tagging: versions + CHANGELOG
//   node scripts/release-version.js check v1.2.0   # the tag matches the versions (CI)
//   node scripts/release-version.js notes 1.2.0    # CHANGELOG section (release notes)
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  changelogSection,
  isReleaseVersion,
  releaseChangelog,
  VERSION_FILES,
  versionOfTag,
} from './version.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const at = (/** @type {string} */ file) => path.join(root, file);
const changelogFile = at('CHANGELOG.md');
const [command, argument = ''] = process.argv.slice(2);

/**
 * @param {string} message
 * @returns {never}
 */
function fail(message) {
  console.error(message);
  process.exit(1);
}

switch (command) {
  case 'set': {
    if (!isReleaseVersion(argument)) fail(`Not a release version (X.Y.Z): ${argument}`);
    for (const { file, indent } of VERSION_FILES) {
      const data = JSON.parse(readFileSync(at(file), 'utf8'));
      data.version = argument;
      writeFileSync(at(file), `${JSON.stringify(data, null, indent)}\n`);
    }
    const date = new Date().toISOString().slice(0, 10);
    writeFileSync(
      changelogFile,
      releaseChangelog(readFileSync(changelogFile, 'utf8'), argument, date),
    );
    console.log(`Version ${argument} set; commit, merge, then tag v${argument}.`);
    break;
  }
  case 'check': {
    const version = versionOfTag(argument);
    if (version === null) fail(`Not a release tag (vX.Y.Z): ${argument}`);
    const wrong = VERSION_FILES.filter(
      ({ file }) => JSON.parse(readFileSync(at(file), 'utf8')).version !== version,
    ).map(({ file }) => file);
    if (wrong.length > 0) fail(`Version other than ${version} in: ${wrong.join(', ')}`);
    if (!changelogSection(readFileSync(changelogFile, 'utf8'), version)) {
      fail(`CHANGELOG.md: no section for ${version}`);
    }
    console.log(`Tag ${argument} matches the versions and the CHANGELOG.`);
    break;
  }
  case 'notes': {
    const notes = changelogSection(readFileSync(changelogFile, 'utf8'), argument);
    if (notes === null) fail(`CHANGELOG.md: no section for ${argument}`);
    console.log(notes);
    break;
  }
  default:
    fail('Usage: release-version.js set X.Y.Z | check vX.Y.Z | notes X.Y.Z');
}
