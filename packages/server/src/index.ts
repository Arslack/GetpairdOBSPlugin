import path from 'node:path';
import { msg } from '@texte-distant/shared';
import { appFiles } from './app-files.js';
import { BrowserLoginService } from './browser/login.js';
import { buildApp } from './http/app.js';
import { DockAuth } from './http/dock-auth.js';
import { DEFAULT_HOST, isOpenToNetwork, readServerSettings } from './http/settings.js';
import { initLanguage } from './language.js';
import { loadProfiles } from './profiles/loader.js';
import { createDefaultRegistry } from './providers/registry.js';
import { SourceManager } from './sources/source-manager.js';
import { StationManager } from './stations/station-manager.js';
import { ConfigStore } from './storage/config-store.js';
import { resolveDataDir } from './storage/data-dir.js';
import { SecretStore } from './storage/secret-store.js';
import { applySettings, readSettingsFile, SETTINGS_FILE } from './storage/settings-file.js';
import { StateStore } from './storage/state-store.js';
import { UpdateChecker } from './updates.js';
import { errorDetail, UserError } from './util.js';

async function main(): Promise<number> {
  const files = appFiles();
  if (process.argv.includes('--version')) {
    console.log(files.version);
    return 0;
  }
  const dataDir = resolveDataDir();
  const settingsFile = path.join(dataDir, SETTINGS_FILE);
  // Read before the language is chosen: the file may set it.
  let fileValues: Record<string, string> | null = null;
  let fileError: unknown = null;
  try {
    fileValues = await readSettingsFile(dataDir);
  } catch (error) {
    fileError = error;
  }
  if (fileValues !== null) applySettings(process.env, fileValues);
  initLanguage();
  if (fileError !== null) {
    const detail = errorDetail(fileError);
    throw new UserError(msg.server.settingsFileUnreadable(settingsFile, detail), {
      cause: fileError,
    });
  }
  const settings = readServerSettings();
  const [config, secrets, state, profiles] = await Promise.all([
    ConfigStore.open(dataDir),
    SecretStore.open(dataDir),
    StateStore.open(dataDir),
    loadProfiles(files.profilesDir),
  ]);
  if (state.warning !== null) console.warn(state.warning);

  const sources = new SourceManager({
    registry: createDefaultRegistry(),
    config,
    secrets,
    browser: new BrowserLoginService(dataDir),
  });
  const stations = new StationManager({ config, secrets, state, sources, profiles });
  const auth = new DockAuth(settings.dockPassword);
  const updates = new UpdateChecker({
    current: files.version,
    onFound: (release) => console.log(msg.server.updateAvailable(release.version, release.url)),
  });
  const app = await buildApp({
    sources,
    stations,
    profiles,
    auth,
    version: files.version,
    updates,
    allowedHosts: settings.allowedHosts,
    dockDir: settings.dockDir ?? files.dockDir,
  });
  const stopManagers = () => Promise.all([stations.stop(), sources.stop()]);

  sources.start();
  stations.start();
  try {
    await app.listen({ host: settings.host, port: settings.port });
  } catch (error) {
    await stopManagers();
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      console.error(msg.server.portInUse(settings.port));
      return 1;
    }
    throw error;
  }

  const shownHost = settings.host.includes(':') ? `[${settings.host}]` : settings.host;
  // Listening on every address: the dock is reached through this PC's own address.
  const everywhere = settings.host === '0.0.0.0' || settings.host === '::';
  const url = `http://${everywhere ? DEFAULT_HOST : shownHost}:${settings.port}`;
  console.log(msg.server.listening(`http://${shownHost}:${settings.port}`));
  console.log(msg.server.dockAt(`${url}/dock/`));
  console.log(msg.server.dataDir(dataDir));
  if (fileValues !== null) console.log(msg.server.settingsFile(settingsFile));
  const open = isOpenToNetwork(settings.host);
  if (open) console.log(msg.server.lanOpen(settings.host));
  if (auth.required) console.log(msg.server.passwordOn);
  else if (open) console.log(msg.server.passwordOffLan);
  // A build from the repository (0.0.0) is not a release: nothing to compare with.
  if (settings.checkUpdates && files.version !== '0.0.0') updates.start();

  await new Promise<void>((done) => {
    process.once('SIGINT', done);
    process.once('SIGTERM', done);
  });
  console.log(msg.server.stopping);
  updates.stop();
  await app.close();
  await stopManagers();
  return 0;
}

// No top-level `await`: the packaged server is bundled as CommonJS (packaging/build-server.js).
main().then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    if (!(error instanceof UserError)) throw error;
    console.error(error.message);
    process.exitCode = 1;
  },
);
