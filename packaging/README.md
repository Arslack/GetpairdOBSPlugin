# Packaging

Livraison du serveur (PLAN.md §17) ; guide utilisateur : [`docs/INSTALL.md`](../docs/INSTALL.md),
architecture : [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md#8-livraison-du-serveur).

| Fichier                                | Rôle                                                                                                                 |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `build-server.js`                      | bundle esbuild, runtime Node embarqué (`release/server/app`), exécutable unique Node SEA (`release/server/portable`) |
| `windows/texte-distant.iss`            | installateur Windows (Inno Setup 6) à partir de `release/server/app`                                                 |
| `windows/texte-distant-obs-plugin.iss` | installateur Windows du plugin OBS (Inno Setup 6, droits administrateur) à partir de `obs-plugin/release`            |
| `windows/build-installer.ps1`          | compile un installateur Inno Setup (installe Inno Setup si besoin), utilisé par la CI                                |
| `linux/build-deb.sh`                   | paquet `release/texte-distant-server_X.Y.Z_amd64.deb`                                                                |
| `linux/texte-distant`                  | commande `/usr/bin/texte-distant`                                                                                    |
| `linux/texte-distant.service`          | service systemd utilisateur (`systemctl --user enable --now texte-distant`)                                          |
| `linux/texte-distant-dock.desktop`     | raccourci « Texte distant (dock) » du menu des applications                                                          |

```bash
pnpm build                          # le dock est nécessaire
node packaging/build-server.js      # sur le système visé : Windows ou Linux
packaging/linux/build-deb.sh        # Linux
```

```powershell
iscc /DAppVersion=X.Y.Z packaging\windows\texte-distant.iss              # serveur, Windows, Inno Setup 6
iscc /DAppVersion=X.Y.Z packaging\windows\texte-distant-obs-plugin.iss   # plugin, après le build (obs-plugin/release)
```

La CI construit l'installateur du plugin à chaque build Windows (`obs-plugin.yml`) ; sur un tag
`vX.Y.Z`, `.github/workflows/release.yml` construit tout et publie la Release ;
voir [`CONTRIBUTING.md`](../CONTRIBUTING.md#publier-une-version). Docker : en V2.
