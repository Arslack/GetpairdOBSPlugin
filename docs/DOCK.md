# Dock web

🇬🇧 [English version](en/DOCK.md)

Le dock est la page web qui pilote les textes pendant le direct (PLAN.md §15) : il montre l'état
du site, les valeurs affichées par chaque poste, et permet de choisir les tables suivies ou de
corriger une valeur à la main. Il est servi par le serveur et s'ouvre dans un navigateur ou dans
un dock d'OBS.

Pour une prise en main pas à pas avec captures, voir le [guide d'utilisation](USAGE.md).

## 1. Ouvrir le dock

1. Serveur installé ([`INSTALL.md`](INSTALL.md)) : raccourci **Texte distant (dock)**. Depuis les
   sources : `pnpm build` une fois (le dock est produit dans `packages/dock/dist/browser`), puis
   lancer le serveur (voir [`PROTOCOL.md`](PROTOCOL.md) §1).
2. Le serveur affiche l'adresse du dock, `http://127.0.0.1:8787/dock/` par défaut.
3. Dans OBS : le plugin ajoute le dock tout seul une fois connecté (voir [`PLUGIN.md`](PLUGIN.md)) ;
   sans plugin, menu **Docks → Docks de navigateur personnalisés**, nom « Texte distant », URL
   ci-dessus.

Si le dock n'a pas été construit, `/dock/` répond une page d'erreur qui l'indique.
`TEXTE_DISTANT_DOCK_DIR` sert un dock construit ailleurs.

Tant qu'aucun compte n'existe, le dock est ouvert à qui peut joindre le serveur. La page
**Utilisateurs** crée le premier administrateur ; ensuite chaque dock demande un nom et un mot de
passe, et garde la session 30 jours dans le navigateur, jusqu'à « Fermer la session » (page
Paramètres), la suppression du compte ou le changement de son mot de passe.

| Rôle               | Peut                                                                                                                         |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| **Administrateur** | Tout : Sources, Postes, Utilisateurs, port du serveur                                                                        |
| **Opérateur**      | Page Direct (valeurs, cibles, verrous, demandes), **Se connecter** et **Tester** une Source, son mot de passe, voir le reste |

## 2. Les pages

| Page             | Contenu                                                                                                                                                                 |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Direct**       | Choix du poste, état de la Source, champs du tournoi puis de chaque slot, cible de chaque slot, « À l'antenne », « Tout passer en manuel », demandes de saisie          |
| **Sources**      | Ajout et réglage des Sources (URL de l'overlay, cookie, rejeu, intervalles, profil de jeu), test de connexion, « Oublier la connexion »                                 |
| **Postes**       | Postes et leur Source, slots (featured 1/2/3 ou numéro de table, comportement à chaque ronde), modèles de ligne des listes, identifiant et jeton pour le plugin OBS     |
| **Profils**      | Profils de jeu chargés (lecture seule en V1)                                                                                                                            |
| **Utilisateurs** | Comptes du dock (administrateurs) : ajout, rôle, nouveau mot de passe, suppression ; dock ouvert : création du premier administrateur                                   |
| **Paramètres**   | Langue du dock (français, anglais ou celle du navigateur), compte connecté, son mot de passe, port du serveur (administrateurs, pris en compte au redémarrage), version |

La pastille en haut à droite est verte quand le dock est connecté au serveur. Sinon, un bandeau
l'indique et le dock se reconnecte tout seul (1 s, 2 s, 5 s puis toutes les 10 s).

Quand le serveur a trouvé une version plus récente sur GitHub, un bandeau propose
**Télécharger** (page de la Release) ou **Ignorer cette version** (retenu par ce navigateur) ;
voir [`INSTALL.md`](INSTALL.md#4-mises-à-jour).

### Page Direct

Chaque ligne d'un champ montre :

- **Valeur API** : ce que le site donne ;
- **Mode**, **Valeur manuelle**, **Défaut**, **Si absente** : les réglages du champ (voir
  [`FIELDS.md`](FIELDS.md)) ; une modification s'applique aussitôt ;
- **Affiché** : le texte envoyé au plugin, avec son origine (`site`, `manuel`, `défaut`,
  `dernière connue`, `figée`, `vide`).

Modifier le texte affiché le fixe à la main ; le bouton **↺** rend la main au réglage du champ.
Sur un dock étroit, seules les valeurs affichées restent visibles : **Réglages des champs** montre
les autres colonnes.

Quand la Source demande une reconnexion, un bandeau « Reconnexion nécessaire » propose
**Se connecter** : une fenêtre de navigateur s'ouvre sur le PC du serveur (voir
[`SOURCES.md`](SOURCES.md)). Le résultat s'affiche en bas du dock.

Les demandes du serveur (valeur obligatoire vide, table à choisir à une nouvelle ronde) s'ouvrent
dans une fenêtre ; **Plus tard** la range dans un bandeau qui permet d'y revenir.

### Jeton de poste

Le jeton d'un poste ne s'affiche qu'à sa création ou avec **Nouveau jeton**, avec l'adresse du
serveur et l'identifiant du poste (ce dernier reste affiché sur la carte du poste). Les trois
valeurs se saisissent dans OBS, menu **Outils → Texte distant…** (voir [`PLUGIN.md`](PLUGIN.md)).
Un nouveau jeton déconnecte les plugins qui utilisaient l'ancien : OBS affiche « Refusé par le
serveur » jusqu'à la saisie du nouveau.

## 3. Développement

```bash
pnpm --filter @texte-distant/server dev    # serveur sur 127.0.0.1:8787
pnpm --filter @texte-distant/dock start    # dock sur http://localhost:4200/dock/
```

`ng serve` transmet `/api` et `/ws` au serveur (`packages/dock/proxy.conf.json`) : le dock se
recharge à chaque modification.

Organisation du code (`packages/dock/src/app`) :

| Dossier  | Contenu                                                                                                                                                                                                                    |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core/`  | Services : `api.ts` (API REST), `live.ts` (WebSocket, reconnexion, état du poste suivi), `i18n.ts` (langue), `session.ts`, `notices.ts` (messages en bas de page), `clock.ts`, `format.ts` (fonctions pures), `storage.ts` |
| `pages/` | Une page par route, chargée à la première ouverture ; `direct/` regroupe le tableau des champs et la fenêtre des demandes                                                                                                  |
| `ui/`    | Composants partagés (`source-status.ts`)                                                                                                                                                                                   |

Conventions : composants standalone, signals, `OnPush`, sans zone.js, préfixe `td-` ; styles dans
`src/styles.css` (thèmes clair et sombre). Tous les textes viennent de
`packages/shared/src/i18n/fr.ts` et `en.ts` (section `dock`). Tests : `*.spec.ts`, lancés par
`pnpm --filter @texte-distant/dock test`.
