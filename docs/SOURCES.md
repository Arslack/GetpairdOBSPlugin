# Sources, stockage et connexion navigateur

🇬🇧 [English version](en/SOURCES.md)

## Dossier de données

| Système | Dossier par défaut                                                 |
| ------- | ------------------------------------------------------------------ |
| Windows | `%APPDATA%\TexteDistant`                                           |
| Linux   | `~/.local/share/texte-distant` (ou `$XDG_DATA_HOME/texte-distant`) |
| macOS   | `~/Library/Application Support/TexteDistant`                       |

Modifiable avec la variable `TEXTE_DISTANT_DATA_DIR` (ou `--data-dir` pour la commande `cli`).

| Fichier                      | Contenu                                                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `config.json`                | Sources (nom, type, URL, intervalles) et postes, sans aucun secret ; `config.vN.json` : copie gardée avant une mise à jour du format |
| `state.json`                 | Dernières valeurs et cibles de chaque poste, reprises au redémarrage                                                                 |
| `secrets.json`               | Cookies des Sources et jetons des postes, **chiffrés** (AES-256-GCM)                                                                 |
| `users.json`                 | Comptes du dock : noms, rôles, mots de passe hachés (scrypt), sessions (droits 600 sous Linux)                                       |
| `secret.key`                 | Clé de chiffrement, générée au premier lancement (droits 600 sous Linux)                                                             |
| `browser-profiles/<source>/` | Profil du navigateur de connexion (contient la session getpaird)                                                                     |
| `server.env`                 | Réglages du serveur, facultatif (voir [`INSTALL.md`](INSTALL.md#3-réglages))                                                         |

⚠️ `secret.key`, `secrets.json` et `browser-profiles/` donnent accès au compte getpaird :
ne jamais les partager. Sans `secret.key`, `secrets.json` est illisible.

## Commandes `cli`

Le dock fait tout cela ; la commande `cli` (depuis les sources) sert aux essais et aux scripts.

```bash
pnpm --filter @texte-distant/server cli sources
pnpm --filter @texte-distant/server cli add "Tournoi samedi" https://getpaird.io/overlay/<token>/data
pnpm --filter @texte-distant/server cli add "Répétition" fixtures/getpaird/round-active-life.json
pnpm --filter @texte-distant/server cli login "Tournoi samedi"
pnpm --filter @texte-distant/server cli poll "Tournoi samedi"
pnpm --filter @texte-distant/server cli logout "Tournoi samedi"
pnpm --filter @texte-distant/server cli remove "Tournoi samedi"
```

Un cookie collé à la main peut être fourni à `add` par la variable `GETPAIRD_COOKIE`.

## Langue

Les messages, la commande `cli` et les libellés des champs existent en **français** et en
**anglais**. La langue est choisie au démarrage :

1. variable `TEXTE_DISTANT_LANG` (`fr` ou `en`) ;
2. sinon la langue du système (`LC_ALL`, `LC_MESSAGES`, `LANG`, puis la langue de Windows/macOS) ;
3. sinon le français.

```bash
TEXTE_DISTANT_LANG=en pnpm --filter @texte-distant/server cli sources
```

Sous Windows (PowerShell) : `$env:TEXTE_DISTANT_LANG = "en"` avant la commande.
Les données venant du site (nom du tournoi, libellé de ronde…) ne sont jamais traduites.

## Interrogation

- Toutes les 0,5 s pendant une ronde en cours, toutes les 5 s sinon (réglable par Source, minimum 0,25 s).
- Après une erreur : 1 s, 2 s, 4 s puis 5 s maximum ; `Retry-After` respecté (429).
- « Reconnexion nécessaire » : une tentative toutes les 30 s.
- État : `STARTING`, `OK`, `DEGRADED` (≥ 3 échecs), `DOWN` (aucun succès depuis 10 s), `STOPPED`.
- Le timer est recalculé chaque seconde, même pendant une panne.

## Checklist de test manuel — connexion navigateur

À refaire après toute modification de `packages/server/src/browser/` (non couvert par les tests automatiques) :

1. `cli add` avec une vraie URL d'overlay, sans cookie.
2. `cli login` : une fenêtre Chrome (ou Edge si Chrome est absent) s'ouvre sur getpaird ; se connecter → la fenêtre se ferme seule et la commande affiche « Connexion réussie ».
3. `cli poll` : état `OK`, timer et slots affichés.
4. Relancer `cli login` puis fermer la fenêtre sans se connecter → « La fenêtre a été fermée… ».
5. Simuler un cookie expiré (modifier le cookie via `GETPAIRD_COOKIE` + nouvelle Source, ou attendre l'expiration) pendant `cli poll` → renouvellement silencieux : « Connexion réussie » sans fenêtre, puis `OK`.
6. `cli logout` → le dossier `browser-profiles/<source>` disparaît.
7. Sous Linux : même scénario avec Chromium (`TEXTE_DISTANT_BROWSER` si besoin).
