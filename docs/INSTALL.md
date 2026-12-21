# Installation du serveur

🇬🇧 [English version](en/INSTALL.md)

Le serveur lit le site de pairing et sert le dock ; il tourne sur un PC du réseau (souvent celui
d'OBS). Les fichiers sont publiés dans les
[Releases GitHub](https://github.com/Arslack/GetpairdOBSPlugin/releases) du projet, avec le plugin
OBS (voir [`PLUGIN.md`](PLUGIN.md)). Le serveur et le plugin d'une même Release vont ensemble.

Deux formes par système, au choix :

| Fichier de la Release                              | Forme                                                                        |
| -------------------------------------------------- | ---------------------------------------------------------------------------- |
| `texte-distant-server-X.Y.Z-windows-x64-setup.exe` | **installateur Windows** : raccourcis, lancement à l'ouverture de la session |
| `texte-distant-server_X.Y.Z_amd64.deb`             | **paquet Ubuntu/Debian** : commande `texte-distant`, service systemd         |
| `texte-distant-server-X.Y.Z-windows-x64.zip`       | **portable Windows** : un exécutable `texte-distant.exe`, sans installation  |
| `texte-distant-server-X.Y.Z-linux-x64.tar.gz`      | **portable Linux** : un exécutable `texte-distant`, sans installation        |

Les deux formes contiennent Node.js : rien d'autre à installer. Pour **Se connecter** à getpaird
(voir [`SOURCES.md`](SOURCES.md)), Chrome, Edge ou Chromium doit être installé.
`SHA256SUMS.txt` donne l'empreinte de chaque fichier.

## 1. Windows

### Installateur

1. Lancer `texte-distant-server-X.Y.Z-windows-x64-setup.exe`. Windows peut prévenir que
   l'éditeur est inconnu (fichier non signé) : **Informations complémentaires → Exécuter quand
   même**.
2. Il s'installe pour l'utilisateur courant, sans droits d'administrateur
   (`%LOCALAPPDATA%\Programs\Texte distant`).
3. Options : **Lancer le serveur à l'ouverture de la session Windows** (cochée), icônes sur le
   bureau.
4. Page **Port du serveur** : 8787 par défaut, ou le port déjà enregistré. Un autre port est écrit
   dans `server.env` (voir [§3](#3-réglages)) ; le plugin OBS doit utiliser le même.
5. Le menu Démarrer contient **Texte distant (serveur)** et **Texte distant (dock)**, qui ouvre le
   dock dans le navigateur au port des réglages (`http://127.0.0.1:8787/dock/` par défaut), en
   attendant quelques secondes un serveur qui démarre.

Le serveur tourne dans une fenêtre de console réduite : la fermer arrête le serveur. Ouvert au
réseau (`TEXTE_DISTANT_HOST=0.0.0.0`, voir [§3](#3-réglages)), il fait demander par Windows
d'autoriser Node.js : accepter pour les réseaux privés.

Désinstaller : **Paramètres → Applications → Texte distant**. Le dossier de données
(`%APPDATA%\TexteDistant`) est gardé.

### Portable

Décompresser le `.zip` et lancer `texte-distant\texte-distant.exe`. Garder les dossiers `dock` et
`profiles` à côté de l'exécutable.

## 2. Linux (Ubuntu 24.04, Debian 12)

### Paquet `.deb`

```bash
sudo apt install ./texte-distant-server_X.Y.Z_amd64.deb
systemctl --user enable --now texte-distant
```

Le service est un **service utilisateur** systemd : il démarre avec la session de bureau, pour
que la fenêtre **Se connecter** s'ouvre à l'écran. Les données sont dans
`~/.local/share/texte-distant`. Le menu des applications contient **Texte distant (dock)**
(`texte-distant --open-dock` : ouvre le dock au port des réglages).

```bash
systemctl --user status texte-distant      # état
journalctl --user -u texte-distant -f      # journal
systemctl --user disable --now texte-distant
```

Sans service : la commande `texte-distant` lance le serveur dans le terminal.

### Portable

```bash
tar -xzf texte-distant-server-X.Y.Z-linux-x64.tar.gz
./texte-distant/texte-distant
```

## 3. Réglages

Le serveur lit les variables d'environnement, ou à défaut le fichier **`server.env`** de son
dossier de données (une ligne `NOM=valeur` par réglage du tableau ci-dessous, `#` pour un
commentaire ; les autres noms sont ignorés). Au démarrage,
il affiche son dossier de données et, s'il existe, le fichier de réglages lu.

| Système | Dossier de données                                                 |
| ------- | ------------------------------------------------------------------ |
| Windows | `%APPDATA%\TexteDistant`                                           |
| Linux   | `~/.local/share/texte-distant` (ou `$XDG_DATA_HOME/texte-distant`) |
| macOS   | `~/Library/Application Support/TexteDistant`                       |

Exemple de `server.env` :

```ini
# Serveur joignable depuis les autres PC du réseau
TEXTE_DISTANT_HOST=0.0.0.0
TEXTE_DISTANT_PORT=8787
```

| Réglage                       | Effet                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------ |
| `TEXTE_DISTANT_PORT`          | port (8787 par défaut)                                                         |
| `TEXTE_DISTANT_HOST`          | adresse d'écoute : `127.0.0.1` (ce PC, par défaut) ou `0.0.0.0` (réseau local) |
| `TEXTE_DISTANT_DOCK_PASSWORD` | crée le compte administrateur `admin` tant qu'aucun compte n'existe            |
| `TEXTE_DISTANT_ALLOWED_HOSTS` | noms de serveur acceptés en plus des adresses IP (`pc-obs,regie.local`)        |
| `TEXTE_DISTANT_LANG`          | `fr` ou `en` : langue du serveur                                               |
| `TEXTE_DISTANT_BROWSER`       | navigateur de la fenêtre **Se connecter** (chemin de Chrome, Edge ou Chromium) |
| `TEXTE_DISTANT_UPDATE_CHECK`  | `on` (par défaut) ou `off` : recherche d'une nouvelle version                  |
| `TEXTE_DISTANT_DATA_DIR`      | autre dossier de données (variable d'environnement seulement)                  |

> 🔒 Cookies et jetons sont dans `secrets.json`, chiffré ; les comptes du dock dans `users.json`
> (mots de passe hachés). Ces fichiers restent dans le dossier de données, jamais dans le dépôt.

**Comptes du dock** : dès que le serveur est ouvert au réseau, créer le premier administrateur dans
la page **Utilisateurs** du dock ; chaque dock demande ensuite un nom et un mot de passe
([`DOCK.md`](DOCK.md#1-ouvrir-le-dock)). Sans dock sous la main (serveur sans écran), le créer
dans un terminal, serveur arrêté : `texte-distant --set-password <nom>` (Ubuntu ; version portable :
`texte-distant.exe` ou `./texte-distant` ; Windows installé : `node.exe texte-distant.cjs
--set-password <nom>` dans `C:\Program Files\Texte distant`). Un `TEXTE_DISTANT_DOCK_PASSWORD` de la version 1.0 devient au premier démarrage
le compte administrateur `admin`, avec ce mot de passe.

Le **port** se change aussi sans éditer le fichier : à l'installation sous Windows, ou dans la page
**Paramètres** du dock (section **Serveur**), qui l'écrit dans `server.env`. Une variable
d'environnement `TEXTE_DISTANT_PORT` l'emporte : le dock le signale.

Après une modification, relancer le serveur (`systemctl --user restart texte-distant` sous
Linux, fermer puis relancer **Texte distant (serveur)** sous Windows). Les raccourcis **Texte
distant (dock)** suivent le nouveau port ; un navigateur ou un dock OBS déjà ouvert garde
l'ancienne adresse, et le plugin OBS de chaque PC doit recevoir la nouvelle (voir
[`PLUGIN.md`](PLUGIN.md)).

## 4. Mises à jour

Au démarrage puis deux fois par jour, le serveur regarde la dernière Release GitHub (les
préversions sont ignorées). Si elle est plus récente, la console l'indique et le dock affiche un
bandeau : **Télécharger** ouvre la page de la Release, **Ignorer cette version** masque le
bandeau dans ce navigateur. La mise à jour reste manuelle : installer la nouvelle version
par-dessus l'ancienne (installateur, `sudo apt install ./….deb`, ou remplacer le dossier
portable) ; les données sont gardées. Sous Linux, le serveur déjà lancé garde l'ancienne version
jusqu'à `systemctl --user restart texte-distant`. Mettre à jour le plugin OBS en même temps.

Sans accès à Internet, la recherche échoue sans bruit et réessaie quelques minutes plus tard ;
`TEXTE_DISTANT_UPDATE_CHECK=off` la désactive.

### Revenir à une version précédente

Chaque Release reste publiée avec tous ses fichiers (serveur et plugin OBS, reconstruits pour
cette version) : pour revenir en arrière, prendre ceux d'une Release plus ancienne dans la
[liste des Releases](https://github.com/Arslack/GetpairdOBSPlugin/releases) et les installer
par-dessus, serveur et plugin de la **même** Release :

- Windows : lancer l'installateur de l'ancienne version (il remplace la version installée) ;
- Ubuntu : `sudo apt install --allow-downgrades ./texte-distant-server_X.Y.Z_amd64.deb`, puis
  `systemctl --user restart texte-distant` ;
- portables : remplacer le dossier.

Les données sont gardées. Quand une version change le format de `config.json`, elle garde d'abord
une copie de l'ancien fichier (`config.v1.json`, …) dans le dossier de données. Une version plus
ancienne refuse un `config.json` trop récent et nomme la copie à remettre à sa place (arrêter le
serveur, remplacer `config.json` par la copie, relancer). Les réglages faits depuis la mise à jour
sont alors perdus.

## 5. Depuis les sources

Pour développer, ou sur un autre système : Node.js 22 et pnpm 10 (`corepack enable`).

```bash
pnpm install
pnpm build
pnpm --filter @texte-distant/server start
```

Construire les paquets du système courant (dossier `release/`) :

```bash
pnpm build
node packaging/build-server.js      # release/server/app et release/server/portable
packaging/linux/build-deb.sh        # Linux : release/texte-distant-server_X.Y.Z_amd64.deb
```

Sous Windows, l'installateur se construit avec Inno Setup 6 :
`iscc /DAppVersion=X.Y.Z packaging\windows\texte-distant.iss`. Voir
[`packaging/README.md`](../packaging/README.md) et, pour publier une version,
[`CONTRIBUTING.md`](../CONTRIBUTING.md#publier-une-version).

## 6. Vérification manuelle

À faire sur un vrai Windows et un vrai Ubuntu avant une version (la CI construit les paquets et
lance chaque forme avec `--version`, mais ne les installe pas) :

- [ ] Windows : l'installateur s'ouvre en français et en anglais, s'installe sans droits
      d'administrateur ; **Texte distant (serveur)** démarre, **Texte distant (dock)** ouvre le
      dock.
- [ ] Windows : avec **Lancer le serveur à l'ouverture de la session**, le serveur tourne après
      une reconnexion (fenêtre réduite) ; la désinstallation l'arrête et garde
      `%APPDATA%\TexteDistant`.
- [ ] Windows : une nouvelle version s'installe par-dessus l'ancienne, serveur lancé ou non.
- [ ] Ubuntu : `sudo apt install ./….deb`, `systemctl --user enable --now texte-distant`, dock
      joignable ; **Se connecter** ouvre la fenêtre du navigateur sur le bureau.
- [ ] Portables (`.zip`, `.tar.gz`) : l'exécutable démarre et sert le dock.
- [ ] Port : changé dans l'installateur Windows puis dans la page **Paramètres** du dock, il est
      pris en compte au redémarrage et affiché dans la console ; **Texte distant (dock)** ouvre le
      nouveau port.
- [ ] Retour arrière : l'installateur ou le `.deb` d'une Release plus ancienne s'installe
      par-dessus et le serveur démarre avec les données gardées.
- [ ] Release plus récente publiée : le bandeau du dock apparaît, **Ignorer cette version** le
      masque.
