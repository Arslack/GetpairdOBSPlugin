// @ts-check
/**
 * Naming rules of CONTRIBUTING.md (branches, commits, pull request titles), as pure functions.
 * Each check returns `null` when the text follows the rule, else the reason in English.
 */

const MILESTONE_OR_TICKET = String.raw`(?:M\d+|#?\d+)`;
const COMMIT_TYPES = [
  'feat',
  'bugfix',
  'refacto',
  'perf',
  'style',
  'docs',
  'test',
  'build',
  'ci',
  'chore',
];
const WORD = '[a-z0-9]+';

const BRANCH = new RegExp(
  String.raw`^(?:feature|bugfix|hotfix|refacto)/(?:M\d+|\d+)-${WORD}-${WORD}-${WORD}$`,
);
const SUBJECT = new RegExp(
  String.raw`^(${COMMIT_TYPES.join('|')})\(${WORD}(?:-${WORD})?\) : ${MILESTONE_OR_TICKET} : (.+)$`,
);
/** Fix asked for in a PR review: `refacto/M4 : rename the timer field`. */
const REVIEW_FIX = new RegExp(String.raw`^refacto/${MILESTONE_OR_TICKET} : (.+)$`);
const MAX_DESCRIPTION_WORDS = 5;

/** @param {string} branch */
export function checkBranch(branch) {
  return BRANCH.test(branch)
    ? null
    : `branch "${branch}" must look like <feature|bugfix|hotfix|refacto>/<M4 or issue number>-<three-word-description>`;
}

/** @param {string} title  first line of a commit message, or a pull request title */
export function checkSubject(title) {
  const match = SUBJECT.exec(title) ?? REVIEW_FIX.exec(title);
  if (match === null) {
    return `"${title}" must look like type(subject) : <M4 or issue> : <description>, with type in ${COMMIT_TYPES.join(', ')} (or refacto/<M4> : <description> for a review fix)`;
  }
  const description = match.at(-1)?.trim() ?? '';
  const words = description.split(/\s+/).filter(Boolean).length;
  return words <= MAX_DESCRIPTION_WORDS
    ? null
    : `"${title}": the description has ${words} words, ${MAX_DESCRIPTION_WORDS} at most`;
}

/** @param {string} message  full commit message */
export function checkCommit(message) {
  const [subject = '', ...body] = message.trimEnd().split('\n');
  const subjectError = checkSubject(subject);
  if (subjectError !== null) return subjectError;
  const bullet = body.find((line) => /^\s*[-*•]\s/.test(line));
  return bullet === undefined
    ? null
    : `"${subject}": no bullet list in the body ("${bullet.trim()}")`;
}
