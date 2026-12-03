import { msg } from '@texte-distant/shared';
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
import { StateStore } from './storage/state-store.js';
import { UserError } from './util.js';
import { SERVER_VERSION } from './version.js';

async function main(): Promise<number> {
  initLanguage();
  const settings = readServerSettings();
  const dataDir = resolveDataDir();
  const [config, secrets, state, profiles] = await Promise.all([
    ConfigStore.open(dataDir),
    SecretStore.open(dataDir),
    StateStore.open(dataDir),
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
  const auth = new DockAuth(settings.dockPassword);
  const app = await buildApp({
    sources,
    stations,
    profiles,
    auth,
    version: SERVER_VERSION,
    allowedHosts: settings.allowedHosts,
    dockDir: settings.dockDir,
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
  const open = isOpenToNetwork(settings.host);
  if (open) console.log(msg.server.lanOpen(settings.host));
  if (auth.required) console.log(msg.server.passwordOn);
  else if (open) console.log(msg.server.passwordOffLan);

  await new Promise<void>((done) => {
    process.once('SIGINT', done);
    process.once('SIGTERM', done);
  });
  console.log(msg.server.stopping);
  await app.close();
  await stopManagers();
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  if (error instanceof UserError) {
    console.error(error.message);
    process.exitCode = 1;
  } else {
    throw error;
  }
}
