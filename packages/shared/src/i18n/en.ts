import type { Messages } from './fr.js';

/**
 * English user-facing texts: same keys as `fr.ts` (enforced by the `Messages` type).
 * `site` is the provider's display name (e.g. "getpaird").
 */
export const en: Messages = {
  provider: {
    authRejected: (site, status, hasCookie) =>
      hasCookie
        ? `${site} refused access (${status}): the cookie has expired or is invalid. Copy a recent cookie from your browser.`
        : `${site} refused access (${status}): this page requires a login. Enter the session cookie or check the URL.`,
    loginRedirect: (site, hasCookie) =>
      hasCookie
        ? `${site} redirects to its login page: the cookie has expired or is invalid. Copy a recent cookie from your browser.`
        : `Access denied: ${site} redirects to its login page. Check the URL or enter the session cookie.`,
    notJson: (site, contentType) =>
      `${site} did not return JSON (received type: ${contentType || 'unknown'}). Check the URL.`,
    timeout: (site, seconds) => `${site} is not responding: ${seconds} s timeout exceeded.`,
    network: (site) => `Cannot reach ${site}: check the Internet connection.`,
    tooManyRedirects: (site) => `${site} returns too many redirects: check the URL.`,
    parse: (site) => `Unreadable response from ${site}: invalid JSON or unexpected format.`,
    rateLimited: (site, retryAfterSec) =>
      `${site} reports too many requests (429): pausing for ${retryAfterSec} s. Increase the interval if this happens again.`,
    httpError: (site, status) => `${site} answered with HTTP error ${status}.`,
    replayFile: (path) => `Replay file not found or unreadable: ${path}`,
    internal: (detail) => `Internal error: ${detail}`,
    connectionOk: (tournament, round) =>
      `Connection successful: “${tournament || 'unnamed tournament'}”${round ? `, ${round}` : ''}.`,
  },
  config: {
    invalidUrl: 'Invalid URL: it must start with http:// or https://.',
    missingReplayFile: 'Enter the JSON file to replay.',
    cookieLooksLikeSetCookie:
      'The cookie looks like a “Set-Cookie” header (expires, path, domain…). Copy the request’s “Cookie” header instead (browser Network tab).',
    cookieWithoutPair:
      'The cookie contains no “name=value” pair. Copy the whole value of the “Cookie” header.',
  },
  storage: {
    unreadable: (file, detail) => `Unreadable data file (${file}): ${detail}`,
    undecipherable: (file) =>
      `Cannot decrypt ${file}: the “secret.key” key does not match or the file is damaged.`,
    missingKey: (keyFile, file) =>
      `Encryption key missing (${keyFile}) while ${file} exists: put back the original “secret.key” file, or delete ${file} to start again without secrets (cookies and tokens to enter again).`,
    invalidKey: (file) => `Invalid encryption key (${file}): it must be 32 bytes long.`,
    stateIgnored: (file, detail) => `Last values ignored: ${file} is unreadable (${detail}).`,
    newerConfig: (file, copy) =>
      `${file} comes from a newer version of Texte distant: install it again, or replace this file with ${copy} (copy kept before the update).`,
  },
  profiles: {
    invalidId: 'Invalid profile id: lowercase letters, digits and hyphens only.',
    invalidCounterKey:
      'Invalid counter name: lowercase letters, digits and “_”, starting with a letter.',
    reservedCounterKey: 'This counter name is already a player field (name, score…).',
    invalidFile: (file, detail) => `Invalid game profile (${file}): ${detail}`,
    duplicate: (id) => `Two game profiles have the same id: ${id}`,
    unknown: (id) => `Unknown game profile: ${id}`,
    genericName: 'Generic',
    folderUnreadable: (dir, detail) => `Unreadable game profiles folder (${dir}): ${detail}`,
  },
  stations: {
    notFound: (id) => `Station not found: ${id}`,
    slotNotFound: (id) => `Slot not found: ${id}`,
    unknownField: (id) => `Unknown field for this station: ${id}`,
    overrideNeedsField: (key) =>
      `A typed value applies to one field (e.g. slot.A.${key}), not to “${key}”.`,
    invalidFeatured: 'The featured slot must be 1, 2 or 3.',
    missingTable: 'Enter the table number.',
    invalidSlotId: 'Invalid slot id: letters and digits, 8 at most (e.g. “A”).',
    duplicateSlot: 'Two slots of the station have the same id.',
    noToken: 'This station has no token: create one (command “station token <station> --new”).',
    sourceInUse: (stations) =>
      `This Source is used by the station(s): ${stations}. Remove them or change their Source first.`,
  },
  fields: {
    global: {
      'tournament.name': 'Tournament · name',
      'tournament.game': 'Tournament · game',
      'tournament.format': 'Tournament · format',
      'tournament.status': 'Tournament · status',
      'tournament.twitch_channel': 'Tournament · Twitch channel',
      'round.number': 'Round · number',
      'round.label': 'Round · label',
      'round.status': 'Round · status',
      'round.timer': 'Round · timer',
      'list.pairings': 'Pairings list',
      'list.standings': 'Standings',
    },
    slot: (id, label) => `Slot ${id}${label ? ` (${label})` : ''}`,
    match: {
      table: 'table',
      score: 'score',
      draws: 'draws',
      status: 'match status',
      bye: 'bye',
    },
    player: (side) => (side === 'p1' ? 'player 1' : 'player 2'),
    playerField: {
      name: 'name',
      username: 'username',
      score: 'score',
      record: 'record',
      archetype: 'archetype',
    },
    raw: (path) => `JSON · ${path}`,
    bye: 'BYE',
  },
  sources: {
    notFound: (id) => `Source not found: ${id}`,
    unknownProvider: (id) => `Unknown source type: ${id}`,
    disabled: (name) => `The Source “${name}” is disabled.`,
    loginUnsupported: 'This source does not support browser login (replay source?).',
  },
  browser: {
    notFound:
      'No compatible browser found (Chrome, Chromium or Edge). Set its path in the TEXTE_DISTANT_BROWSER variable.',
    launchFailed: (detail) => `Cannot open the browser: ${detail}`,
    closed: 'The window was closed before the login finished.',
    timeout: 'The login was not completed in time.',
    notLoggedIn: 'The saved session has expired: log in again.',
    busy: 'A login is already in progress for this source.',
    cancelled: 'The login was cancelled.',
    success: 'Connection successful: cookie saved.',
  },
  cli: {
    usage: `Commands:
  sources                          list the Sources
  add <name> <“data” URL | file.json>
  remove <source>
  login <source>                   open the login window
  logout <source>                  forget the login and the cookie
  poll [source]                    poll continuously and show the status (Ctrl+C to stop)
  profiles                         available game profiles
  profile <source> <auto|profile>  force the game profile of a Source
  stations                         list the stations
  station add <name> <source>      create a station (slot A on featured 1)
  station remove <station>
  station token <station> [--new]  show (or renew) the station token
  slot set <station> <slot> featured <1|2|3> | table <no.> [--prompt|--keep]
  slot remove <station> <slot>
  slot lock|unlock <station> <slot>  “on air”: freeze the slot values
  field set <station> <field> <value>     manual value (FORCED mode)
  field reset <station> <field>           ↺ cancel the manual value
  field answer <station> <field> <value>  answer an empty required field
  field add <station> raw:<json.path>     add a field read from the raw JSON
  manual <station>                 “Switch everything to manual”
  fields <station>                 show the values continuously (Ctrl+C to stop)
Option: --data-dir <folder>`,
    dataDir: (dir) => `Data folder: ${dir}`,
    noSources: '(no Source)',
    disabledTag: '[disabled] ',
    created: (name, id) => `Source created: ${name} (${id})`,
    removed: 'Source removed.',
    loginPrompt: (site) => `Log in to ${site} in the window that opens (5 minutes maximum)…`,
    loggedOut: 'Login and cookie forgotten.',
    state: (status) => `status ${status}`,
    needsLogin: ' [login required]',
    paused: ' (paused)',
    bye: 'bye',
    polling: 'Polling, Ctrl+C to stop.',
    profiles: (list) => `Game profiles: ${list}`,
    profileSet: (source, profile) => `Game profile of “${source}”: ${profile}`,
    noStations: '(no station)',
    station: (name, id, source) => `- ${name} (${id}) → Source “${source}”, token ••••`,
    slotLine: (id, target, flags) => `    slot ${id}: ${target}${flags}`,
    featured: (n) => `featured ${n}`,
    table: (table) => `table ${table}`,
    lockedFlag: ' [on air]',
    promptFlag: ' [choose every round]',
    stationCreated: (name, id) => `Station created: ${name} (${id}). Slot A on featured 1.`,
    stationRemoved: 'Station removed.',
    token: (token) => `Station token: ${token}`,
    done: 'Done.',
    awaiting: (slot) => `New round: choose the table of slot ${slot}.`,
    required: (field) => `Empty required field: ${field}`,
    notFound: ' [target missing from the round]',
    lines: (count) => `(${count} lines)`,
    header: (station, source, status) => `${station} — Source “${source}”: ${status}`,
  },
  getpaird: {
    missingUrl: 'Enter the URL of the getpaird overlay.',
    dataUrlHint: ' The overlay URL must end with “/data”.',
  },
  inspect: {
    usage: 'Usage: inspect <overlay “data” URL | file.json>',
    tournament: (name, game, format, status) =>
      `Tournament: ${name} — ${game} / ${format} (${status})`,
    round: (label, status, endsAt) => `Round     : ${label} (${status}) ends ${endsAt}`,
    paused: (seconds) => `, paused: ${seconds} s`,
    slot: (slot, text) => `Slot ${slot}    : ${text}`,
    tables: (count) => `Tables    : ${count}`,
    standings: (count) => `Standings : ${count} players`,
    elapsed: (ms) => `(read in ${ms} ms)`,
    error: (code, message) => `Error ${code}: ${message}`,
  },
  language: {
    invalid: (value) =>
      `Unknown language in TEXTE_DISTANT_LANG: “${value}” (possible values: fr, en). Using the system language.`,
    invalidText: 'Empty translated text: give at least one language (fr or en).',
  },
  server: {
    listening: (url) => `Texte distant server listening: ${url}`,
    lanOpen: (host) =>
      `Listening on ${host}: the server can be reached from the local network (OBS stations on other PCs).`,
    accountsOn: (count) => `Dock protected by accounts (${count} account${count > 1 ? 's' : ''}).`,
    accountsOffLan:
      'Warning: no dock account while the server is open to the local network. Create the first administrator in the dock (Users page).',
    envAdminCreated:
      'Administrator account "admin" created with the password of TEXTE_DISTANT_DOCK_PASSWORD.',
    envAdminIgnored:
      'TEXTE_DISTANT_DOCK_PASSWORD ignored: accounts already exist (Users page of the dock).',
    invalidPort: (value) =>
      `Invalid port in TEXTE_DISTANT_PORT: “${value}” (a number between 1 and 65535).`,
    portInUse: (port) =>
      `Port ${port} is already in use: another Texte distant server may already be running. Choose another one with TEXTE_DISTANT_PORT.`,
    stopping: 'Stopping the server…',
    dockAt: (url) => `Dock: ${url}`,
    dockMissing: (dir) =>
      `Dock not found (${dir}): run “pnpm build”, or give its folder with TEXTE_DISTANT_DOCK_DIR.`,
    dataDir: (dir) => `Data: ${dir}`,
    notAnswering: (url) =>
      `The server does not answer on ${url}: start “Texte distant (server)”, then reload the page.`,
    settingsFile: (file) => `Settings read from ${file}`,
    invalidUpdateCheck: (value) =>
      `Unknown value in TEXTE_DISTANT_UPDATE_CHECK: “${value}” (possible values: on, off).`,
    updateAvailable: (version, url) => `New version ${version} available: ${url}`,
  },
  api: {
    notFound: 'Unknown address.',
    profileNotFound: (id) => `Game profile not found: ${id}`,
    fieldNotFound: (id) => `Field not found: ${id}`,
    forbiddenHost: (host) =>
      `Server name refused: ${host}. Use the IP address of the server, or add this name to TEXTE_DISTANT_ALLOWED_HOSTS.`,
    forbiddenOrigin: 'Request refused: it comes from a page of another site.',
    unauthorized: 'Dock login required: open a session.',
    forbidden: 'Only administrators can do this.',
    invalidBody: (detail) => `Invalid request: ${detail}`,
    internal: 'Internal server error (details in the server console).',
  },
  ws: {
    badMessage: (detail) => `Invalid message: ${detail}`,
    helloRequired: 'The first message must be “hello”.',
    protocolVersion: (client, server) =>
      `Different protocol version (client ${client}, server ${server}): update the plugin or the server.`,
    authFailed: 'Station token or dock session refused.',
    tokenChanged: 'The token of this station was regenerated: enter the new token in the plugin.',
  },
  users: {
    nameRequired: 'The name is required.',
    nameTooLong: (max) => `Name too long (${max} characters at most).`,
    passwordTooShort: (min) => `Password too short (${min} characters at least).`,
    nameTaken: (name) => `The name "${name}" is already taken.`,
    notFound: (id) => `Account not found: ${id}`,
    lastAdmin: 'At least one administrator must remain.',
    alreadySetUp: 'An account already exists: log in.',
    badLogin: 'Wrong name or password.',
    badCurrentPassword: 'Wrong current password.',
    noAccounts: 'No account exists: the dock is open, logging in is not needed.',
    roles: { admin: 'administrator', operator: 'operator' },
    unreadable: (file, detail) =>
      `Dock accounts unreadable (${file}): ${detail}. The server does not start, so as not to open the dock to everyone: repair or delete this file (the accounts will have to be created again).`,
  },
  setPassword: {
    usage: 'Usage: texte-distant --set-password <name> [--role admin|operator]',
    invalidRole: (value) => `Unknown role: "${value}" (possible values: admin, operator).`,
    serverRunning: (url) =>
      `The server is running (${url}): stop it first, otherwise it would overwrite the change.`,
    prompt: (name) => `New password for "${name}": `,
    confirm: 'Confirm the password: ',
    mismatch: 'The two passwords differ.',
    cancelled: 'Cancelled.',
    created: (name, role) => `Account "${name}" created (${role}).`,
    changed: (name) => `Password of "${name}" changed; its open sessions are closed.`,
  },
  dock: {
    title: 'Texte distant',
    subtitle: (protocolVersion) => `Control dock — protocol v${protocolVersion}`,
    languages: { fr: 'Français', en: 'English' },
    nav: {
      direct: 'Live',
      sources: 'Sources',
      stations: 'Stations',
      profiles: 'Profiles',
      users: 'Users',
      settings: 'Settings',
    },
    connection: {
      online: 'Connected to the server',
      offline: 'Server unreachable: trying again…',
    },
    update: {
      available: (version) => `New version ${version} of the server available.`,
      download: 'Download',
      ignore: 'Ignore this version',
    },
    common: {
      save: 'Save',
      cancel: 'Cancel',
      delete: 'Delete',
      edit: 'Edit',
      close: 'Close',
      copy: 'Copy',
      copied: 'Copied.',
      saved: 'Saved.',
      none: '—',
      networkError: 'Server unreachable: check that it is running.',
    },
    login: {
      title: 'Dock login',
      help: 'Log in with your dock account (created by an administrator).',
      name: 'Name',
      password: 'Password',
      submit: 'Open the dock',
    },
    age: {
      now: 'just now',
      seconds: (n) => `${n} s ago`,
      minutes: (n) => `${n} min ago`,
      hours: (n) => `${n} h ago`,
    },
    status: {
      STARTING: 'Starting',
      OK: 'Online',
      DEGRADED: 'Unstable',
      DOWN: 'Down',
      STOPPED: 'Stopped',
      unknown: 'Unknown state',
      lastAnswer: (age) => `last answer ${age}`,
      noAnswer: 'no answer from the site yet',
      needsLogin: 'Login needed: the site asks you to log in again.',
      login: 'Log in',
      loginStarted: 'Login window opened on the server PC: log in to the site in that window.',
      loginOk: (source) => `${source}: login succeeded.`,
      loginFailed: (source, detail) => `${source}: ${detail}`,
    },
    direct: {
      station: 'Station',
      noStation: 'No station: create one in the Stations page.',
      noSource: 'Source not found',
      allManual: 'Switch all to manual',
      allManualConfirm:
        'Switch every displayed value to manual? They will no longer follow the site until ↺.',
      global: 'Tournament and round',
      slot: (id, label) => (label ? `Slot ${id} — ${label}` : `Slot ${id}`),
      target: 'Target',
      featured: (n) => `Featured match ${n}`,
      table: (table, p1, p2) => `Table ${table}: ${p1} vs ${p2}`,
      tableBye: (table, p1) => `Table ${table}: ${p1} (bye)`,
      tableTarget: (table) => `Table ${table}`,
      noTable: '?',
      following: (match) => `Now following: ${match}`,
      notFound: 'Target missing from the round: the fields follow their fallback rule.',
      awaitingChoice: 'New round: choose the table to follow (values frozen).',
      onAir: 'On air',
      onAirHint: 'Values frozen while the slot is on air',
      settings: 'Field settings',
      columns: {
        field: 'Field',
        api: 'API value',
        mode: 'Mode',
        manual: 'Manual value',
        default: 'Default',
        fallback: 'When missing',
        shown: 'Displayed',
      },
      reset: 'Back to the previous setting',
      shownHint: 'Edit: the value becomes manual (↺ to go back)',
      modes: { API: 'API', FORCED: 'Forced', REQUIRED: 'Required', DEFAULT: 'Default' },
      fallbacks: { KEEP_LAST: 'Keep the last', DEFAULT: 'Default', EMPTY: 'Empty' },
      origins: {
        api: 'site',
        manual: 'manual',
        default: 'default',
        last_known: 'last known',
        locked: 'frozen',
        empty: 'empty',
      },
    },
    prompts: {
      requiredTitle: 'Required value',
      requiredText: (field) => `“${field}” is empty on the site: type the value to display.`,
      newRoundTitle: 'New round',
      newRoundText: (slot) => `Choose the table to follow for ${slot}.`,
      answer: 'Confirm',
      later: 'Later',
      pending: (n) => (n === 1 ? '1 pending question.' : `${n} pending questions.`),
    },
    sources: {
      title: 'Sources',
      add: 'New Source',
      empty: 'No Source: add the getpaird overlay URL of your tournament.',
      name: 'Name',
      enabled: 'Enabled (polled)',
      mode: 'Mode',
      modeLive: 'Live (overlay URL)',
      modeReplay: 'Replay of a saved JSON file',
      url: 'Overlay URL',
      urlHint: 'Address like https://getpaird.io/overlay/<token>/data.',
      cookie: 'Session cookie',
      cookieStored: 'A cookie is stored: leave •••• to keep it.',
      cookieHelp:
        'Easiest: save the Source, then “Log in”. Otherwise, copy the Cookie header of a request to getpaird (browser developer tools, Network tab). This cookie lets anyone act on your behalf: do not share it.',
      replayFile: 'JSON file (path on the server PC)',
      activeInterval: 'Interval during a round (ms)',
      idleInterval: 'Interval outside rounds (ms)',
      profile: 'Game profile',
      profileAuto: 'Automatic (from the tournament game)',
      test: 'Test the connection',
      testOk: (detail) => `Connection succeeded: ${detail}`,
      testFailed: (detail) => `Failed: ${detail}`,
      logout: 'Forget the login',
      logoutDone: 'Cookie and browser profile forgotten.',
      deleteConfirm: (name) => `Delete the Source “${name}”?`,
    },
    stations: {
      title: 'Stations',
      add: 'New station',
      empty: 'No station: a station is one OBS (or one scene) displaying texts.',
      needSource: 'Create a Source first.',
      name: 'Name',
      source: 'Source',
      templates: 'Line templates of the lists',
      templatesHint: 'Empty: default template in the server language.',
      templateLabels: {
        pairing: 'Pairing',
        pairingBye: 'Pairing with a bye',
        standing: 'Standing',
      },
      slots: 'Slots (followed matches)',
      addSlot: 'Add a slot',
      slotId: 'Id (A, B…)',
      slotLabel: 'Display name',
      targetKind: 'Follow',
      targetFeatured: 'Featured match',
      targetTable: 'Table number',
      onNewRound: 'On each new round',
      keep: 'Keep the same table number',
      prompt: 'Ask which table to follow',
      token: 'Station token',
      tokenOnce:
        'In OBS, menu Tools → Texte distant…: enter these three values. The token will not be shown again.',
      serverUrl: 'Server address',
      stationId: 'Station id',
      tokenLabel: 'Token',
      regenerate: 'New token',
      regenerateConfirm:
        'Plugins connected with the old token will be disconnected. Generate a new token?',
      deleteConfirm: (name) => `Delete the station “${name}”?`,
      deleteSlotConfirm: (id) => `Delete slot ${id}?`,
    },
    profiles: {
      title: 'Game profiles',
      readOnly: 'Read only: editing profiles is planned for V2.',
      games: 'Recognised games',
      anyGame: 'none (fallback profile)',
      counters: 'Counters per player',
      presets: 'Field settings',
      none: 'none',
    },
    settings: {
      title: 'Settings',
      language: 'Dock language',
      languageAuto: 'Browser language',
      about: 'About',
      version: (server, protocol) => `Server ${server} — protocol v${protocol}`,
      session: 'Access',
      signedIn: (name, role) => `Logged in: ${name} (${role}).`,
      open: 'No account: the dock is open to anyone who can reach the server. Create the first administrator on the Users page.',
      logout: 'Close the session',
      changePassword: 'Change my password',
      currentPassword: 'Current password',
      newPassword: 'New password',
      confirmPassword: 'Confirm the new password',
      passwordMismatch: 'The two passwords differ.',
      passwordChanged: 'Password changed; your other sessions are closed.',
      server: 'Server',
      port: 'Port',
      portRunning: (port) => `The server listens on port ${port}.`,
      portSaved: (port) =>
        `Port ${port} saved: restart the server to apply it, then open the dock at the new address and change the server address in the OBS plugin of each PC.`,
      portFromEnvironment:
        'The TEXTE_DISTANT_PORT environment variable sets the port: this setting only applies once it is removed.',
      settingsFile: (file) => `Settings file: ${file}`,
    },
    users: {
      title: 'Users',
      help: 'Administrator: every setting. Operator: Live page, login and test of the Sources, without changing the settings.',
      setupTitle: 'Create the first administrator',
      setupHelp:
        'The dock is open to everyone while no account exists. Once the administrator is created, every dock will have to log in.',
      setupSubmit: 'Create and log me in',
      add: 'Add an account',
      name: 'Name',
      password: 'Password',
      passwordHint: (min) => `${min} characters at least.`,
      role: 'Role',
      roles: { admin: 'Administrator', operator: 'Operator' },
      you: '(you)',
      resetPassword: 'New password',
      resetPrompt: (name, min) => `New password for "${name}" (${min} characters at least):`,
      deleteConfirm: (name) => `Delete the account "${name}"?`,
      created: (name) => `Account "${name}" created.`,
      passwordReset: (name) => `Password of "${name}" changed: its sessions are closed.`,
    },
  },
};
