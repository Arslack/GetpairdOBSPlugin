import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import {
  DEFAULT_FIELD_CONFIG,
  PROTOCOL_VERSION,
  type FieldDetail,
  type Station,
} from '@texte-distant/shared';
import { fakeSockets, socketAt, type FakeSocket } from '../../../testing/fake-socket';
import { Api } from '../../core/api';
import { Live } from '../../core/live';
import { Direct } from './direct';

const station: Station = {
  id: 'main',
  name: 'Stream',
  sourceId: 'src',
  slots: [
    {
      id: 'A',
      label: 'Feature',
      target: { kind: 'featured', n: 1 },
      onNewRound: 'keep',
      locked: false,
    },
  ],
  fields: { 'slot.A.p1.name': { defaultValue: 'TBD', override: 'Alice' } },
  templates: {},
};

const field = (id: string, slotId: string | null): FieldDetail => ({
  id,
  label: id,
  slotId,
  value: { text: 'Alice', origin: 'manual', updatedAt: '2026-01-01T00:00:00Z' },
  apiValue: 'Alicia',
  config: { ...DEFAULT_FIELD_CONFIG, mode: 'FORCED' },
});

describe('Direct', () => {
  let sockets: FakeSocket[];
  const apiMock = {
    fields: vi.fn(async () => [field('tournament.name', null), field('slot.A.p1.name', 'A')]),
    tables: vi.fn(async () => []),
    sources: vi.fn(async () => []),
    patchField: vi.fn(async () => station),
    resetValue: vi.fn(async () => station),
    setLocked: vi.fn(async () => station),
  };

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('td.language', 'fr');
    vi.clearAllMocks();
    const fake = fakeSockets();
    sockets = fake.sockets;
    TestBed.configureTestingModule({
      providers: [provideRouter([]), fake.provider, { provide: Api, useValue: apiMock }],
    });
  });

  async function render(): Promise<HTMLElement> {
    TestBed.inject(Live).start(); // done by the shell
    const fixture = TestBed.createComponent(Direct);
    await fixture.whenStable();
    // The first station is followed as soon as the list arrives.
    const socket = socketAt(sockets);
    socket.open();
    socket.receive({ type: 'welcome', serverVersion: '1', protocolVersion: PROTOCOL_VERSION });
    socket.receive({ type: 'stations', stations: [station] });
    await fixture.whenStable();
    await new Promise((done) => setTimeout(done, 10));
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('follows the first station and groups its fields', async () => {
    const page = await render();
    expect(apiMock.fields).toHaveBeenCalledWith('main');
    const tables = page.querySelectorAll('td-field-table');
    expect(tables).toHaveLength(2);
    expect(tables[1]?.textContent).toContain('slot.A.p1.name');
    expect(page.textContent).toContain('Slot A — Feature');
    // Reconnected to follow it.
    expect(sockets).toHaveLength(2);
    socketAt(sockets, 1).open();
    expect(socketAt(sockets, 1).sent[0]).toMatchObject({ type: 'hello', stationId: 'main' });
  });

  it('sends only the setting that changes', async () => {
    const page = await render();
    const select = page.querySelectorAll('td-field-table')[1]?.querySelector('select');
    if (!select) throw new Error('no mode select');
    expect(select.value).toBe('FORCED'); // the stored mode, not the first option
    select.value = 'API';
    select.dispatchEvent(new Event('change'));
    // Only the change: the server keeps the other settings of the field.
    expect(apiMock.patchField).toHaveBeenCalledWith('main', 'slot.A.p1.name', { mode: 'API' });
  });

  it('shows the site values as they come, without asking the fields again', async () => {
    const page = await render();
    const socket = socketAt(sockets, 1);
    socket.open();
    socket.receive({ type: 'welcome', serverVersion: '1', protocolVersion: PROTOCOL_VERSION });
    socket.receive({
      type: 'snapshot',
      stationId: 'main',
      values: {},
      apiValues: { 'slot.A.p1.name': 'Alice Live' },
    });
    socket.receive({ type: 'apiValues', stationId: 'main', values: { 'tournament.name': 'Open' } });
    await TestBed.inject(ApplicationRef).whenStable();
    const api = [...page.querySelectorAll('td.api')].map((td) => td.textContent?.trim());
    expect(api).toEqual(['Open', 'Alice Live']);
    expect(apiMock.fields).toHaveBeenCalledTimes(1);
  });

  it('offers ↺ only for a typed value, and puts a slot on air', async () => {
    const page = await render();
    const resets = [...page.querySelectorAll('button')].filter(
      (b) => b.textContent?.trim() === '↺',
    );
    expect(resets).toHaveLength(1);
    resets[0]?.click();
    expect(apiMock.resetValue).toHaveBeenCalledWith('main', 'slot.A.p1.name');

    const onAir = [...page.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('antenne'),
    );
    onAir?.click();
    expect(apiMock.setLocked).toHaveBeenCalledWith('main', 'A', true);
  });
});
