# Changelog

Toutes les modifications notables de ce projet sont documentées ici.

Le format suit [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet respecte
le [versionnement sémantique](https://semver.org/lang/fr/).

## [Unreleased]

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
