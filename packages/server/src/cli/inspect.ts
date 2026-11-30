/**
 * Developer tool: fetches a getpaird overlay (or replays a saved JSON) once and prints what
 * the server understands of it.
 *
 *   pnpm --filter @texte-distant/server inspect <https://getpaird.io/overlay/<token>/data | file.json>
 *
 * The session cookie, if needed, is read from the GETPAIRD_COOKIE environment variable so that
 * it never ends up in the shell history.
 */
import { resolve } from 'node:path';
import { FEATURED_SLOTS, type MatchPlayer, type TournamentSnapshot } from '@texte-distant/shared';
import { createDefaultRegistry } from '../providers/registry.js';
import { ProviderError } from '../providers/types.js';

function player(p: MatchPlayer | null): string {
  if (p === null) return '(bye)';
  const counters = Object.entries(p.counters)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(' ');
  return `${p.name}${p.score === null ? '' : ` [${p.score}]`}${counters ? ` {${counters}}` : ''}`;
}

function print(s: TournamentSnapshot): void {
  const { tournament: t, round: r } = s;
  console.log(`Tournoi   : ${t.name} — ${t.game} / ${t.format} (${t.status})`);
  console.log(
    `Ronde     : ${r.label || '—'} (${r.status || '—'}) fin ${r.timerEndsAt ?? '—'}` +
      (r.timerPausedRemainingSec === null ? '' : `, en pause : ${r.timerPausedRemainingSec} s`),
  );
  for (const slot of FEATURED_SLOTS) {
    const pairing = s.pairings.find((p) => p.id === s.featured[slot]);
    console.log(
      `Slot ${slot}    : ${pairing ? `table ${pairing.table ?? '?'} — ${player(pairing.p1)} vs ${player(pairing.p2)}` : '—'}`,
    );
  }
  console.log(`Tables    : ${s.pairings.length}`);
  for (const p of s.pairings) {
    console.log(
      `  ${(p.table ?? '?').padStart(4)}  ${player(p.p1)}  vs  ${player(p.p2)}  (${p.status})`,
    );
  }
  console.log(`Classement: ${s.standings.length} joueurs`);
  for (const st of s.standings.slice(0, 8)) {
    console.log(
      `  ${String(st.rank).padStart(3)}. ${st.name}  ${st.record}  (${st.matchPoints ?? '?'} pts)`,
    );
  }
}

async function main(): Promise<number> {
  const target = process.argv[2];
  if (target === undefined) {
    console.error("Usage : inspect <URL « data » de l'overlay | fichier.json>");
    return 2;
  }
  const isUrl = /^https?:\/\//i.test(target);
  const config = isUrl
    ? { mode: 'live', url: target, cookie: process.env['GETPAIRD_COOKIE'] ?? '' }
    : { mode: 'replay', replayFile: resolve(process.env['INIT_CWD'] ?? process.cwd(), target) };
  const provider = createDefaultRegistry().get('getpaird');
  if (provider === undefined) throw new Error('getpaird provider is not registered');
  try {
    const started = performance.now();
    const snapshot = await provider.create(config).fetch(new AbortController().signal);
    print(snapshot);
    console.log(`(lu en ${Math.round(performance.now() - started)} ms)`);
    return 0;
  } catch (error) {
    if (error instanceof ProviderError) {
      console.error(`Erreur ${error.code} : ${error.message}`);
      return 1;
    }
    throw error;
  }
}

process.exitCode = await main();
