# Plugin OBS

🇬🇧 [English version](en/PLUGIN.md)

Le plugin ajoute à OBS une source **Texte distant** : un texte dont la valeur vient du serveur
(nom d'un joueur, points de vie, timer…). La mise en forme est celle de la source texte d'OBS
(police, couleur, contour, alignement) ; seul le contenu est piloté. Il se connecte au serveur avec
le jeton d'un poste (voir [`FIELDS.md`](FIELDS.md)) et ajoute le dock du serveur dans OBS.

Code : [`obs-plugin/`](../obs-plugin/) (C++17, Qt 6, à partir de
[obs-plugintemplate](https://github.com/obsproject/obs-plugintemplate)), licence GPL-2.0-or-later comme OBS.

## 1. Installation

Prérequis : **OBS 31.1 ou plus récent**, Windows 10/11 64 bits ou Ubuntu 24.04 (OBS installé par le
[PPA officiel](https://launchpad.net/~obsproject/+archive/ubuntu/obs-studio)). Le Flatpak d'OBS
n'est pas pris en charge.

Les paquets sont dans les [Releases GitHub](https://github.com/Arslack/GetpairdOBSPlugin/releases),
avec le serveur de la même version (voir [`INSTALL.md`](INSTALL.md)) :
`texte-distant-obs-plugin-X.Y.Z-windows-x64-setup.exe` (installateur),
`texte-distant-obs-plugin-X.Y.Z-windows-x64.zip` et `texte-distant-obs-plugin-X.Y.Z-ubuntu-x86_64.deb`.

- **Windows, installateur** : lancer `texte-distant-obs-plugin-X.Y.Z-windows-x64-setup.exe` (droits
  d'administrateur ; fichier non signé : **Informations complémentaires → Exécuter quand même**).
  Il installe le plugin pour tous les utilisateurs du PC dans
  `C:\ProgramData\obs-studio\plugins\texte-distant`, propose de fermer OBS s'il est ouvert et
  prévient si OBS manque ou est plus ancien que 31.1. Une nouvelle version s'installe par-dessus ;
  désinstaller : **Paramètres → Applications → Texte distant OBS plugin** (les réglages du plugin,
  dans la configuration d'OBS, sont gardés).
- **Windows, archive** : fermer OBS, copier le dossier `texte-distant` du `.zip` dans
  `C:\ProgramData\obs-studio\plugins\` (on obtient
  `C:\ProgramData\obs-studio\plugins\texte-distant\bin\64bit\texte-distant.dll`), relancer OBS.
- **Ubuntu** : `sudo apt install ./texte-distant-obs-plugin-X.Y.Z-ubuntu-x86_64.deb`, puis relancer OBS.

Le journal d'OBS (**Aide → Fichiers journaux**) contient `[texte-distant] plugin loaded`.

## 2. Connexion au serveur

1. Dans le dock, page **Postes**, créer le poste : le dock affiche une fois l'**adresse du
   serveur**, l'**identifiant du poste** et le **jeton**.
2. Dans OBS, menu **Outils → Texte distant…** : saisir ces trois valeurs, puis **Enregistrer et
   connecter**.
3. La ligne **État** passe à « Connecté (serveur x.y.z) ».

| État                           | Signification                                                                                                                                                                     |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Non configuré                  | une des trois valeurs manque                                                                                                                                                      |
| Connexion…                     | premier essai en cours                                                                                                                                                            |
| Connecté                       | les valeurs arrivent                                                                                                                                                              |
| Déconnecté, nouvelle tentative | serveur injoignable : nouvel essai toutes les 1 à 10 s, les textes gardent leur dernière valeur                                                                                   |
| Refusé par le serveur          | jeton faux ou remplacé (**Nouveau jeton**), version de protocole différente : plus de tentative automatique, **Enregistrer et connecter** réessaie ; un message prévient une fois |

L'adresse s'écrit `http://127.0.0.1:8787` (même PC), `http://192.168.1.20:8787` (autre PC du
réseau) ou `https://…` (serveur en ligne) ; l'adresse du dock (`…/dock/`) convient aussi.

> 🔒 Les réglages sont dans le dossier de configuration d'OBS
> (`plugin_config/texte-distant/settings.json`), jeton compris, comme les clés de diffusion d'OBS.
> Le jeton n'est jamais écrit dans le journal.

## 3. Ajouter un texte

1. Dans une scène, **+ → Texte distant**.
2. **Champ** : la liste des textes du poste, dans la langue d'OBS (« Tournoi · nom »,
   « Slot A · joueur 1 · vie »…). Elle vient du serveur : si elle est vide, vérifier la connexion
   puis **Actualiser la liste des champs**. Un champ qui n'existe plus reste choisi, marqué
   « (indisponible) ».
3. **Texte de secours** : affiché tant que la valeur est inconnue (serveur jamais joint depuis le
   démarrage d'OBS, champ absent).
4. **Mise en forme du texte** : les propriétés habituelles de la source texte d'OBS.

Une valeur vide envoyée par le serveur affiche un texte vide (c'est le résultat des règles du
champ, voir [`FIELDS.md`](FIELDS.md)) ; le texte de secours ne sert que si la valeur est inconnue.

## 4. Dock dans OBS

Avec **Afficher le dock du serveur dans OBS** (coché par défaut), le plugin ajoute le dock
« Texte distant » (menu **Docks**) au démarrage d'OBS et quand l'adresse change. Sans panneau
navigateur (Linux sous Wayland, OBS sans obs-browser), **Ouvrir le dock dans un navigateur** ouvre
la même page ; sinon voir [`DOCK.md`](DOCK.md).

## 5. Mises à jour

Avec **Chercher une nouvelle version au démarrage d'OBS** (coché par défaut), le plugin interroge
la dernière Release GitHub du projet. Si elle est plus récente : **Télécharger** (page de la
Release), **Ignorer cette version** ou **Plus tard**. Les préversions ne sont pas proposées. Le
serveur et le plugin partagent le même numéro de version : les mettre à jour ensemble (voir
[`INSTALL.md`](INSTALL.md#4-mises-à-jour)).

## 6. Fonctionnement

- **Une connexion WebSocket par OBS** ([IXWebSocket](https://github.com/machinezone/IXWebSocket),
  voir [`ARCHITECTURE.md`](ARCHITECTURE.md#7-plugin-obs)), partagée par toutes les sources ; elle
  reçoit toutes les valeurs du poste (`subscribe: "all"`) et la liste des champs (message
  `catalog`, voir [`PROTOCOL.md`](PROTOCOL.md)).
- Le fil réseau range les valeurs ; chaque source lit la sienne dans `video_tick` et ne met à
  jour la source texte que si le texte a changé.
- Changer de poste ou de serveur efface les valeurs ; un nouveau jeton les garde.

## 7. Compiler

```bash
# Tests du cœur (sans OBS)
cmake -S obs-plugin/tests -B build_tests && cmake --build build_tests && ctest --test-dir build_tests
```

```bash
# Ubuntu 24.04 : OBS (PPA), Qt 6, OpenSSL
cd obs-plugin
cmake --preset ubuntu-x86_64 && cmake --build --preset ubuntu-x86_64
```

```powershell
# Windows : Visual Studio 2022 ; OBS, obs-deps et Qt sont téléchargés selon buildspec.json
cd obs-plugin
cmake --preset windows-x64; cmake --build --preset windows-x64
```

## 8. Vérification manuelle

À faire dans un vrai OBS sous Windows et sous Linux avant une version :

- [ ] Windows : l'installateur s'ouvre en français et en anglais, prévient si OBS est absent,
      propose de fermer un OBS ouvert ; le plugin se charge après relance ; la désinstallation
      demande de fermer OBS s'il est ouvert et retire le dossier `texte-distant` ; une version plus ancienne s'installe par-dessus.
- [ ] Le plugin se charge (journal), le menu **Outils → Texte distant…** s'ouvre en français et
      en anglais selon la langue d'OBS.
- [ ] Réglages corrects → « Connecté » ; adresse fausse → « Déconnecté », puis « Connecté » dès
      que le serveur démarre.
- [ ] Jeton faux → « Refusé par le serveur » et un seul message ; **Nouveau jeton** dans le dock
      → refus de l'OBS connecté.
- [ ] Source **Texte distant** : la liste des champs est remplie ; le texte suit le dock en moins
      d'une seconde (correction manuelle, timer).
- [ ] Mise en forme (police, couleur, contour) conservée après redémarrage d'OBS.
- [ ] Serveur arrêté : les textes gardent leur valeur ; reconnexion seule au redémarrage.
- [ ] Ajout d'un slot dans le dock : la liste des champs de la source se met à jour
      (**Actualiser**).
- [ ] Dock ajouté dans OBS (Windows, Linux X11) ; sous Wayland, ouverture dans le navigateur.
- [ ] Fermeture d'OBS sans blocage, serveur joignable ou non.
