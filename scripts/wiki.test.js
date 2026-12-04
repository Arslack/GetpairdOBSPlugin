// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { WIKI_HOME, WIKI_PAGES, toWikiPage } from './wiki.js';

const repo = 'owner/name';
/** @param {string} markdown */
const fr = (markdown) => toWikiPage(markdown, 'docs/USAGE.md', repo);
/** @param {string} markdown */
const en = (markdown) => toWikiPage(markdown, 'docs/en/USAGE.md', repo);

describe('wiki pages', () => {
  it('links the other language to its wiki page, anchor included', () => {
    assert.equal(fr('[EN](en/USAGE.md)'), '[EN](User-guide)');
    assert.equal(
      en('[FR](../USAGE.md#2-ouvrir-le-dock)'),
      '[FR](Guide-utilisation#2-ouvrir-le-dock)',
    );
  });

  it('links the guides to each other', () => {
    assert.equal(
      fr('[plugin](PLUGIN.md#2-connexion-au-serveur)'),
      '[plugin](Plugin-OBS#2-connexion-au-serveur)',
    );
    assert.equal(
      toWikiPage('[guide](USAGE.md) [FR](../PLUGIN.md)', 'docs/en/PLUGIN.md', repo),
      '[guide](User-guide) [FR](Plugin-OBS)',
    );
  });

  it('shows images from their raw file', () => {
    assert.equal(
      fr('![Direct](images/fr/direct.png)'),
      '![Direct](https://github.com/owner/name/raw/main/docs/images/fr/direct.png)',
    );
    assert.equal(
      en('![Live](../images/en/direct.png)'),
      '![Live](https://github.com/owner/name/raw/main/docs/images/en/direct.png)',
    );
  });

  it('links other files to their page on GitHub', () => {
    assert.equal(
      fr('[`SOURCES.md`](SOURCES.md#dossier-de-données)'),
      '[`SOURCES.md`](https://github.com/owner/name/blob/main/docs/SOURCES.md#dossier-de-données)',
    );
    assert.equal(
      en('[plan](../../PLAN.md)'),
      '[plan](https://github.com/owner/name/blob/main/PLAN.md)',
    );
  });

  it('keeps anchors in the page and absolute links', () => {
    const text = '[§5](#5-piloter-le-direct) [site](https://getpaird.io)';
    assert.equal(fr(text), text);
  });

  it('links every page from the home page, French first', () => {
    for (const { page } of WIKI_PAGES) assert.ok(WIKI_HOME.includes(`(${page})`), page);
    assert.match(WIKI_HOME, /🇫🇷 \[Installation\]\(Installation\) · /);
    assert.match(WIKI_HOME, /🇬🇧 \[Installing\]\(Installing\) · /);
  });
});
