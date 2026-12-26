# Changelog

Toutes les modifications notables de ce projet sont documentées ici.

Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet respecte
le [versionnement sémantique](https://semver.org/lang/fr/).

## [Unreleased]

### Ajouté

- Comptes du dock avec deux rôles (#39) : **administrateur** (tous les réglages) et **opérateur**
  (page Direct, **Se connecter** et **Tester** une Source, sans changer les réglages). Page
  **Utilisateurs** pour les gérer et créer le premier administrateur tant que le dock est ouvert ;
  connexion par nom et mot de passe ; changement de son mot de passe dans **Paramètres**. Comptes et
  sessions (30 jours, gardées au redémarrage) dans `users.json`, mots de passe hachés avec scrypt.
  Après 5 essais de connexion ratés en 15 minutes depuis un poste, ou 20 sur un même compte, il
  faut attendre la fin de ces 15 minutes.
- `texte-distant --set-password <nom> [--role admin|operator]` : crée un compte ou change son mot de
  passe depuis un terminal, serveur arrêté (mot de passe oublié, serveur sans écran).

### Modifié

- En mode `API`, une valeur manuelle remplie s'affiche à la place de celle du site, même sur un
  slot à l'antenne ; vide, c'est de nouveau la valeur du site (#42).
- `TEXTE_DISTANT_DOCK_PASSWORD` crée au premier démarrage le compte administrateur `admin` avec ce
  mot de passe, au lieu d'un mot de passe unique ; il est ignoré dès qu'un compte existe.
- `POST /api/login` attend `{ "name", "password" }` et renvoie aussi le compte ; nouvelles routes
  `/api/me`, `/api/setup` et `/api/users` (voir `docs/PROTOCOL.md`).

## [1.0.0] - 2026-12-20

Première version stable, après les versions d'essai 0.9.0 et 0.9.1 : mêmes fonctionnalités,
vérifiées à la main sur Windows 11 (OBS 33) et Ubuntu 24.04 (installation, mise à jour, retour à
une version précédente, désinstallation). La liste complète est dans la section 0.9.0.

### Modifié

- `docs/INSTALL.md` : sous Linux, relancer le service (`systemctl --user restart texte-distant`)
  après l'installation d'une autre version du `.deb`, le serveur lancé gardant l'ancienne.

## [0.9.1] - 2026-12-19

### Corrigé

- Plugin OBS : le dock « Texte distant » s'ajoute aussi quand le navigateur intégré d'OBS démarre après le
  plugin, au lieu de ne jamais apparaître (#33).

## [0.9.0] - 2026-12-19

### Ajouté

- Monorepo pnpm (`shared`, `server`, `dock` Angular), TypeScript strict, ESLint, Prettier, Vitest.
- Intégration continue GitHub Actions (format, lint, typecheck, tests, build).
- `PLAN.md`, `CLAUDE.md` et dossiers réservés (`profiles/`, `fixtures/`, `packaging/`, `docs/`, `obs-plugin/`, `legacy/`).
- Modèles normalisés du tournoi (schémas zod) et codes d'erreur des providers, messages en français.
- Provider getpaird : lecture de l'overlay avec cookie de session optionnel, détection des erreurs
  (accès refusé, page de connexion, réponse non JSON, délai dépassé, 429…), mode rejeu d'un JSON sauvegardé.
- Registre des providers et guide `docs/PROVIDERS.md`.
- Outil `inspect` pour tester une URL d'overlay ou un JSON en ligne de commande.
- Script historique `getpaird_to_txt.ps1` (sans URL ni cookie) et première fixture anonymisée.
- Stockage dans un dossier de données : `config.json` (écriture atomique) et `secrets.json`
  chiffré (AES-256-GCM, clé générée au premier lancement).
- Sources : création, modification, suppression, secrets séparés automatiquement ; cookies
  renouvelés par getpaird enregistrés pour survivre à un redémarrage.
- Interrogation adaptative par Source (0,5 s en ronde, 5 s sinon), ralentissement sur erreurs,
  respect du 429, état `STARTING` / `OK` / `DEGRADED` / `DOWN` / `STOPPED` et « reconnexion nécessaire ».
- Timer de ronde `mm:ss` recalculé chaque seconde, même pendant une panne.
- Connexion à getpaird par une fenêtre Chrome, ou Edge à défaut (profil dédié par Source) et renouvellement
  silencieux du cookie expiré (au plus toutes les 10 min).
- Commandes `cli` (`sources`, `add`, `remove`, `login`, `logout`, `poll`) et guide `docs/SOURCES.md`.
- Profils de jeu `mtg` et `generic` (`profiles/`), choisis d'après le jeu du tournoi ou forcés par
  Source ; points de vie par défaut selon le format (Duel Commander 20, Commander 40).
- Postes et slots (featured 1/2/3 ou numéro de table, verrou « à l'antenne », choix de la table à
  chaque ronde en option), jeton de poste chiffré avec les secrets.
- Catalogue de champs par poste (tournoi, ronde, timer, listes, champs de slot, compteurs du profil,
  `raw:<chemin>`) et modèles de ligne des listes.
- Résolveur des valeurs (modes `API` / `FORCED` / `REQUIRED` / `DEFAULT`, règles de secours, héritage
  profil → poste → slot, origine et âge de chaque valeur), demandes de saisie, « Tout passer en manuel ».
- Dernières valeurs affichées gardées dans `state.json` pour survivre à un redémarrage pendant une panne.
- Commandes `cli` des postes (`stations`, `station`, `slot`, `field`, `manual`, `fields`, `profiles`,
  `profile`) et guides `docs/PROFILES.md` et `docs/FIELDS.md`.
- Guide `docs/ARCHITECTURE.md` (vue d'ensemble du code) et index `docs/README.md` à jour.
- Version anglaise : tous les textes (messages, commande `cli`, libellés des champs, dock) en français et en
  anglais, langue choisie par `TEXTE_DISTANT_LANG` ou la langue du système ; textes traduisibles dans les profils
  de jeu ; modèles de ligne par défaut selon la langue ; documentation anglaise dans `docs/en/` et `README.en.md`.
- Serveur HTTP (Fastify) : API REST des Sources, postes, slots, champs et profils, et WebSocket `/ws` (envoi
  de l'état puis des seuls changements, jetons de poste, ping toutes les 10 s) ; écoute sur `127.0.0.1:8787` par
  défaut, `TEXTE_DISTANT_HOST=0.0.0.0` pour le réseau local, mot de passe du dock facultatif
  (`TEXTE_DISTANT_DOCK_PASSWORD`) ; secrets jamais renvoyés (`••••`) ; guide `docs/PROTOCOL.md`.
- Dock web Angular servi sur `/dock/` : pages Direct (état de la Source, « Se connecter », champs avec valeur
  du site, réglages et valeur affichée, ↺, cible des slots, « À l'antenne », « Tout passer en manuel », demandes
  de saisie), Sources, Postes (slots, modèles de ligne, jeton affiché une fois), Profils (lecture seule) et
  Paramètres (langue fr/en, session, version) ; reconnexion automatique, thèmes clair et sombre, affichage
  compact pour les docks OBS étroits ; guide `docs/DOCK.md`.
- API : valeur du site (`apiValue`) dans le catalogue des champs et envoyée aux docks par WebSocket (`apiValues`),
  `?lang=` pour les libellés des champs, `TEXTE_DISTANT_DOCK_DIR`.
- Guide d'utilisation du dock avec captures d'écran, en français et en anglais (`docs/USAGE.md`), mis en avant
  dans le README et publié dans le Wiki par le workflow `wiki.yml`.
- Plugin OBS (Windows, Linux) : source « Texte distant » qui enveloppe la source texte d'OBS (champ du poste,
  texte de secours, mise en forme habituelle), une connexion WebSocket par OBS (IXWebSocket) avec reconnexion
  et refus définitifs signalés, menu **Outils → Texte distant…**, dock du serveur ajouté dans OBS, recherche de
  mise à jour sur les Releases GitHub ; textes en français et en anglais ; workflow `obs-plugin.yml` (tests du
  cœur, builds Windows et Ubuntu) ; guide `docs/PLUGIN.md`.
- Protocole : `language` dans le `hello` et message `catalog` (liste des champs du poste, renvoyée quand elle
  change) pour le plugin ; le dock montre l'adresse du serveur, l'identifiant du poste et le jeton à copier.
- Paquets du serveur : installateur Windows (Inno Setup, lancement à l'ouverture de la session, choix du port,
  raccourci vers le dock), `.deb` avec service systemd utilisateur, exécutables portables (Node SEA) pour Windows et Linux ;
  Node.js inclus. Guide `docs/INSTALL.md`.
- Réglages du serveur dans `server.env` (dossier de données) en plus des variables d'environnement ;
  `--version`.
- Port du serveur modifiable dans l'installateur Windows et dans la page **Paramètres** du dock
  (`GET`/`PUT /api/settings/server`, écrit dans `server.env`) ; les raccourcis **Texte distant (dock)**
  suivent le port (`texte-distant --open-dock`).
- Retour à une version précédente : chaque Release garde ses paquets ; `config.json` est copié
  (`config.vN.json`) avant une migration, et une version plus ancienne refuse un fichier trop récent en
  nommant la copie à remettre.
- Recherche d'une nouvelle version sur les Releases GitHub (`TEXTE_DISTANT_UPDATE_CHECK`), indiquée par
  `GET /api/version` (`update`) et par un bandeau dans le dock (**Télécharger**, **Ignorer cette version**).
- Workflow `release.yml` : un tag `vX.Y.Z` construit le serveur et le plugin et publie la Release ;
  `scripts/release-version.js` (`set`, `check`, `notes`).
- Installateur Windows du plugin OBS (Inno Setup, droits d'administrateur, `C:\ProgramData\obs-studio\plugins`) :
  propose de fermer OBS, prévient si OBS manque ou est plus ancien que 31.1 ; construit par `obs-plugin.yml` et
  publié dans la Release.
- Documentation complète : README en porte d'entrée (démarrage rapide, pannes, réseau, mises à jour),
  `docs/TROUBLESHOOTING.md` (indicateurs et messages, réseau et pare-feu, FAQ) et `docs/MIGRATION.md` (depuis
  `getpaird_to_txt.ps1`), aussi publiés dans le Wiki.
- Licence libre GPL-2.0-or-later pour tout le projet (`LICENSE`), livrée avec chaque paquet du serveur
  et du plugin.

### Modifié

- Jalon M6 (sortie `.txt` de compatibilité) abandonné : les textes iront dans OBS uniquement par le plugin.
- Image Docker et mode en ligne reportés en V2 ; plugin Linux : Ubuntu 24.04 seulement en V1.
- `PATCH …/fields/:field` ne change que les réglages donnés (une clé à `null` est retirée) au lieu de remplacer
  tout le niveau.

### Corrigé

- Dock : la fenêtre des demandes du serveur reste au centre de l'écran au lieu de s'ouvrir en bas d'une
  longue page Direct.
- L'arrêt d'une Source attend la fin d'un enregistrement de cookie encore en cours.
- Un poste changé de Source repart de zéro (plus de fausse « nouvelle ronde » ni de valeurs de l'ancien tournoi).
- « Tout passer en manuel » laisse le chronomètre tourner et ignore les listes et les valeurs vides.
- `cli field add` n'ajoute que des champs `raw:` ; un réglage de champ inconnu est refusé.
- Une valeur saisie s'affiche aussi sur un slot « à l'antenne » ; les demandes closes sont annoncées
  (`promptClosed`) et une demande restée sans réponse est reposée pour le match suivant.
- Une Source aux réglages devenus invalides est signalée `DOWN` sans empêcher les autres de démarrer ; un
  redémarrage (connexion, profil…) garde la dernière réponse du site.
- `secret.key` absent : message clair, sans créer de nouvelle clé par-dessus des secrets existants.
- `config.json` reste tel quel si son écriture échoue ; les modèles de ligne par défaut des anciennes versions sont
  migrés une fois (version 2) au lieu d'être filtrés à chaque lecture.
- getpaird : un match vedette sans identifiant ne se confond plus avec un autre ; `featured_slots` reçu sous forme
  de tableau est lu ; une erreur interne après une réponse du site n'est plus comptée comme une panne du site.
- Dock : les formulaires d'une Source et d'un slot n'envoient que les réglages changés, et un modèle de
  ligne est envoyé seul ; un formulaire resté ouvert ne remet plus les anciennes valeurs changées
  entre-temps dans un autre dock (#26).
- Un modèle de ligne vidé revient au modèle par défaut (`null` dans `PUT /api/stations/:id`) au lieu de
  garder l'ancien.
