/**
 * Command-line access to the Sources and stations until the dock exists (M5):
 *
 *   pnpm --filter @texte-distant/server cli sources
 *   pnpm --filter @texte-distant/server cli add "<nom>" <https://getpaird.io/overlay/<token>/data | fichier.json>
 *   pnpm --filter @texte-distant/server cli login <source>
 *   pnpm --filter @texte-distant/server cli station add "<nom>" <source>
 *   pnpm --filter @texte-distant/server cli fields <poste>
 *   … (`cli` without argument lists every command)
 *
 * Options: --data-dir <dossier> (default: see storage/data-dir.ts).
 * Language: TEXTE_DISTANT_LANG=fr|en, else the system language (see language.ts).
 * A cookie pasted by hand is read from the GETPAIRD_COOKIE environment variable.
 */
import { resolve } from 'node:path';
import { getLanguage, LOCALE_TAGS, msg, type Source } from '@texte-distant/shared';
import { BrowserLoginService } from '../browser/login.js';
import { createDefaultRegistry } from '../providers/registry.js';
import { ProviderError } from '../providers/types.js';
import { SourceError, SourceManager } from '../sources/source-manager.js';
import { ConfigStore } from '../storage/config-store.js';
import { resolveDataDir } from '../storage/data-dir.js';
import { StorageError } from '../storage/files.js';
import { SecretStore } from '../storage/secret-store.js';
import { StateStore } from '../storage/state-store.js';
import { ProfileError, loadProfiles } from '../profiles/loader.js';
import { StationError, StationManager } from '../stations/station-manager.js';
import { featuredPairings, getpairdConfigFromTarget } from './common.js';
import { runStationCommand, STATION_COMMANDS } from './stations.js';
import { initLanguage } from '../language.js';

const t = msg.cli;

async function main(argv: string[]): Promise<number> {
  initLanguage();
  const dataDirIndex = argv.indexOf('--data-dir');
  const dataDir =
    dataDirIndex >= 0 && argv[dataDirIndex + 1] !== undefined
      ? resolve(argv[dataDirIndex + 1] ?? '')
      : resolveDataDir();
  const args = dataDirIndex >= 0 ? argv.toSpliced(dataDirIndex, 2) : argv;
  const [command, key, target] = args;

  const registry = createDefaultRegistry();
  const config = await ConfigStore.open(dataDir);
  const secrets = await SecretStore.open(dataDir);
  const manager = new SourceManager({
    registry,
    config,
    secrets,
    browser: new BrowserLoginService(dataDir),
  });
  // Profiles and last values only matter to the station commands: a problem there never
  // blocks the Source commands (`sources`, `login`…).
  if (command !== undefined && STATION_COMMANDS.has(command)) {
    const state = await StateStore.open(dataDir);
    if (state.warning !== null) console.warn(state.warning);
    const profiles = await loadProfiles();
    const stations = new StationManager({ config, secrets, state, sources: manager, profiles });
    const handled = await runStationCommand(args, { sources: manager, stations, profiles });
    await stations.stop(); // writes the pending last values
    if (handled !== null) return handled;
  }

  switch (command) {
    case 'sources':
      console.log(t.dataDir(dataDir));
      for (const s of manager.sources) {
        const shown = s.config['mode'] === 'replay' ? s.config['replayFile'] : s.config['url'];
        console.log(`- ${s.name} (${s.id}) ${s.enabled ? '' : t.disabledTag}→ ${String(shown)}`);
      }
      if (manager.sources.length === 0) console.log(t.noSources);
      return 0;

    case 'add': {
      if (key === undefined || target === undefined) break;
      const source = await manager.create({
        name: key,
        providerId: 'getpaird',
        config: getpairdConfigFromTarget(target),
      });
      console.log(t.created(source.name, source.id));
      return 0;
    }

    case 'remove':
      if (key === undefined) break;
      await manager.remove(manager.find(key).id);
      console.log(t.removed);
      return 0;

    case 'login': {
      if (key === undefined) break;
      const source = manager.find(key);
      console.log(t.loginPrompt(registry.get(source.providerId)?.displayName ?? source.name));
      const result = await manager.login(source.id);
      console.log(result.message);
      return result.ok ? 0 : 1;
    }

    case 'logout':
      if (key === undefined) break;
      await manager.logout(manager.find(key).id);
      console.log(t.loggedOut);
      return 0;

    case 'poll':
      await poll(manager, key === undefined ? null : manager.find(key));
      return 0;
  }
  console.error(t.usage);
  return 2;
}

async function poll(manager: SourceManager, only: Source | null): Promise<void> {
  const shown = (id: string) => only === null || only.id === id;
  const name = (id: string) => manager.sources.find((s) => s.id === id)?.name ?? id;
  const time = () => new Date().toLocaleTimeString(LOCALE_TAGS[getLanguage()]);

  manager.on('state', (id, state) => {
    if (!shown(id)) return;
    const error = state.lastError && state.status !== 'OK' ? ` — ${state.lastError.message}` : '';
    const login = state.needsLogin ? t.needsLogin : '';
    console.log(`${time()} [${name(id)}] ${t.state(state.status)}${login}${error}`);
  });
  manager.on('login', (id, result) => {
    if (shown(id)) console.log(`${time()} [${name(id)}] ${result.message}`);
  });
  manager.on('timer', (id, timer) => {
    if (!shown(id)) return;
    const snapshot = manager.getSnapshot(id);
    const slots = (snapshot === null ? [] : featuredPairings(snapshot)).map(({ slot, pairing }) => {
      const life = (p: typeof pairing.p1 | null) => p?.counters['life'] ?? '-';
      return `S${slot} ${pairing.p1.name} ${life(pairing.p1)}–${life(pairing.p2)} ${pairing.p2?.name ?? t.bye}`;
    });
    const latency = manager.getState(id)?.latencyMs;
    console.log(
      `${time()} [${name(id)}] ${snapshot?.round.label ?? ''} ${timer.text || '--:--'}${timer.paused ? t.paused : ''}  ${slots.join(' | ')}${latency == null ? '' : `  (${latency} ms)`}`,
    );
  });

  if (only !== null && !only.enabled) throw new SourceError(msg.sources.disabled(only.name));
  manager.start();
  console.log(t.polling);
  await new Promise<void>((done) => process.once('SIGINT', done));
  await manager.stop();
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  if (
    error instanceof ProviderError ||
    error instanceof SourceError ||
    error instanceof StorageError ||
    error instanceof StationError ||
    error instanceof ProfileError
  ) {
    console.error(error.message);
    process.exitCode = 1;
  } else {
    throw error;
  }
}
