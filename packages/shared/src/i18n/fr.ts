/**
 * French user-facing texts. Every string shown to users is gathered here so that another
 * language can be added later without touching the logic.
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
    invalidKey: (file: string): string =>
      `Clé de chiffrement invalide (${file}) : elle doit faire 32 octets.`,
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
  },
  getpaird: {
    missingUrl: "Renseignez l'URL de l'overlay getpaird.",
    dataUrlHint: " L'URL de l'overlay doit se terminer par « /data ».",
  },
} as const;
