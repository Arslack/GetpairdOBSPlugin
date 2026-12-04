// @ts-check
// Version of the project (PLAN.md §17): one SemVer number for the server, the dock and the
// OBS plugin, set by `node scripts/release-version.js set X.Y.Z` and checked when a `vX.Y.Z`
// tag is pushed (.github/workflows/release.yml).

/** Files holding the version, with the JSON indentation they use. */
export const VERSION_FILES = [
  { file: 'package.json', indent: 2 },
  { file: 'packages/shared/package.json', indent: 2 },
  { file: 'packages/server/package.json', indent: 2 },
  { file: 'packages/dock/package.json', indent: 2 },
  { file: 'obs-plugin/buildspec.json', indent: 4 },
];

/** `1.2.3` (a release: no pre-release or build suffix). */
export function isReleaseVersion(/** @type {string} */ version) {
  return /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version);
}

/** `v1.2.3` → `1.2.3`; `null` for another tag. */
export function versionOfTag(/** @type {string} */ tag) {
  const version = /^(?:refs\/tags\/)?v(.+)$/.exec(tag)?.[1];
  return version !== undefined && isReleaseVersion(version) ? version : null;
}

/** Text of the CHANGELOG section of `version` (without its heading); `null` if missing. */
export function changelogSection(/** @type {string} */ changelog, /** @type {string} */ version) {
  const lines = changelog.split('\n');
  const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
  if (start < 0) return null;
  const end = lines.findIndex((line, index) => index > start && line.startsWith('## '));
  return lines
    .slice(start + 1, end < 0 ? undefined : end)
    .join('\n')
    .trim();
}

/** Turns `## [Unreleased]` into the section of `version`, under a new empty `Unreleased`. */
export function releaseChangelog(
  /** @type {string} */ changelog,
  /** @type {string} */ version,
  /** @type {string} */ date,
) {
  const heading = '## [Unreleased]';
  if (!changelog.includes(heading)) throw new Error(`CHANGELOG.md: "${heading}" missing`);
  if (changelogSection(changelog, version) !== null) {
    throw new Error(`CHANGELOG.md: version ${version} already present`);
  }
  return changelog.replace(heading, `${heading}\n\n## [${version}] - ${date}`);
}
