// @ts-check
/**
 * Wiki pages built from the user guides (docs/INSTALL.md, USAGE.md, PLUGIN.md, TROUBLESHOOTING.md,
 * MIGRATION.md and their English versions),
 * so that the guides are written once in the repository. Pure functions, used by `build-wiki.js`.
 */
import path from 'node:path';

/** Guide files of the repository and the wiki page each one becomes. */
export const WIKI_PAGES = [
  { source: 'docs/INSTALL.md', page: 'Installation' },
  { source: 'docs/en/INSTALL.md', page: 'Installing' },
  { source: 'docs/USAGE.md', page: 'Guide-utilisation' },
  { source: 'docs/en/USAGE.md', page: 'User-guide' },
  { source: 'docs/PLUGIN.md', page: 'Plugin-OBS' },
  { source: 'docs/en/PLUGIN.md', page: 'OBS-plugin' },
  { source: 'docs/TROUBLESHOOTING.md', page: 'Depannage' },
  { source: 'docs/en/TROUBLESHOOTING.md', page: 'Troubleshooting' },
  { source: 'docs/MIGRATION.md', page: 'Migration-depuis-le-script' },
  { source: 'docs/en/MIGRATION.md', page: 'Migrating-from-the-script' },
];

/** Home page of the wiki: one link per language. */
export const WIKI_HOME = `# Texte distant

- 🇫🇷 [Installation](Installation) · [Guide d'utilisation](Guide-utilisation) · [Plugin OBS](Plugin-OBS) · [Dépannage](Depannage) · [Migration depuis le script](Migration-depuis-le-script)
- 🇬🇧 [Installing](Installing) · [User guide](User-guide) · [OBS plugin](OBS-plugin) · [Troubleshooting](Troubleshooting) · [Migrating from the script](Migrating-from-the-script)

Ces pages sont générées depuis \`docs/\` : modifiez le dépôt, pas le wiki.
These pages are generated from \`docs/en/\`: edit the repository, not the wiki.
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
