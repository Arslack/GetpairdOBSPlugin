import path from 'node:path';
import { msg } from '@texte-distant/shared';
import { appFiles } from './app-files.js';
import { BrowserLoginService } from './browser/login.js';
import { buildApp } from './http/app.js';
import { isOpenToNetwork, readServerSettings, serverUrls } from './http/settings.js';
import { initLanguage, LANGUAGE_VARIABLE } from './language.js';
import { answers, openDock } from './open-dock.js';
import { loadProfiles } from './profiles/loader.js';
import { createDefaultRegistry } from './providers/registry.js';
import { SourceManager } from './sources/source-manager.js';
import { StationManager } from './stations/station-manager.js';
import { ConfigStore } from './storage/config-store.js';
import { resolveDataDir } from './storage/data-dir.js';
import { SecretStore } from './storage/secret-store.js';
import {
  applySettings,
  readSettingsFile,
  ServerSettingsFile,
  SETTINGS_FILE,
} from './storage/settings-file.js';
import { StateStore } from './storage/state-store.js';
import { UpdateChecker } from './updates.js';
import { Accounts } from './users/accounts.js';
import { parseSetPasswordArgs, setPassword, terminalIo } from './users/set-password.js';
import { UserError } from './util.js';

async function main(): Promise<number> {
  const files = appFiles();
  if (process.argv.includes('--version')) {
    console.log(files.version);
    return 0;
  }
  initLanguage();
  const dataDir = resolveDataDir();
  const fileValues = await readSettingsFile(dataDir);
  const portFromEnvironment = Boolean(process.env['TEXTE_DISTANT_PORT']?.trim());
  // The file may choose the language.
  if (fileValues !== null && applySettings(process.env, fileValues).includes(LANGUAGE_VARIABLE)) {
    initLanguage();
  }
  const settings = readServerSettings();
  const urls = serverUrls(settings);
  if (process.argv.includes('--open-dock')) {
    console.log(msg.server.dockAt(`${urls.local}/dock/`));
    if (!(await openDock(urls.local))) console.warn(msg.server.notAnswering(urls.local));
    return 0;
  }
  const setPasswordArgs = parseSetPasswordArgs(process.argv);
  if (setPasswordArgs !== null) {
    if (await answers(urls.local)) {
      console.error(msg.setPassword.serverRunning(urls.local));
      return 1;
    }
    await setPassword(await Accounts.open(dataDir), setPasswordArgs, terminalIo());
    return 0;
  }
  const [config, secrets, state, accounts, profiles] = await Promise.all([
    ConfigStore.open(dataDir),
    SecretStore.open(dataDir),
    StateStore.open(dataDir),
    Accounts.open(dataDir),
    loadProfiles(),
  ]);
  if (state.warning !== null) console.warn(state.warning);

  const sources = new SourceManager({
    registry: createDefaultRegistry(),
    config,
    secrets,
    browser: new BrowserLoginService(dataDir),
  });
  const stations = new StationManager({ config, secrets, state, sources, profiles });
  if (settings.dockPassword !== null) {
    if (accounts.enabled) {
      console.log(msg.server.envAdminIgnored);
    } else {
      // Kept from 1.0 (single password): it becomes the first administrator.
      await accounts.create({ name: 'admin', role: 'admin', password: settings.dockPassword });
      console.log(msg.server.envAdminCreated);
    }
  }
  const updates = new UpdateChecker({
    current: files.version,
    onFound: (release) => console.log(msg.server.updateAvailable(release.version, release.url)),
  });
  const app = await buildApp({
    sources,
    stations,
    profiles,
    accounts,
    version: files.version,
    updates,
    serverSettings: new ServerSettingsFile(dataDir, settings.port, portFromEnvironment),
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

  console.log(msg.server.listening(urls.listening));
  console.log(msg.server.dockAt(`${urls.local}/dock/`));
  console.log(msg.server.dataDir(dataDir));
  if (fileValues !== null) console.log(msg.server.settingsFile(path.join(dataDir, SETTINGS_FILE)));
  const open = isOpenToNetwork(settings.host);
  if (open) console.log(msg.server.lanOpen(settings.host));
  if (accounts.enabled) console.log(msg.server.accountsOn(accounts.users.length));
  else if (open) console.log(msg.server.accountsOffLan);
  // Run from the repository, the server is not a release: nothing to compare with.
  if (settings.checkUpdates && files.packaged) updates.start();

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
