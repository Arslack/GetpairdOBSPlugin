# Script historique

- `getpaird_to_txt.ps1` : script PowerShell utilisé avant ce projet. Il interroge l'API overlay
  de getpaird et écrit chaque valeur dans un fichier `.txt` lu par OBS.
- `getpaird_to_txt.md` : sa documentation d'origine.

Ils sont conservés **uniquement comme référence de comportement** pour le provider getpaird
(PLAN.md §6). Ils ne sont pas maintenus : le serveur « Texte distant » et son plugin OBS les
remplacent (la sortie `.txt` compatible, PLAN.md §14, a été abandonnée). Passer du script à Texte
distant : [`docs/MIGRATION.md`](../docs/MIGRATION.md).

L'URL d'overlay du `.ini` par défaut a été remplacée par `https://getpaird.io/overlay/<token>/data`.
Le fichier de configuration `.ini` du script (URL d'overlay, cookie) n'est **jamais** commité.
