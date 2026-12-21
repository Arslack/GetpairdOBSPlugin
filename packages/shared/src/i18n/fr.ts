/**
 * French user-facing texts (reference language). Every string shown to users is gathered here;
 * `en.ts` must provide the same keys, which the `Messages` type enforces.
 * `site` is the provider's display name (e.g. "getpaird").
 */
export const fr = {
  provider: {
    authRejected: (site: string, status: number, hasCookie: boolean): string =>
      hasCookie
        ? `${site} a refusé l'accès (${status}) : le cookie a expiré ou n'est pas valide. Copiez un cookie récent depuis votre navigateur.`
        : `${site} a refusé l'accès (${status}) : cette page demande une connexion. Renseignez le cookie de session ou vérifiez l'URL.`,
    loginRedirect: (site: string, hasCookie: boolean): string =>
      hasCookie
        ? `${site} redirige vers sa page de connexion : le cookie a expiré ou n'est pas valide. Copiez un cookie récent depuis votre navigateur.`
        : `Accès impossible : ${site} redirige vers sa page de connexion. Vérifiez l'URL ou renseignez le cookie de session.`,
    notJson: (site: string, contentType: string): string =>
      `${site} n'a pas renvoyé de JSON (type reçu : ${contentType || 'inconnu'}). Vérifiez l'URL.`,
    timeout: (site: string, seconds: number): string =>
      `${site} ne répond pas : délai de ${seconds} s dépassé.`,
    network: (site: string): string =>
      `Impossible de joindre ${site} : vérifiez la connexion Internet.`,
    tooManyRedirects: (site: string): string =>
      `${site} renvoie trop de redirections : vérifiez l'URL.`,
    parse: (site: string): string =>
      `Réponse de ${site} illisible : JSON invalide ou format inattendu.`,
    rateLimited: (site: string, retryAfterSec: number): string =>
      `${site} signale trop de requêtes (429) : pause de ${retryAfterSec} s. Augmentez l'intervalle si cela se répète.`,
    httpError: (site: string, status: number): string =>
      `${site} a répondu avec une erreur HTTP ${status}.`,
    replayFile: (path: string): string => `Fichier de rejeu introuvable ou illisible : ${path}`,
    internal: (detail: string): string => `Erreur interne : ${detail}`,
    connectionOk: (tournament: string, round: string): string =>
      `Connexion réussie : « ${tournament || 'tournoi sans nom'} »${round ? `, ${round}` : ''}.`,
  },
  config: {
    invalidUrl: 'URL invalide : elle doit commencer par http:// ou https://.',
    missingReplayFile: 'Renseignez le fichier JSON à rejouer.',
    cookieLooksLikeSetCookie:
      "Le cookie ressemble à un en-tête « Set-Cookie » (expires, path, domain…). Copiez plutôt l'en-tête « Cookie » de la requête (onglet Réseau du navigateur).",
    cookieWithoutPair:
      "Le cookie ne contient aucune paire « nom=valeur ». Recopiez toute la valeur de l'en-tête « Cookie ».",
  },
  storage: {
    unreadable: (file: string, detail: string): string =>
      `Fichier de données illisible (${file}) : ${detail}`,
    undecipherable: (file: string): string =>
      `Impossible de déchiffrer ${file} : la clé « secret.key » ne correspond pas ou le fichier est abîmé.`,
    missingKey: (keyFile: string, file: string): string =>
      `Clé de chiffrement absente (${keyFile}) alors que ${file} existe : remettez le fichier « secret.key » d’origine, ou supprimez ${file} pour repartir sans secrets (cookies et jetons à ressaisir).`,
    invalidKey: (file: string): string =>
      `Clé de chiffrement invalide (${file}) : elle doit faire 32 octets.`,
    stateIgnored: (file: string, detail: string): string =>
      `Dernières valeurs ignorées : ${file} est illisible (${detail}).`,
    newerConfig: (file: string, copy: string): string =>
      `${file} vient d’une version plus récente de Texte distant : réinstallez-la, ou remplacez ce fichier par ${copy} (copie gardée avant la mise à jour).`,
  },
  profiles: {
    invalidId: 'Identifiant de profil invalide : minuscules, chiffres et tirets uniquement.',
    invalidCounterKey:
      'Nom de compteur invalide : minuscules, chiffres et « _ », en commençant par une lettre.',
    reservedCounterKey: 'Ce nom de compteur est déjà un champ joueur (name, score…).',
    invalidFile: (file: string, detail: string): string =>
      `Profil de jeu invalide (${file}) : ${detail}`,
    duplicate: (id: string): string => `Deux profils de jeu ont le même identifiant : ${id}`,
    unknown: (id: string): string => `Profil de jeu inconnu : ${id}`,
    genericName: 'Générique',
    folderUnreadable: (dir: string, detail: string): string =>
      `Dossier des profils de jeu illisible (${dir}) : ${detail}`,
  },
  stations: {
    notFound: (id: string): string => `Poste introuvable : ${id}`,
    slotNotFound: (id: string): string => `Slot introuvable : ${id}`,
    unknownField: (id: string): string => `Champ inconnu pour ce poste : ${id}`,
    overrideNeedsField: (key: string): string =>
      `Une valeur saisie s’applique à un champ précis (ex. slot.A.${key}), pas à « ${key} ».`,
    invalidFeatured: 'Le featured slot doit être 1, 2 ou 3.',
    missingTable: 'Indiquez le numéro de table.',
    invalidSlotId: 'Identifiant de slot invalide : lettres et chiffres, 8 au maximum (ex. « A »).',
    duplicateSlot: 'Deux slots du poste ont le même identifiant.',
    noToken: 'Ce poste n’a pas de jeton : créez-en un (commande « station token <poste> --new »).',
    sourceInUse: (stations: string): string =>
      `Cette Source est utilisée par le(s) poste(s) : ${stations}. Supprimez-les ou changez leur Source d'abord.`,
  },
  fields: {
    global: {
      'tournament.name': 'Tournoi · nom',
      'tournament.game': 'Tournoi · jeu',
      'tournament.format': 'Tournoi · format',
      'tournament.status': 'Tournoi · état',
      'tournament.twitch_channel': 'Tournoi · chaîne Twitch',
      'round.number': 'Ronde · numéro',
      'round.label': 'Ronde · libellé',
      'round.status': 'Ronde · état',
      'round.timer': 'Ronde · timer',
      'list.pairings': 'Liste des appariements',
      'list.standings': 'Classement',
    } as Record<string, string>,
    slot: (id: string, label: string): string => `Slot ${id}${label ? ` (${label})` : ''}`,
    match: {
      table: 'table',
      score: 'score',
      draws: 'nuls',
      status: 'état du match',
      bye: 'bye',
    } as Record<string, string>,
    player: (side: string): string => (side === 'p1' ? 'joueur 1' : 'joueur 2'),
    playerField: {
      name: 'nom',
      username: "nom d'utilisateur",
      score: 'score',
      record: 'bilan',
      archetype: 'archétype',
    } as Record<string, string>,
    raw: (path: string): string => `JSON · ${path}`,
    bye: 'BYE',
  },
  sources: {
    notFound: (id: string): string => `Source introuvable : ${id}`,
    unknownProvider: (id: string): string => `Type de source inconnu : ${id}`,
    disabled: (name: string): string => `La Source « ${name} » est désactivée.`,
    loginUnsupported:
      'Cette source ne permet pas la connexion par navigateur (source en mode rejeu ?).',
  },
  browser: {
    notFound:
      'Aucun navigateur compatible trouvé (Chrome, Chromium ou Edge). Indiquez son chemin dans la variable TEXTE_DISTANT_BROWSER.',
    launchFailed: (detail: string): string => `Impossible d'ouvrir le navigateur : ${detail}`,
    closed: 'La fenêtre a été fermée avant la fin de la connexion.',
    timeout: "La connexion n'a pas été terminée dans le temps imparti.",
    notLoggedIn: 'La session enregistrée a expiré : reconnectez-vous.',
    busy: 'Une connexion est déjà en cours pour cette source.',
    cancelled: 'La connexion a été annulée.',
    success: 'Connexion réussie : cookie enregistré.',
  },
  cli: {
    usage: `Commandes :
  sources                          liste des Sources
  add <nom> <URL « data » | fichier.json>
  remove <source>
  login <source>                   ouvre la fenêtre de connexion
  logout <source>                  oublie la connexion et le cookie
  poll [source]                    interroge en continu et affiche l'état (Ctrl+C pour arrêter)
  profiles                         profils de jeu disponibles
  profile <source> <auto|profil>   force le profil de jeu d'une Source
  stations                         liste des postes
  station add <nom> <source>       crée un poste (slot A sur le featured 1)
  station remove <poste>
  station token <poste> [--new]    affiche (ou renouvelle) le jeton du poste
  slot set <poste> <slot> featured <1|2|3> | table <n°> [--prompt|--keep]
  slot remove <poste> <slot>
  slot lock|unlock <poste> <slot>  « à l'antenne » : fige les valeurs du slot
  field set <poste> <champ> <valeur>     valeur manuelle (mode FORCED)
  field reset <poste> <champ>            ↺ annule la valeur manuelle
  field answer <poste> <champ> <valeur>  répond à un champ obligatoire vide
  field add <poste> raw:<chemin.json>    ajoute un champ lu dans le JSON brut
  manual <poste>                   « Tout passer en manuel »
  fields <poste>                   affiche les valeurs en continu (Ctrl+C pour arrêter)
Option : --data-dir <dossier>`,
    dataDir: (dir: string): string => `Dossier de données : ${dir}`,
    noSources: '(aucune Source)',
    disabledTag: '[désactivée] ',
    created: (name: string, id: string): string => `Source créée : ${name} (${id})`,
    removed: 'Source supprimée.',
    loginPrompt: (site: string): string =>
      `Connectez-vous à ${site} dans la fenêtre qui s’ouvre (5 minutes maximum)…`,
    loggedOut: 'Connexion et cookie oubliés.',
    state: (status: string): string => `état ${status}`,
    needsLogin: ' [reconnexion nécessaire]',
    paused: ' (pause)',
    bye: 'bye',
    polling: 'Interrogation en cours, Ctrl+C pour arrêter.',
    profiles: (list: string): string => `Profils de jeu : ${list}`,
    profileSet: (source: string, profile: string): string =>
      `Profil de jeu de « ${source} » : ${profile}`,
    noStations: '(aucun poste)',
    station: (name: string, id: string, source: string): string =>
      `- ${name} (${id}) → Source « ${source} », jeton ••••`,
    slotLine: (id: string, target: string, flags: string): string =>
      `    slot ${id} : ${target}${flags}`,
    featured: (n: number): string => `featured ${n}`,
    table: (table: string): string => `table ${table}`,
    lockedFlag: ' [à l’antenne]',
    promptFlag: ' [choix à chaque ronde]',
    stationCreated: (name: string, id: string): string =>
      `Poste créé : ${name} (${id}). Slot A sur le featured 1.`,
    stationRemoved: 'Poste supprimé.',
    token: (token: string): string => `Jeton du poste : ${token}`,
    done: 'C’est fait.',
    awaiting: (slot: string): string => `Nouvelle ronde : choisissez la table du slot ${slot}.`,
    required: (field: string): string => `Champ obligatoire vide : ${field}`,
    notFound: ' [cible absente de la ronde]',
    lines: (count: number): string => `(${count} lignes)`,
    header: (station: string, source: string, status: string): string =>
      `${station} — Source « ${source} » : ${status}`,
  },
  getpaird: {
    missingUrl: "Renseignez l'URL de l'overlay getpaird.",
    dataUrlHint: " L'URL de l'overlay doit se terminer par « /data ».",
  },
  inspect: {
    usage: "Usage : inspect <URL « data » de l'overlay | fichier.json>",
    tournament: (name: string, game: string, format: string, status: string): string =>
      `Tournoi   : ${name} — ${game} / ${format} (${status})`,
    round: (label: string, status: string, endsAt: string): string =>
      `Ronde     : ${label} (${status}) fin ${endsAt}`,
    paused: (seconds: number): string => `, en pause : ${seconds} s`,
    slot: (slot: number, text: string): string => `Slot ${slot}    : ${text}`,
    tables: (count: number): string => `Tables    : ${count}`,
    standings: (count: number): string => `Classement: ${count} joueurs`,
    elapsed: (ms: number): string => `(lu en ${ms} ms)`,
    error: (code: string, message: string): string => `Erreur ${code} : ${message}`,
  },
  language: {
    invalid: (value: string): string =>
      `Langue inconnue dans TEXTE_DISTANT_LANG : « ${value} » (valeurs possibles : fr, en). Langue du système utilisée.`,
    invalidText: 'Texte traduit vide : indiquez au moins une langue (fr ou en).',
  },
  server: {
    listening: (url: string): string => `Serveur Texte distant en écoute : ${url}`,
    lanOpen: (host: string): string =>
      `Écoute sur ${host} : le serveur est joignable depuis le réseau local (postes OBS sur d'autres PC).`,
    accountsOn: (count: number): string =>
      `Dock protégé par des comptes (${count} compte${count > 1 ? 's' : ''}).`,
    accountsOffLan:
      'Attention : aucun compte pour le dock alors que le serveur est ouvert au réseau local. Créez le premier administrateur dans le dock (page Utilisateurs).',
    envAdminCreated:
      'Compte administrateur « admin » créé avec le mot de passe de TEXTE_DISTANT_DOCK_PASSWORD.',
    envAdminIgnored:
      'TEXTE_DISTANT_DOCK_PASSWORD ignoré : des comptes existent déjà (page Utilisateurs du dock).',
    invalidPort: (value: string): string =>
      `Port invalide dans TEXTE_DISTANT_PORT : « ${value} » (nombre entre 1 et 65535).`,
    portInUse: (port: number): string =>
      `Le port ${port} est déjà utilisé : un autre serveur Texte distant tourne peut-être déjà. Choisissez-en un autre avec TEXTE_DISTANT_PORT.`,
    stopping: 'Arrêt du serveur…',
    dockAt: (url: string): string => `Dock : ${url}`,
    dockMissing: (dir: string): string =>
      `Dock introuvable (${dir}) : lancez « pnpm build », ou indiquez son dossier avec TEXTE_DISTANT_DOCK_DIR.`,
    dataDir: (dir: string): string => `Données : ${dir}`,
    notAnswering: (url: string): string =>
      `Le serveur ne répond pas sur ${url} : lancez « Texte distant (serveur) », puis rechargez la page.`,
    settingsFile: (file: string): string => `Réglages lus dans ${file}`,
    invalidUpdateCheck: (value: string): string =>
      `Valeur inconnue dans TEXTE_DISTANT_UPDATE_CHECK : « ${value} » (valeurs possibles : on, off).`,
    updateAvailable: (version: string, url: string): string =>
      `Nouvelle version ${version} disponible : ${url}`,
  },
  api: {
    notFound: 'Adresse inconnue.',
    profileNotFound: (id: string): string => `Profil de jeu introuvable : ${id}`,
    fieldNotFound: (id: string): string => `Champ introuvable : ${id}`,
    forbiddenHost: (host: string): string =>
      `Nom de serveur refusé : ${host}. Utilisez l'adresse IP du serveur, ou ajoutez ce nom à TEXTE_DISTANT_ALLOWED_HOSTS.`,
    forbiddenOrigin: 'Requête refusée : elle vient d’une page d’un autre site.',
    unauthorized: 'Connexion au dock requise : ouvrez une session.',
    forbidden: 'Action réservée aux administrateurs.',
    invalidBody: (detail: string): string => `Requête invalide : ${detail}`,
    internal: 'Erreur interne du serveur (détails dans la console du serveur).',
  },
  ws: {
    badMessage: (detail: string): string => `Message invalide : ${detail}`,
    helloRequired: 'Le premier message doit être « hello ».',
    protocolVersion: (client: number, server: number): string =>
      `Version de protocole différente (client ${client}, serveur ${server}) : mettez à jour le plugin ou le serveur.`,
    authFailed: 'Jeton du poste ou session du dock refusé.',
    tokenChanged:
      'Le jeton de ce poste a été régénéré : saisissez le nouveau jeton dans le plugin.',
  },
  users: {
    nameRequired: 'Le nom est obligatoire.',
    nameTooLong: (max: number): string => `Nom trop long (${max} caractères au plus).`,
    passwordTooShort: (min: number): string =>
      `Mot de passe trop court (${min} caractères au moins).`,
    nameTaken: (name: string): string => `Le nom « ${name} » est déjà pris.`,
    notFound: (id: string): string => `Compte introuvable : ${id}`,
    lastAdmin: 'Il faut garder au moins un administrateur.',
    alreadySetUp: 'Un compte existe déjà : connectez-vous.',
    badLogin: 'Nom ou mot de passe incorrect.',
    badCurrentPassword: 'Mot de passe actuel incorrect.',
    noAccounts: "Aucun compte n'existe : le dock est ouvert, la connexion n'est pas nécessaire.",
    roles: { admin: 'administrateur', operator: 'opérateur' },
    unreadable: (file: string, detail: string): string =>
      `Comptes du dock illisibles (${file}) : ${detail}. Le serveur ne démarre pas pour ne pas ouvrir le dock à tous : réparez ou supprimez ce fichier (les comptes seront à recréer).`,
  },
  setPassword: {
    usage: 'Usage : texte-distant --set-password <nom> [--role admin|operator]',
    invalidRole: (value: string): string =>
      `Rôle inconnu : « ${value} » (valeurs possibles : admin, operator).`,
    serverRunning: (url: string): string =>
      `Le serveur tourne (${url}) : arrêtez-le d'abord, sinon il écraserait le changement.`,
    prompt: (name: string): string => `Nouveau mot de passe pour « ${name} » : `,
    confirm: 'Confirmez le mot de passe : ',
    mismatch: 'Les deux mots de passe diffèrent.',
    cancelled: 'Annulé.',
    created: (name: string, role: string): string => `Compte « ${name} » créé (${role}).`,
    changed: (name: string): string =>
      `Mot de passe de « ${name} » changé ; ses sessions ouvertes sont fermées.`,
  },
  dock: {
    title: 'Texte distant',
    subtitle: (protocolVersion: number): string =>
      `Dock de pilotage — protocole v${protocolVersion}`,
    languages: { fr: 'Français', en: 'English' },
    nav: {
      direct: 'Direct',
      sources: 'Sources',
      stations: 'Postes',
      profiles: 'Profils',
      users: 'Utilisateurs',
      settings: 'Paramètres',
    },
    connection: {
      online: 'Connecté au serveur',
      offline: 'Serveur injoignable : nouvelle tentative…',
    },
    update: {
      available: (version: string): string => `Nouvelle version ${version} du serveur disponible.`,
      download: 'Télécharger',
      ignore: 'Ignorer cette version',
    },
    common: {
      save: 'Enregistrer',
      cancel: 'Annuler',
      delete: 'Supprimer',
      edit: 'Modifier',
      close: 'Fermer',
      copy: 'Copier',
      copied: 'Copié.',
      saved: 'Enregistré.',
      none: '—',
      networkError: 'Serveur injoignable : vérifiez qu’il est lancé.',
    },
    login: {
      title: 'Connexion au dock',
      help: 'Connectez-vous avec votre compte du dock (créé par un administrateur).',
      name: 'Nom',
      password: 'Mot de passe',
      submit: 'Ouvrir le dock',
    },
    age: {
      now: 'à l’instant',
      seconds: (n: number): string => `il y a ${n} s`,
      minutes: (n: number): string => `il y a ${n} min`,
      hours: (n: number): string => `il y a ${n} h`,
    },
    status: {
      STARTING: 'Démarrage',
      OK: 'En ligne',
      DEGRADED: 'Instable',
      DOWN: 'En panne',
      STOPPED: 'Arrêtée',
      unknown: 'État inconnu',
      lastAnswer: (age: string): string => `dernière réponse ${age}`,
      noAnswer: 'aucune réponse du site pour l’instant',
      needsLogin: 'Reconnexion nécessaire : le site demande de se reconnecter.',
      login: 'Se connecter',
      loginStarted:
        'Fenêtre de connexion ouverte sur le PC du serveur : connectez-vous au site dans cette fenêtre.',
      loginOk: (source: string): string => `${source} : connexion réussie.`,
      loginFailed: (source: string, detail: string): string => `${source} : ${detail}`,
    },
    direct: {
      station: 'Poste',
      noStation: 'Aucun poste : créez-en un dans la page Postes.',
      noSource: 'Source introuvable',
      allManual: 'Tout passer en manuel',
      allManualConfirm:
        'Passer toutes les valeurs affichées en manuel ? Elles ne suivront plus le site jusqu’à ↺.',
      global: 'Tournoi et ronde',
      slot: (id: string, label: string): string => (label ? `Slot ${id} — ${label}` : `Slot ${id}`),
      target: 'Cible',
      featured: (n: number): string => `Match mis en avant ${n}`,
      table: (table: string, p1: string, p2: string): string => `Table ${table} : ${p1} vs ${p2}`,
      tableBye: (table: string, p1: string): string => `Table ${table} : ${p1} (bye)`,
      tableTarget: (table: string): string => `Table ${table}`,
      noTable: '?',
      following: (match: string): string => `Actuellement suivi : ${match}`,
      notFound: 'Cible absente de la ronde : les champs suivent leur règle de secours.',
      awaitingChoice: 'Nouvelle ronde : choisissez la table à suivre (valeurs figées).',
      onAir: 'À l’antenne',
      onAirHint: 'Valeurs figées tant que le slot est à l’antenne',
      settings: 'Réglages des champs',
      columns: {
        field: 'Champ',
        api: 'Valeur API',
        mode: 'Mode',
        manual: 'Valeur manuelle',
        default: 'Défaut',
        fallback: 'Si absente',
        shown: 'Affiché',
      },
      reset: 'Revenir au réglage précédent',
      shownHint: 'Modifier : la valeur passe en manuel (↺ pour revenir)',
      modes: { API: 'API', FORCED: 'Forcé', REQUIRED: 'Obligatoire', DEFAULT: 'Défaut' },
      fallbacks: { KEEP_LAST: 'Garder la dernière', DEFAULT: 'Défaut', EMPTY: 'Vide' },
      origins: {
        api: 'site',
        manual: 'manuel',
        default: 'défaut',
        last_known: 'dernière connue',
        locked: 'figée',
        empty: 'vide',
      },
    },
    prompts: {
      requiredTitle: 'Valeur obligatoire',
      requiredText: (field: string): string =>
        `« ${field} » est vide sur le site : saisissez la valeur à afficher.`,
      newRoundTitle: 'Nouvelle ronde',
      newRoundText: (slot: string): string => `Choisissez la table à suivre pour ${slot}.`,
      answer: 'Valider',
      later: 'Plus tard',
      pending: (n: number): string =>
        n === 1 ? '1 demande en attente.' : `${n} demandes en attente.`,
    },
    sources: {
      title: 'Sources',
      add: 'Nouvelle Source',
      empty: 'Aucune Source : ajoutez l’URL de l’overlay getpaird de votre tournoi.',
      name: 'Nom',
      enabled: 'Active (interrogée)',
      mode: 'Mode',
      modeLive: 'En direct (URL de l’overlay)',
      modeReplay: 'Rejeu d’un fichier JSON enregistré',
      url: 'URL de l’overlay',
      urlHint: 'Adresse de la forme https://getpaird.io/overlay/<jeton>/data.',
      cookie: 'Cookie de session',
      cookieStored: 'Un cookie est enregistré : laissez •••• pour le garder.',
      cookieHelp:
        'Le plus simple : enregistrez la Source puis « Se connecter ». Sinon, copiez l’en-tête Cookie d’une requête vers getpaird (outils de développement du navigateur, onglet Réseau). Ce cookie permet d’agir en votre nom : ne le partagez pas.',
      replayFile: 'Fichier JSON (chemin sur le PC du serveur)',
      activeInterval: 'Intervalle pendant une ronde (ms)',
      idleInterval: 'Intervalle hors ronde (ms)',
      profile: 'Profil de jeu',
      profileAuto: 'Automatique (d’après le jeu du tournoi)',
      test: 'Tester la connexion',
      testOk: (detail: string): string => `Connexion réussie : ${detail}`,
      testFailed: (detail: string): string => `Échec : ${detail}`,
      logout: 'Oublier la connexion',
      logoutDone: 'Cookie et profil du navigateur oubliés.',
      deleteConfirm: (name: string): string => `Supprimer la Source « ${name} » ?`,
    },
    stations: {
      title: 'Postes',
      add: 'Nouveau poste',
      empty: 'Aucun poste : un poste correspond à un OBS (ou une scène) qui affiche des textes.',
      needSource: 'Créez d’abord une Source.',
      name: 'Nom',
      source: 'Source',
      templates: 'Modèles de ligne des listes',
      templatesHint: 'Vide : modèle par défaut de la langue du serveur.',
      templateLabels: {
        pairing: 'Appariement',
        pairingBye: 'Appariement avec bye',
        standing: 'Classement',
      },
      slots: 'Slots (matchs suivis)',
      addSlot: 'Ajouter un slot',
      slotId: 'Identifiant (A, B…)',
      slotLabel: 'Nom affiché',
      targetKind: 'Suivre',
      targetFeatured: 'Match mis en avant',
      targetTable: 'Numéro de table',
      onNewRound: 'À chaque nouvelle ronde',
      keep: 'Garder le même numéro de table',
      prompt: 'Demander la table à suivre',
      token: 'Jeton du poste',
      tokenOnce:
        'Dans OBS, menu Outils → Texte distant… : saisissez ces trois valeurs. Le jeton ne sera plus affiché.',
      serverUrl: 'Adresse du serveur',
      stationId: 'Identifiant du poste',
      tokenLabel: 'Jeton',
      regenerate: 'Nouveau jeton',
      regenerateConfirm:
        'Les plugins connectés avec l’ancien jeton seront déconnectés. Générer un nouveau jeton ?',
      deleteConfirm: (name: string): string => `Supprimer le poste « ${name} » ?`,
      deleteSlotConfirm: (id: string): string => `Supprimer le slot ${id} ?`,
    },
    profiles: {
      title: 'Profils de jeu',
      readOnly: 'Lecture seule : l’édition des profils est prévue pour la V2.',
      games: 'Jeux reconnus',
      anyGame: 'aucun (profil de secours)',
      counters: 'Compteurs par joueur',
      presets: 'Réglages des champs',
      none: 'aucun',
    },
    settings: {
      title: 'Paramètres',
      language: 'Langue du dock',
      languageAuto: 'Langue du navigateur',
      about: 'À propos',
      version: (server: string, protocol: number): string =>
        `Serveur ${server} — protocole v${protocol}`,
      session: 'Accès',
      signedIn: (name: string, role: string): string => `Connecté : ${name} (${role}).`,
      open: 'Aucun compte : le dock est ouvert à qui peut joindre le serveur. Créez le premier administrateur dans la page Utilisateurs.',
      logout: 'Fermer la session',
      changePassword: 'Changer mon mot de passe',
      currentPassword: 'Mot de passe actuel',
      newPassword: 'Nouveau mot de passe',
      confirmPassword: 'Confirmez le nouveau mot de passe',
      passwordMismatch: 'Les deux mots de passe diffèrent.',
      passwordChanged: 'Mot de passe changé ; vos autres sessions sont fermées.',
      server: 'Serveur',
      port: 'Port',
      portRunning: (port: number): string => `Le serveur écoute sur le port ${port}.`,
      portSaved: (port: number): string =>
        `Port ${port} enregistré : redémarrez le serveur pour l’appliquer, puis ouvrez le dock à la nouvelle adresse et changez l’adresse du serveur dans le plugin OBS de chaque PC.`,
      portFromEnvironment:
        'La variable d’environnement TEXTE_DISTANT_PORT impose le port : ce réglage ne s’appliquera qu’une fois retirée.',
      settingsFile: (file: string): string => `Fichier de réglages : ${file}`,
    },
    users: {
      title: 'Utilisateurs',
      help: 'Administrateur : tous les réglages. Opérateur : page Direct, connexion et test des Sources, sans changer les réglages.',
      setupTitle: 'Créer le premier administrateur',
      setupHelp:
        'Le dock est ouvert à tous tant qu’aucun compte n’existe. Une fois l’administrateur créé, chaque dock devra se connecter.',
      setupSubmit: 'Créer et me connecter',
      add: 'Ajouter un compte',
      name: 'Nom',
      password: 'Mot de passe',
      passwordHint: (min: number): string => `${min} caractères au moins.`,
      role: 'Rôle',
      roles: { admin: 'Administrateur', operator: 'Opérateur' },
      you: '(vous)',
      resetPassword: 'Nouveau mot de passe',
      resetPrompt: (name: string, min: number): string =>
        `Nouveau mot de passe pour « ${name} » (${min} caractères au moins) :`,
      deleteConfirm: (name: string): string => `Supprimer le compte « ${name} » ?`,
      created: (name: string): string => `Compte « ${name} » créé.`,
      passwordReset: (name: string): string =>
        `Mot de passe de « ${name} » changé : ses sessions sont fermées.`,
    },
  },
};

/** Shape every language must provide. */
export type Messages = typeof fr;
