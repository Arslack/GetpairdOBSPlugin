// @ts-check
/**
 * Writes the wiki pages of the user guide into a clone of the wiki (workflow `wiki.yml`):
 *
 *   GITHUB_REPOSITORY=<owner/name> node scripts/build-wiki.js <wiki folder>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { WIKI_HOME, WIKI_PAGES, toWikiPage } from './wiki.js';

const [folder] = process.argv.slice(2);
const repository = process.env['GITHUB_REPOSITORY'];
if (!folder || !repository) {
  console.error('Usage: GITHUB_REPOSITORY=<owner/name> node scripts/build-wiki.js <wiki folder>');
  process.exit(1);
}

writeFileSync(path.join(folder, 'Home.md'), WIKI_HOME);
for (const { source, page } of WIKI_PAGES) {
  const markdown = readFileSync(source, 'utf8');
  writeFileSync(path.join(folder, `${page}.md`), toWikiPage(markdown, source, repository));
}
