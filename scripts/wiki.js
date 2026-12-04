// @ts-check
/**
 * Wiki pages built from the user guides listed in `WIKI_PAGES`, so that the guides are written once
 * in the repository. Pure functions, used by `build-wiki.js`.
 */
import path from 'node:path';

/** Guide files of the repository, the wiki page each one becomes and its title on the home page. */
export const WIKI_PAGES = [
  { source: 'docs/INSTALL.md', page: 'Installation', title: 'Installation' },
  { source: 'docs/en/INSTALL.md', page: 'Installing', title: 'Installing' },
  { source: 'docs/USAGE.md', page: 'Guide-utilisation', title: "Guide d'utilisation" },
  { source: 'docs/en/USAGE.md', page: 'User-guide', title: 'User guide' },
  { source: 'docs/PLUGIN.md', page: 'Plugin-OBS', title: 'Plugin OBS' },
  { source: 'docs/en/PLUGIN.md', page: 'OBS-plugin', title: 'OBS plugin' },
  { source: 'docs/TROUBLESHOOTING.md', page: 'Depannage', title: 'Dépannage' },
  { source: 'docs/en/TROUBLESHOOTING.md', page: 'Troubleshooting', title: 'Troubleshooting' },
  {
    source: 'docs/MIGRATION.md',
    page: 'Migration-depuis-le-script',
    title: 'Migration depuis le script',
  },
  {
    source: 'docs/en/MIGRATION.md',
    page: 'Migrating-from-the-script',
    title: 'Migrating from the script',
  },
];

/** @param {boolean} english */
const homeLinks = (english) =>
  WIKI_PAGES.filter((p) => p.source.startsWith('docs/en/') === english)
    .map((p) => `[${p.title}](${p.page})`)
    .join(' · ');

/** Home page of the wiki: the guides of each language. */
export const WIKI_HOME = `# Texte distant

- 🇫🇷 ${homeLinks(false)}
- 🇬🇧 ${homeLinks(true)}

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
