/**
 * French user-facing texts. Every string shown to users is gathered here so that another
 * language can be added later without touching the logic.
 */
export const fr = {
  provider: {
    authRejected: (status: number, hasCookie: boolean): string =>
      hasCookie
        ? `getpaird a refusé l'accès (${status}) : le cookie a expiré ou n'est pas valide. Copiez un cookie récent depuis votre navigateur.`
        : `getpaird a refusé l'accès (${status}) : cet overlay demande une connexion. Renseignez le cookie de session ou vérifiez l'URL.`,
    loginRedirect: (hasCookie: boolean): string =>
      hasCookie
        ? "getpaird redirige vers sa page de connexion : le cookie a expiré ou n'est pas valide. Copiez un cookie récent depuis votre navigateur."
        : "Lien d'overlay inaccessible : getpaird redirige vers sa page de connexion. Vérifiez l'URL ou renseignez le cookie de session.",
    notJson: (contentType: string): string =>
      `L'overlay n'a pas renvoyé de JSON (type reçu : ${contentType || 'inconnu'}). Vérifiez l'URL : elle doit se terminer par « /data ».`,
    timeout: (seconds: number): string => `getpaird ne répond pas : délai de ${seconds} s dépassé.`,
    network: (): string => 'Impossible de joindre getpaird : vérifiez la connexion Internet.',
    tooManyRedirects: (): string => "getpaird renvoie trop de redirections : vérifiez l'URL.",
    parse: (): string => 'Réponse de getpaird illisible : JSON invalide ou format inattendu.',
    rateLimited: (retryAfterSec: number): string =>
      `getpaird signale trop de requêtes (429) : pause de ${retryAfterSec} s. Augmentez l'intervalle si cela se répète.`,
    httpError: (status: number): string => `getpaird a répondu avec une erreur HTTP ${status}.`,
    replayFile: (path: string): string => `Fichier de rejeu introuvable ou illisible : ${path}`,
    connectionOk: (tournament: string, round: string): string =>
      `Connexion réussie : « ${tournament || 'tournoi sans nom'} »${round ? `, ${round}` : ''}.`,
  },
  config: {
    invalidUrl: "URL d'overlay invalide : elle doit commencer par http:// ou https://.",
    missingUrl: "Renseignez l'URL de l'overlay getpaird.",
    missingReplayFile: 'Renseignez le fichier JSON à rejouer.',
    cookieLooksLikeSetCookie:
      "Le cookie ressemble à un en-tête « Set-Cookie » (expires, path, domain…). Copiez plutôt l'en-tête « Cookie » de la requête « data » (onglet Réseau du navigateur).",
    cookieWithoutPair:
      "Le cookie ne contient aucune paire « nom=valeur ». Recopiez toute la valeur de l'en-tête « Cookie ».",
  },
} as const;
