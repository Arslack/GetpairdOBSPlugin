import { SECRET_MASK } from '@texte-distant/shared';
import { sourcePatch, type SourceDraft } from './sources';

describe('sourcePatch', () => {
  const initial: SourceDraft = {
    id: 'src',
    name: 'Grand Prix',
    enabled: true,
    mode: 'live',
    url: 'https://example.com/overlay/x/data',
    cookie: SECRET_MASK,
    replayFile: '',
    activeIntervalMs: 500,
    idleIntervalMs: 5000,
    profileId: 'auto',
  };

  it('sends nothing for an unchanged form', () => {
    expect(sourcePatch(initial, { ...initial })).toEqual({});
  });

  it('sends only the settings changed in the form', () => {
    expect(sourcePatch(initial, { ...initial, name: 'GP', idleIntervalMs: 9000 })).toEqual({
      name: 'GP',
      polling: { idleIntervalMs: 9000 },
    });
    expect(sourcePatch(initial, { ...initial, cookie: 'new', enabled: false })).toEqual({
      enabled: false,
      config: { cookie: 'new' },
    });
    expect(
      sourcePatch(initial, { ...initial, mode: 'replay', replayFile: 'round-3.json' }),
    ).toEqual({ config: { mode: 'replay', replayFile: 'round-3.json' } });
  });
});
