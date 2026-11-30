# Script historique

`getpaird_to_txt.ps1` est le script PowerShell utilisé avant ce projet : il interroge l'API overlay
de getpaird et écrit chaque valeur dans un fichier `.txt` lu par OBS.

Il est conservé **uniquement comme référence de comportement** pour le provider getpaird
(PLAN.md §6) et pour la sortie `.txt` compatible (PLAN.md §14). Il n'est pas maintenu :
le serveur « Texte distant » le remplace.

Le fichier de configuration `.ini` du script (URL d'overlay, cookie) n'est **jamais** commité.
