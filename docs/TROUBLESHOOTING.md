# Dépannage, réseau et FAQ

🇬🇧 [English version](en/TROUBLESHOOTING.md)

## Sommaire

1. [Indicateurs et messages](#1-indicateurs-et-messages)
2. [Réseau et pare-feu](#2-réseau-et-pare-feu)
3. [Questions fréquentes](#3-questions-fréquentes)

## 1. Indicateurs et messages

### Dock

| Situation                               | Que faire                                                                                                                                             |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bandeau « Serveur injoignable »         | Vérifier que le serveur tourne ; le dock se reconnecte tout seul (1 s, 2 s, 5 s puis toutes les 10 s)                                                 |
| Bandeau « Reconnexion nécessaire »      | Cliquer **Se connecter** : une fenêtre Chrome (ou Edge) s'ouvre sur le PC du serveur, s'y connecter à getpaird ; le résultat s'affiche en bas du dock |
| Source **Instable** ou **En panne**     | **Tester la connexion** dans Sources ; vérifier l'URL. Pendant la panne, les champs suivent leur règle **Si absente** et le timer continue de tourner |
| « Cible absente de la ronde »           | La table suivie n'existe pas dans la ronde : choisir une autre **Cible**                                                                              |
| Le dock demande un nom                  | Compte créé par un administrateur (page **Utilisateurs**) ; mot de passe oublié : voir les questions fréquentes                                       |
| Page « Dock introuvable »               | Depuis les sources : lancer `pnpm build` puis recharger ; serveur installé : réinstaller (dossier `dock` manquant)                                    |
| Bandeau « Nouvelle version »            | **Télécharger** puis installer par-dessus l'ancienne version, plugin OBS compris (voir [`INSTALL.md`](INSTALL.md#4-mises-à-jour))                     |
| OBS : « Refusé par le serveur »         | Jeton faux ou remplacé : recopier l'identifiant et le jeton du poste dans **Outils → Texte distant…** (**Nouveau jeton** si le jeton est perdu)       |
| « Action réservée aux administrateurs » | Session d'un opérateur : demander à un administrateur                                                                                                 |
| OBS : liste des champs vide             | Vérifier l'état dans **Outils → Texte distant…**, puis **Actualiser la liste des champs** dans la source                                              |

### Plugin OBS

L'état de la connexion est affiché dans **Outils → Texte distant…** (Non configuré, Connexion…,
Connecté, Déconnecté, Refusé par le serveur) : voir [`PLUGIN.md`](PLUGIN.md#2-connexion-au-serveur).
Le journal d'OBS (**Aide → Fichiers journaux**) contient les lignes `[texte-distant]` ; le jeton
n'y est jamais écrit.

### Console du serveur

| Message                                                 | Que faire                                                                                                                                                  |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Le port 8787 est déjà utilisé »                       | Un autre serveur Texte distant tourne déjà (raccourci de démarrage, service) : le fermer, ou choisir un autre port ([`INSTALL.md`](INSTALL.md#3-réglages)) |
| « Port invalide dans TEXTE_DISTANT_PORT »               | Corriger `server.env` ou la variable : nombre entre 1 et 65535                                                                                             |
| « Attention : aucun compte pour le dock… »              | Serveur ouvert au réseau sans compte : créer le premier administrateur (page **Utilisateurs** du dock)                                                     |
| « Comptes du dock illisibles »                          | `users.json` abîmé : le réparer, ou le supprimer puis recréer les comptes (le serveur refuse de démarrer pour ne pas ouvrir le dock)                       |
| « Nom de serveur refusé »                               | Ouvrir le dock par l'adresse IP du serveur, ou ajouter ce nom à `TEXTE_DISTANT_ALLOWED_HOSTS`                                                              |
| « Fichier de données illisible »                        | Fichier abîmé ou modifié à la main dans le dossier de données : le corriger, ou le retirer pour repartir de zéro                                           |
| « … vient d'une version plus récente de Texte distant » | Retour à une version plus ancienne : remettre la copie nommée par le message ([`INSTALL.md`](INSTALL.md#revenir-à-une-version-précédente))                 |
| Page d'erreur du navigateur (raccourci du dock)         | Serveur arrêté : lancer **Texte distant (serveur)** (ou `systemctl --user start texte-distant`), puis recharger la page                                    |

## 2. Réseau et pare-feu

- **Tout sur le même PC** (serveur, OBS, dock) : rien à ouvrir, le serveur écoute sur
  `127.0.0.1` (ce PC seulement).
- **OBS ou le dock sur d'autres PC** : dans `server.env`, `TEXTE_DISTANT_HOST=0.0.0.0`, des comptes du dock
  (voir [`INSTALL.md`](INSTALL.md#3-réglages)), puis
  ouvrir le port du serveur (8787 par défaut) **sur le PC du serveur seulement** ; les PC d'OBS
  n'ont rien à ouvrir, ils se connectent au serveur.
  - Windows : au premier démarrage, Windows demande d'autoriser Node.js (serveur installé) ou
    `texte-distant.exe` (version portable) : accepter pour les **réseaux privés**. Sinon, dans PowerShell en administrateur :
    `New-NetFirewallRule -DisplayName "Texte distant" -Direction Inbound -Protocol TCP -LocalPort 8787 -Action Allow -Profile Private`
  - Ubuntu (si `ufw` est actif) : `sudo ufw allow 8787/tcp`
- Les autres PC utilisent l'**adresse IP** du serveur (`http://192.168.1.20:8787`). Un nom
  (`http://pc-obs:8787`) doit être ajouté à `TEXTE_DISTANT_ALLOWED_HOSTS` : le serveur refuse
  les noms inconnus pour se protéger des pages web malveillantes.
- Le réseau du lieu doit laisser passer les connexions entre PC (certains Wi-Fi « invités » les
  bloquent) ; un câble ou un petit routeur dédié à la régie est plus sûr.
- Ne jamais exposer le serveur sur Internet en V1 : le mode en ligne (HTTPS, comptes) arrive en
  V2.

## 3. Questions fréquentes

**Pourquoi le cookie getpaird doit-il rester privé ?** Il permet d'agir sur getpaird en votre nom.
Le serveur le garde chiffré dans `secrets.json` (clé `secret.key`, dans le dossier de données),
ne le renvoie jamais au dock (`••••`) et ne l'écrit jamais dans la console. Ne partagez ni ce
dossier ni le cookie ; le bouton **Se connecter** évite de le copier à la main
([`SOURCES.md`](SOURCES.md)).

**Deux personnes modifient le dock en même temps : que se passe-t-il ?** Le serveur applique les
modifications une par une, dans leur ordre d'arrivée. Les postes, slots et champs se mettent à
jour en direct dans tous les docks ouverts ; la page **Sources** montre les changements d'une
autre personne après un rechargement.
Deux modifications de réglages différents sont gardées toutes les deux (chaque réglage de champ,
valeur saisie ou verrou ne change que ce qu'il touche). Pour un même réglage, la dernière
enregistrée l'emporte, sans avertissement. Les formulaires **Modifier** d'une Source ou d'un
slot n'envoient que ce qui a été changé dans le formulaire : un formulaire resté ouvert ne remet
pas les anciennes valeurs des autres réglages. Se répartir les rôles (une personne aux Sources et
Postes, les autres au Direct) évite de modifier le même réglage à deux. Les profils de
jeu sont en lecture seule dans le dock ; la langue du dock est propre à chaque navigateur.

**Mot de passe du dock oublié ?** Un administrateur en donne un nouveau dans la page
**Utilisateurs**. Si plus aucun administrateur ne peut se connecter : arrêter le serveur, lancer
`texte-distant --set-password <nom>` dans un terminal (voir [`INSTALL.md`](INSTALL.md#3-réglages)),
saisir le nouveau mot de passe, puis relancer le serveur. Un nom inconnu crée un nouvel
administrateur.

**Plusieurs OBS ?** Un poste par OBS (ou par scène qui affiche ses propres matchs), chacun avec
son jeton ; tous peuvent suivre la même Source.

**Où sont mes données, comment les sauvegarder ?** Dans le dossier de données affiché au démarrage
du serveur ([`INSTALL.md`](INSTALL.md#3-réglages)). Le copier serveur arrêté ; garder `secret.key`
avec `secrets.json`, sinon cookies et jetons sont à ressaisir ; `users.json` garde les comptes du
dock.

**Le timer continue-t-il si getpaird ne répond plus ?** Oui : il est recalculé chaque seconde par
le serveur. Les autres champs suivent leur règle **Si absente** ([`FIELDS.md`](FIELDS.md)).

**La source « Texte distant » n'apparaît pas dans OBS.** Vérifier la version d'OBS (31.1 ou plus
récente), que le journal contient `[texte-distant] plugin loaded`, et sous Linux qu'OBS n'est pas
le Flatpak ([`PLUGIN.md`](PLUGIN.md#1-installation)).

**Le dock « Texte distant » n'apparaît pas dans OBS.** Vérifier que **Afficher le dock du serveur
dans OBS** est coché dans **Outils → Texte distant…** et regarder le menu **Docks**. Avec le
plugin 0.9.0, le dock peut manquer quand le navigateur intégré d'OBS démarre après le plugin (le
journal contient `OBS browser panel not available: no dock`) : installer le plugin 0.9.1 ou plus
récent, ou en attendant ajouter le dock à la main (**Docks → Docks de navigateur
personnalisés…**, adresse `http://127.0.0.1:8787/dock/`).

**Changer de port, mettre à jour, revenir en arrière ?** Voir [`INSTALL.md`](INSTALL.md) (§3, §4).

**Je viens du script `getpaird_to_txt.ps1`.** Voir [`MIGRATION.md`](MIGRATION.md).
