# Contributing

🇫🇷 [Version française](CONTRIBUTING.md)

The reference plan is [`PLAN.md`](PLAN.md) (French); the code rules are in [`CLAUDE.md`](CLAUDE.md) (French).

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

The `conventions` CI job checks, on every pull request, the branch name, the PR title and every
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
