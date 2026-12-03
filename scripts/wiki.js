// @ts-check
/**
 * Wiki pages built from the user guide (docs/USAGE.md and docs/en/USAGE.md), so that the guide is
 * written once in the repository. Pure functions, used by `build-wiki.js`.
 */
import path from 'node:path';

/** Guide files of the repository and the wiki page each one becomes. */
export const WIKI_PAGES = [
  { source: 'docs/USAGE.md', page: 'Guide-utilisation' },
  { source: 'docs/en/USAGE.md', page: 'User-guide' },
];

/** Home page of the wiki: one link per language. */
export const WIKI_HOME = `# Texte distant

- 🇫🇷 [Guide d'utilisation](Guide-utilisation)
- 🇬🇧 [User guide](User-guide)

Ces pages sont générées depuis \`docs/USAGE.md\` : modifiez le dépôt, pas le wiki.
These pages are generated from \`docs/en/USAGE.md\`: edit the repository, not the wiki.
`;

/**
 * Rewrites the relative links of a guide for the wiki: another guide becomes its wiki page,
 * an image its raw file, any other file its page on GitHub. Anchors and absolute links are kept.
 *
 * @param {string} markdown content of the guide
 * @param {string} source path of the guide in the repository (e.g. `docs/USAGE.md`)
 * @param {string} repository `owner/name`
 * @param {string} [branch]
 * @returns {string}
 */
export function toWikiPage(markdown, source, repository, branch = 'main') {
  return markdown.replace(/\]\(([^)\s]+)\)/g, (link, /** @type {string} */ target) => {
    if (/^[a-z]+:/i.test(target) || target.startsWith('#')) return link;
    const [file = '', anchor] = target.split('#');
    const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(source), file));
    const suffix = anchor === undefined ? '' : `#${anchor}`;
    const page = WIKI_PAGES.find((p) => p.source === resolved)?.page;
    if (page !== undefined) return `](${page}${suffix})`;
    const kind = /\.(png|jpe?g|gif|svg|webp)$/i.test(resolved) ? 'raw' : 'blob';
    return `](https://github.com/${repository}/${kind}/${branch}/${resolved}${suffix})`;
  });
}
