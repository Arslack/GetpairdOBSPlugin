# Guide d'utilisation

🇬🇧 [English version](en/USAGE.md)

Ce guide montre comment préparer un tournoi et piloter les textes pendant le direct avec le
dock web. Le serveur lit le site de pairing, le dock affiche et corrige les valeurs, et le plugin
OBS les affiche dans les scènes (voir [§6](#6-afficher-les-textes-dans-obs)). L'installation est
décrite dans [`INSTALL.md`](INSTALL.md).

Les noms de joueurs des captures sont fictifs.

## Sommaire

1. [Lancer le serveur](#1-lancer-le-serveur)
2. [Ouvrir le dock](#2-ouvrir-le-dock)
3. [Ajouter une Source](#3-ajouter-une-source)
4. [Créer un poste et ses slots](#4-créer-un-poste-et-ses-slots)
5. [Piloter le direct](#5-piloter-le-direct)
6. [Afficher les textes dans OBS](#6-afficher-les-textes-dans-obs)
7. [Profils et Paramètres](#7-profils-et-paramètres)
8. [En cas de problème](#8-en-cas-de-problème)

## 1. Lancer le serveur

Serveur installé (voir [`INSTALL.md`](INSTALL.md)) : menu Démarrer **Texte distant (serveur)**
sous Windows (ou lancement automatique à l'ouverture de la session), `systemctl --user start
texte-distant` sous Linux.

Depuis les sources : Node.js 22 ou plus récent et pnpm 10 (`corepack enable`), puis dans le
dossier du projet :

```bash
pnpm install
pnpm build
pnpm --filter @texte-distant/server start
```

Le serveur affiche l'adresse du dock : `http://127.0.0.1:8787/dock/`. Il garde sa configuration
dans un dossier de données (voir [`SOURCES.md`](SOURCES.md#dossier-de-données)) : Sources, postes
et réglages sont conservés d'un lancement à l'autre.

Réglages utiles (variables d'environnement ou fichier `server.env`, détail dans
[`INSTALL.md`](INSTALL.md#3-réglages)) :

| Variable                      | Effet                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------- |
| `TEXTE_DISTANT_LANG`          | `fr` ou `en` : langue du serveur et des textes par défaut                       |
| `TEXTE_DISTANT_DOCK_PASSWORD` | protège le dock par un mot de passe                                             |
| `TEXTE_DISTANT_HOST`          | adresse d'écoute (`0.0.0.0` pour un dock sur un autre PC, avec un mot de passe) |
| `TEXTE_DISTANT_PORT`          | port (8787 par défaut)                                                          |

## 2. Ouvrir le dock

- **Dans un navigateur** : ouvrir `http://127.0.0.1:8787/dock/`.
- **Dans OBS** : le plugin ajoute le dock tout seul (voir [§6](#6-afficher-les-textes-dans-obs)) ;
  sans plugin, menu **Docks → Docks de navigateur personnalisés**, nom « Texte distant », URL
  ci-dessus. Le dock s'adapte à une largeur étroite (voir [§5.6](#56-dock-étroit-dans-obs)).

La barre du haut donne accès aux pages **Direct**, **Sources**, **Postes**, **Profils** et
**Paramètres**. La pastille à droite est verte quand le dock est connecté au serveur.

Si le serveur a un mot de passe, le dock le demande à la première ouverture puis garde la session
dans le navigateur.

## 3. Ajouter une Source

Une **Source** est un tournoi lu sur le site de pairing. Dans **Sources**, cliquer
**Nouvelle Source** :

![Formulaire d'une nouvelle Source](images/fr/sources.png)

1. **Nom** : libre, par exemple le nom du tournoi.
2. **Mode** : **En direct (URL de l'overlay)** pour un vrai tournoi. Le mode **Rejeu** relit un
   JSON enregistré, pour s'entraîner ou tester une mise en page.
3. **URL de l'overlay** : l'adresse donnée par getpaird pour l'overlay du tournoi, de la forme
   `https://getpaird.io/overlay/<jeton>/data`.
4. **Cookie de session** : à laisser vide en général. Si getpaird demande d'être connecté,
   enregistrer la Source puis utiliser **Se connecter** (voir [§8](#8-en-cas-de-problème)).
5. **Intervalles** : fréquence d'interrogation pendant une ronde (500 ms) et hors ronde (5 s).
6. **Profil de jeu** : **Automatique** choisit le profil d'après le jeu du tournoi (Magic en V1).
7. **Enregistrer**, puis **Tester la connexion** : le résultat s'affiche en bas de la page.

La Source apparaît ensuite dans la liste avec son état : **En ligne** (pastille verte),
**Instable**, **En panne** ou **Arrêtée**, et l'âge de la dernière réponse du site.

> 🔒 L'URL de l'overlay et le cookie donnent accès au tournoi : ne les partagez pas. Le serveur les
> garde chiffrés et ne les renvoie jamais au dock (affichés `••••`).

## 4. Créer un poste et ses slots

Un **poste** correspond à un OBS (ou une scène) qui affiche des textes. Dans **Postes**, saisir un
nom, choisir la Source et cliquer **Nouveau poste**.

![Page Postes avec le jeton et deux slots](images/fr/stations.png)

- **Jeton du poste** : affiché une seule fois, avec l'adresse du serveur et l'identifiant du
  poste. Ces trois valeurs relient le plugin OBS au poste (voir
  [§6](#6-afficher-les-textes-dans-obs)) : les copier et garder le jeton en lieu sûr.
  **Nouveau jeton** en crée un autre et déconnecte l'ancien.
- **Slots (matchs suivis)** : chaque slot suit un match. **Ajouter un slot** :
  - **Identifiant** (A, B…) et **Nom affiché** (ex. « Match vedette ») ;
  - **Suivre** un **Match mis en avant** (1, 2 ou 3, choisi par l'organisateur sur getpaird) ou un
    **Numéro de table** ;
  - **À chaque nouvelle ronde** : **Garder le même numéro de table** ou **Demander la table à
    suivre** (le dock pose la question à chaque ronde).
- **Modèles de ligne des listes** : la forme des lignes d'appariements et du classement (voir
  [`FIELDS.md`](FIELDS.md)). Vide = modèle par défaut.

## 5. Piloter le direct

La page **Direct** montre tout ce qu'affichera le poste choisi en haut.

![Page Direct](images/fr/direct.png)

### 5.1 Lire un champ

Chaque ligne est un champ (un texte d'OBS) :

| Colonne             | Rôle                                                                              |
| ------------------- | --------------------------------------------------------------------------------- |
| **Valeur API**      | ce que donne le site en ce moment                                                 |
| **Mode**            | **API**, **Forcé**, **Obligatoire** ou **Défaut** (voir ci-dessous)               |
| **Valeur manuelle** | texte utilisé par les modes **Forcé** et **Obligatoire**                          |
| **Défaut**          | texte de secours                                                                  |
| **Si absente**      | que faire si le site ne donne rien : **Garder la dernière**, **Défaut**, **Vide** |
| **Affiché**         | le texte réellement affiché, suivi de son origine                                 |

Origines : `site`, `manuel`, `défaut`, `dernière connue` (le site ne répond plus), `figée` (slot
à l'antenne), `vide`.

Modes : **API** suit le site ; **Forcé** affiche toujours la valeur manuelle ; **Obligatoire**
suit le site mais demande une saisie si le site et la valeur manuelle sont vides ; **Défaut**
affiche toujours la valeur par défaut. Détail dans [`FIELDS.md`](FIELDS.md).

Toute modification s'applique aussitôt : rien à enregistrer.

### 5.2 Suivre un match

Chaque slot a sa carte : **Cible** change le match suivi (match mis en avant ou table de la ronde),
et « Actuellement suivi » rappelle la table et les joueurs.

![Carte d'un slot avec un nom corrigé à la main](images/fr/direct-slot.png)

### 5.3 Corriger une valeur

Taper directement dans la colonne **Affiché** : le champ passe en **Forcé** avec ce texte (origine
`manuel`). Le bouton **↺** rend la main au site. Dans l'exemple ci-dessus, le nom du joueur 1 est
raccourci en « Denis M. ».

**Tout passer en manuel** fige d'un coup les valeurs venues du site (sauf le timer, qui continue
de tourner, et les listes) : utile si le site affiche des données fausses pendant le direct.
Chaque champ revient au site avec son **↺**.

### 5.4 À l'antenne

Le bouton **À l'antenne** d'un slot fige ses valeurs (origine `figée`) tant que le match est
montré : un changement de table ou de ronde sur le site ne modifie pas l'écran. Un nouveau clic
libère le slot. Les valeurs forcées à la main restent modifiables.

### 5.5 Demandes du serveur

Le serveur pose une question quand il a besoin de vous :

- **Valeur obligatoire** : un champ en mode **Obligatoire** est vide sur le site (ici l'archétype
  des joueurs, que getpaird ne connaît pas). Saisir la valeur et **Valider**.

  ![Demande d'une valeur obligatoire](images/fr/prompt-required.png)

- **Nouvelle ronde** : un slot réglé sur **Demander la table à suivre** attend son match. Ses
  valeurs restent figées jusqu'à la réponse.

  ![Choix de la table à une nouvelle ronde](images/fr/prompt-round.png)

**Plus tard** range la question dans un bandeau « 1 demande en attente » pour y revenir.

### 5.6 Dock étroit dans OBS

Dans un dock étroit, le tableau devient une liste : seules les valeurs affichées restent visibles,
**Réglages des champs** montre les autres colonnes. Le dock suit le thème clair ou sombre du
système.

![Dock étroit en thème sombre](images/fr/direct-narrow.png)

## 6. Afficher les textes dans OBS

Le plugin OBS ajoute la source **Texte distant**. Installation et détails :
[`PLUGIN.md`](PLUGIN.md).

1. Menu **Outils → Texte distant…** : saisir l'adresse du serveur, l'identifiant du poste et le
   jeton, puis **Enregistrer et connecter**. L'état passe à « Connecté » et le dock apparaît dans
   OBS.
2. Dans une scène, **+ → Texte distant** : choisir le **Champ** (« Slot A · joueur 1 · nom »…),
   un **Texte de secours** et la mise en forme habituelle d'un texte OBS.
3. Chaque modification faite dans le dock s'affiche dans OBS en moins d'une seconde. Si le
   serveur s'arrête, les textes gardent leur dernière valeur et le plugin se reconnecte seul.

## 7. Profils et Paramètres

- **Profils** : les profils de jeu chargés (jeux reconnus, compteurs par joueur, réglages des
  champs). Lecture seule en V1 ; voir [`PROFILES.md`](PROFILES.md).
- **Paramètres** : langue du dock (français, anglais ou celle du navigateur), accès (mot de passe,
  **Fermer la session**) et versions.

![Page Paramètres](images/fr/settings.png)

## 8. En cas de problème

| Situation                           | Que faire                                                                                                                                             |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bandeau « Serveur injoignable »     | Vérifier que le serveur tourne ; le dock se reconnecte tout seul (1 s, 2 s, 5 s puis toutes les 10 s)                                                 |
| Bandeau « Reconnexion nécessaire »  | Cliquer **Se connecter** : une fenêtre Chrome (ou Edge) s'ouvre sur le PC du serveur, s'y connecter à getpaird ; le résultat s'affiche en bas du dock |
| Source **Instable** ou **En panne** | **Tester la connexion** dans Sources ; vérifier l'URL. Pendant la panne, les champs suivent leur règle **Si absente** et le timer continue de tourner |
| « Cible absente de la ronde »       | La table suivie n'existe pas dans la ronde : choisir une autre **Cible**                                                                              |
| Le dock demande un mot de passe     | C'est celui de `TEXTE_DISTANT_DOCK_PASSWORD`                                                                                                          |
| Page « Dock introuvable »           | Depuis les sources : lancer `pnpm build` puis recharger ; serveur installé : réinstaller (dossier `dock` manquant)                                    |
| Bandeau « Nouvelle version »        | **Télécharger** puis installer par-dessus l'ancienne version, plugin OBS compris (voir [`INSTALL.md`](INSTALL.md#4-mises-à-jour))                     |
| OBS : « Refusé par le serveur »     | Jeton faux ou remplacé : recopier l'identifiant et le jeton du poste dans **Outils → Texte distant…** (**Nouveau jeton** si le jeton est perdu)       |
| OBS : liste des champs vide         | Vérifier l'état dans **Outils → Texte distant…**, puis **Actualiser la liste des champs** dans la source                                              |

Voir aussi : [`DOCK.md`](DOCK.md) (fonctionnement du dock), [`PLUGIN.md`](PLUGIN.md) (plugin OBS),
[`SOURCES.md`](SOURCES.md) (Sources et connexion), [`FIELDS.md`](FIELDS.md) (champs et règles).
