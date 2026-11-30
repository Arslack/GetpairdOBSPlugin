/**
 * Command-line access to the Sources until the dock exists (M5):
 *
 *   pnpm --filter @texte-distant/server cli sources
 *   pnpm --filter @texte-distant/server cli add "<nom>" <https://getpaird.io/overlay/<token>/data | fichier.json>
 *   pnpm --filter @texte-distant/server cli login <source>
 *   pnpm --filter @texte-distant/server cli logout <source>
 *   pnpm --filter @texte-distant/server cli poll [source]
 *   pnpm --filter @texte-distant/server cli remove <source>
 *
 * Options: --data-dir <dossier> (default: see storage/data-dir.ts).
 * A cookie pasted by hand is read from the GETPAIRD_COOKIE environment variable.
 */
import { resolve } from 'node:path';
import { FEATURED_SLOTS, type Source } from '@texte-distant/shared';
import { BrowserLoginService } from '../browser/login.js';
import { createDefaultRegistry } from '../providers/registry.js';
import { ProviderError } from '../providers/types.js';
import { SourceError, SourceManager } from '../sources/source-manager.js';
import { ConfigStore } from '../storage/config-store.js';
import { resolveDataDir } from '../storage/data-dir.js';
import { StorageError } from '../storage/files.js';
import { SecretStore } from '../storage/secret-store.js';

const USAGE = `Commandes :
  sources                          liste des Sources
  add <nom> <URL « data » | fichier.json>
  remove <source>
  login <source>                   ouvre la fenêtre de connexion getpaird
  logout <source>                  oublie la connexion et le cookie
  poll [source]                    interroge en continu et affiche l'état (Ctrl+C pour arrêter)
Option : --data-dir <dossier>`;

async function main(argv: string[]): Promise<number> {
  const dataDirIndex = argv.indexOf('--data-dir');
  const dataDir =
    dataDirIndex >= 0 && argv[dataDirIndex + 1] !== undefined
      ? resolve(argv[dataDirIndex + 1] ?? '')
      : resolveDataDir();
  const args = dataDirIndex >= 0 ? argv.toSpliced(dataDirIndex, 2) : argv;
  const [command, ...rest] = args;

  const manager = new SourceManager({
    registry: createDefaultRegistry(),
    config: await ConfigStore.open(dataDir),
    secrets: await SecretStore.open(dataDir),
    browser: new BrowserLoginService(dataDir),
  });
  const find = (key: string | undefined): Source => {
    const wanted = key?.toLowerCase();
    const source = manager.sources.find(
      (s) => s.id.toLowerCase() === wanted || s.name.toLowerCase() === wanted,
    );
    if (source === undefined) throw new SourceError(`Source introuvable : ${key ?? '(aucune)'}`);
    return source;
  };

  switch (command) {
    case 'sources':
      console.log(`Dossier de données : ${dataDir}`);
      for (const s of manager.sources) {
        const target = s.config['mode'] === 'replay' ? s.config['replayFile'] : s.config['url'];
        console.log(`- ${s.name} (${s.id}) ${s.enabled ? '' : '[désactivée] '}→ ${String(target)}`);
      }
      if (manager.sources.length === 0) console.log('(aucune Source)');
      return 0;

    case 'add': {
      const [name, target] = rest;
      if (name === undefined || target === undefined) break;
      const isUrl = /^https?:\/\//i.test(target);
      const source = await manager.create({
        name,
        providerId: 'getpaird',
        config: isUrl
          ? { mode: 'live', url: target, cookie: process.env['GETPAIRD_COOKIE'] ?? '' }
          : { mode: 'replay', replayFile: resolve(process.env['INIT_CWD'] ?? '.', target) },
      });
      console.log(`Source créée : ${source.name} (${source.id})`);
      return 0;
    }

    case 'remove':
      await manager.remove(find(rest[0]).id);
      console.log('Source supprimée.');
      return 0;

    case 'login': {
      const source = find(rest[0]);
      console.log('Connectez-vous à getpaird dans la fenêtre qui s’ouvre (5 minutes maximum)…');
      const result = await manager.login(source.id);
      console.log(result.message);
      return result.ok ? 0 : 1;
    }

    case 'logout':
      await manager.logout(find(rest[0]).id);
      console.log('Connexion et cookie oubliés.');
      return 0;

    case 'poll':
      await poll(manager, rest[0] === undefined ? null : find(rest[0]));
      return 0;
  }
  console.error(USAGE);
  return 2;
}

async function poll(manager: SourceManager, only: Source | null): Promise<void> {
  const shown = (id: string) => only === null || only.id === id;
  const name = (id: string) => manager.sources.find((s) => s.id === id)?.name ?? id;
  const time = () => new Date().toLocaleTimeString('fr-FR');

  manager.on('state', (id, state) => {
    if (!shown(id)) return;
    const error = state.lastError && state.status !== 'OK' ? ` — ${state.lastError.message}` : '';
    const login = state.needsLogin ? ' [reconnexion nécessaire]' : '';
    console.log(`${time()} [${name(id)}] état ${state.status}${login}${error}`);
  });
  manager.on('login', (id, result) => {
    if (shown(id)) console.log(`${time()} [${name(id)}] ${result.message}`);
  });
  manager.on('timer', (id, timer) => {
    if (!shown(id)) return;
    const snapshot = manager.getSnapshot(id);
    const slots = FEATURED_SLOTS.flatMap((slot) => {
      const pairing = snapshot?.pairings.find((p) => p.id === snapshot.featured[slot]);
      if (pairing === undefined) return [];
      const life = (p: typeof pairing.p1 | null) => p?.counters['life'] ?? '-';
      return [
        `S${slot} ${pairing.p1.name} ${life(pairing.p1)}–${life(pairing.p2)} ${pairing.p2?.name ?? 'bye'}`,
      ];
    });
    const latency = manager.getState(id)?.latencyMs;
    console.log(
      `${time()} [${name(id)}] ${snapshot?.round.label ?? ''} ${timer.text || '--:--'}${timer.paused ? ' (pause)' : ''}  ${slots.join(' | ')}${latency == null ? '' : `  (${latency} ms)`}`,
    );
  });

  if (only !== null && !only.enabled) await manager.update(only.id, { enabled: true });
  manager.start();
  console.log('Interrogation en cours, Ctrl+C pour arrêter.');
  await new Promise<void>((done) => process.once('SIGINT', done));
  await manager.stop();
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  if (
    error instanceof ProviderError ||
    error instanceof SourceError ||
    error instanceof StorageError
  ) {
    console.error(error.message);
    process.exitCode = 1;
  } else {
    throw error;
  }
}
