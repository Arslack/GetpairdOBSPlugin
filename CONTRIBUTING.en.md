# Contributing

🇫🇷 [Version française](CONTRIBUTING.md)

The reference plan is [`PLAN.md`](PLAN.md) (French); the code rules are in [`CLAUDE.md`](CLAUDE.md) (French).
The project is under the GPL-2.0-or-later license ([`LICENSE`](LICENSE)): a contribution is
published under this same license.

## Branches

```
<type>/<milestone or ticket>-<three-word-description>
```

| Type       | Use                              | Example                                |
| ---------- | -------------------------------- | -------------------------------------- |
| `feature/` | new feature                      | `feature/M4-websocket-server-protocol` |
| `bugfix/`  | bug fix                          | `bugfix/12-timer-freeze-outage`        |
| `hotfix/`  | bug fix on the production branch | `hotfix/15-secret-key-missing`         |
| `refacto/` | code rework                      | `refacto/M4-split-station-manager`     |

- Milestone in upper case (`M4`, as in `PLAN.md`); ticket = GitHub issue number (`12`).
- Description in English, lower case, words separated by hyphens.

## Commits

```
type(two-word-subject) : <milestone or ticket> : <4-5 word description>
```

Example: `feat(color-rules) : M4 : lock default color rules`

| Type      | Use                                                    |
| --------- | ------------------------------------------------------ |
| `feat`    | new feature                                            |
| `bugfix`  | bug fix (not `fix`)                                    |
| `refacto` | same behaviour, less code or renaming (not `refactor`) |
| `perf`    | performance                                            |
| `style`   | formatting only                                        |
| `docs`    | documentation                                          |
| `test`    | tests                                                  |
| `build`   | build, dependencies, packaging                         |
| `ci`      | continuous integration                                 |
| `chore`   | other maintenance                                      |

- Description in English, 4 to 5 words at most; no bullet list in the message body.
- **Fixes asked for in a PR review**: `refacto/<milestone> : <4-5 word description>`
  (always `refacto`, even for a bug or a message), on the last branch of the PR stack;
  the reviewer is told with a comment on the PR.

## Pull requests

- One PR per feature or fix.
- Title in the commit format (it becomes the message of the merge commit), in English.
- Description in English, short, in a single paragraph, without "Changes" or "To check" sections.
- Title and description are shown to the user before the PR is opened.
- Squash merge preferred. Exception: stacked PRs are merged bottom-up with merge commits,
  through GitHub's `merge-async` API.

## Automatic check

The `conventions.yml` workflow (`conventions` job) checks, on every pull request and whenever its
title changes, the branch name, the PR title and every
commit (merge commits excepted), with [`scripts/check-conventions.js`](scripts/check-conventions.js).
Locally:

```bash
BRANCH=$(git branch --show-current) node scripts/check-conventions.js origin/main HEAD
```

The OBS plugin (`obs-plugin/`) has its own workflow (`obs-plugin.yml`: core tests, Windows and Ubuntu
builds), run when it changes. Its C++ code follows the OBS `.clang-format`:

```bash
clang-format -i $(git ls-files 'obs-plugin/src/*.cpp' 'obs-plugin/src/*.hpp' 'obs-plugin/tests/*.cpp' | grep -v third-party)
```

## Publishing a version

A version ([SemVer](https://semver.org/)) holds for the server, the dock and the OBS plugin.

1. On a branch (`feature/<milestone>-…`), set the version: `node scripts/release-version.js set X.Y.Z`
   (the `package.json` files, `obs-plugin/buildspec.json`, and the `[Unreleased]` section of `CHANGELOG.md`
   becomes `[X.Y.Z] - date`). Pull request, merge.
2. On an up-to-date `main`: `git tag vX.Y.Z && git push origin vX.Y.Z`.
3. The `release.yml` workflow checks that the tag matches the versions and the CHANGELOG, builds the
   server (Windows installer, `.deb`, portable executables), the plugin (`obs-plugin.yml`) and publishes
   the Release with the notes of the CHANGELOG and `SHA256SUMS.txt`.

The server and the plugin then offer the update (see [`docs/en/INSTALL.md`](docs/en/INSTALL.md#4-updates)).
Before publishing: the manual check of [`docs/en/PLUGIN.md`](docs/en/PLUGIN.md#8-manual-check).

A published Release is never replaced nor deleted: its files are used to go back (see
[`docs/en/INSTALL.md`](docs/en/INSTALL.md#going-back-to-an-earlier-version)). A faulty version is
fixed by a new version (`X.Y.Z+1`), not by moving the tag.
