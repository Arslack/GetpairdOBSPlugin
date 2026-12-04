# Packaging

Livraison du serveur (PLAN.md §17) ; guide utilisateur : [`docs/INSTALL.md`](../docs/INSTALL.md),
architecture : [`docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md#8-livraison-du-serveur).

| Fichier                            | Rôle                                                                                                                 |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `build-server.js`                  | bundle esbuild, runtime Node embarqué (`release/server/app`), exécutable unique Node SEA (`release/server/portable`) |
| `windows/texte-distant.iss`        | installateur Windows (Inno Setup 6) à partir de `release/server/app`                                                 |
| `linux/build-deb.sh`               | paquet `release/texte-distant-server_X.Y.Z_amd64.deb`                                                                |
| `linux/texte-distant`              | commande `/usr/bin/texte-distant`                                                                                    |
| `linux/texte-distant.service`      | service systemd utilisateur (`systemctl --user enable --now texte-distant`)                                          |
| `linux/texte-distant-dock.desktop` | raccourci « Texte distant (dock) » du menu des applications                                                          |

```bash
pnpm build                          # le dock est nécessaire
node packaging/build-server.js      # sur le système visé : Windows ou Linux
packaging/linux/build-deb.sh        # Linux
```

```powershell
iscc /DAppVersion=X.Y.Z packaging\windows\texte-distant.iss   # Windows, Inno Setup 6
```

La CI (`.github/workflows/release.yml`) construit tout sur un tag `vX.Y.Z` et publie la Release ;
voir [`CONTRIBUTING.md`](../CONTRIBUTING.md#publier-une-version). Docker : en V2.
