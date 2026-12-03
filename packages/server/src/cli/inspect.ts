/**
 * Developer tool: fetches a getpaird overlay (or replays a saved JSON) once and prints what
 * the server understands of it.
 *
 *   pnpm --filter @texte-distant/server inspect <https://getpaird.io/overlay/<token>/data | file.json>
 *
 * The session cookie, if needed, is read from the GETPAIRD_COOKIE environment variable so that
 * it never ends up in the shell history.
 */
import {
  FEATURED_SLOTS,
  msg,
  type MatchPlayer,
  type TournamentSnapshot,
} from '@texte-distant/shared';
import { initLanguage } from '../language.js';
import { createDefaultRegistry } from '../providers/registry.js';
import { ProviderError } from '../providers/types.js';
import { featuredPairings, getpairdConfigFromTarget } from './common.js';

function player(p: MatchPlayer | null): string {
  if (p === null) return '(bye)';
  const counters = Object.entries(p.counters)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(' ');
  return `${p.name}${p.score === null ? '' : ` [${p.score}]`}${counters ? ` {${counters}}` : ''}`;
}

function print(s: TournamentSnapshot): void {
  const { tournament: t, round: r } = s;
  const text = msg.inspect;
  console.log(text.tournament(t.name, t.game, t.format, t.status));
  console.log(
    text.round(r.label || '—', r.status || '—', r.timerEndsAt ?? '—') +
      (r.timerPausedRemainingSec === null ? '' : text.paused(r.timerPausedRemainingSec)),
  );
  const featured = featuredPairings(s);
  for (const slot of FEATURED_SLOTS) {
    const pairing = featured.find((f) => f.slot === slot)?.pairing;
    console.log(
      text.slot(
        slot,
        pairing
          ? `${text.table(pairing.table ?? '?')} — ${player(pairing.p1)} vs ${player(pairing.p2)}`
          : '—',
      ),
    );
  }
  console.log(text.tables(s.pairings.length));
  for (const p of s.pairings) {
    console.log(
      `  ${(p.table ?? '?').padStart(4)}  ${player(p.p1)}  vs  ${player(p.p2)}  (${p.status})`,
    );
  }
  console.log(text.standings(s.standings.length));
  for (const st of s.standings.slice(0, 8)) {
    console.log(
      `  ${String(st.rank).padStart(3)}. ${st.name}  ${st.record}  (${st.matchPoints ?? '?'} pts)`,
    );
  }
}

async function main(): Promise<number> {
  initLanguage();
  const target = process.argv[2];
  if (target === undefined) {
    console.error(msg.inspect.usage);
    return 2;
  }
  const config = getpairdConfigFromTarget(target);
  const provider = createDefaultRegistry().get('getpaird');
  if (provider === undefined) throw new Error('getpaird provider is not registered');
  try {
    const started = performance.now();
    const snapshot = await provider.create(config).fetch(new AbortController().signal);
    print(snapshot);
    console.log(msg.inspect.elapsed(Math.round(performance.now() - started)));
    return 0;
  } catch (error) {
    if (error instanceof ProviderError) {
      console.error(msg.inspect.error(error.code, error.message));
      return 1;
    }
    throw error;
  }
}

process.exitCode = await main();
