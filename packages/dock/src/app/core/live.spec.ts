import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { PROTOCOL_VERSION, type FieldValue } from '@texte-distant/shared';
import { fakeSockets, socketAt, type FakeSocket } from '../../testing/fake-socket';
import { Live, RECONNECT_DELAYS_MS } from './live';
import { Session } from './session';

const value = (text: string): FieldValue => ({
  text,
  origin: 'api',
  updatedAt: '2026-01-01T00:00:00Z',
});

describe('Live', () => {
  let sockets: FakeSocket[];
  let live: Live;

  beforeEach(() => {
    localStorage.clear();
    const fake = fakeSockets();
    sockets = fake.sockets;
    TestBed.configureTestingModule({ providers: [provideRouter([]), fake.provider] });
    live = TestBed.inject(Live);
  });

  afterEach(() => vi.useRealTimers());

  function connect(): FakeSocket {
    const socket = socketAt(sockets);
    socket.open();
    socket.receive({ type: 'welcome', serverVersion: '1.0.0', protocolVersion: PROTOCOL_VERSION });
    return socket;
  }

  it('says hello as a dock, next to the page', () => {
    TestBed.inject(Session).set('session-1');
    live.watch('main');
    live.start();
    const socket = connect();
    expect(socket.url).toMatch(/^ws:\/\/.*\/ws$/);
    expect(socket.sent[0]).toEqual({
      type: 'hello',
      role: 'dock',
      protocolVersion: PROTOCOL_VERSION,
      stationId: 'main',
      token: 'session-1',
    });
    expect(live.connected()).toBe(true);
    socket.receive({ type: 'ping' });
    expect(socket.sent.at(-1)).toEqual({ type: 'pong' });
  });

  it('keeps the state of the watched station', () => {
    live.watch('main');
    live.start();
    const socket = connect();
    socket.receive({
      type: 'snapshot',
      stationId: 'main',
      values: { 'tournament.name': value('Open') },
      prompts: [{ kind: 'newRound', slotId: 'A' }],
      slots: [],
      apiValues: { 'tournament.name': 'Open' },
    });
    socket.receive({ type: 'apiValues', stationId: 'main', values: { 'round.number': '3' } });
    socket.receive({ type: 'values', stationId: 'main', values: { 'round.number': value('3') } });
    socket.receive({ type: 'values', stationId: 'other', values: { 'round.number': value('9') } });
    socket.receive({
      type: 'promptClosed',
      stationId: 'main',
      prompt: { kind: 'newRound', slotId: 'A' },
    });
    socket.receive({
      type: 'prompt',
      stationId: 'main',
      prompt: { kind: 'requiredField', fieldId: 'x' },
    });
    socket.receive({
      type: 'prompt',
      stationId: 'main',
      prompt: { kind: 'requiredField', fieldId: 'x' },
    });

    expect(live.values()).toEqual({ 'tournament.name': value('Open'), 'round.number': value('3') });
    expect(live.prompts()).toEqual([{ kind: 'requiredField', fieldId: 'x' }]);
    expect(live.apiValues()).toEqual({ 'tournament.name': 'Open', 'round.number': '3' });
  });

  it('follows Source states and station lists', () => {
    live.start();
    const socket = connect();
    socket.receive({ type: 'stations', stations: [] });
    const state = {
      status: 'OK' as const,
      needsLogin: false,
      lastSuccessAt: null,
      lastError: null,
      latencyMs: 10,
      consecutiveFailures: 0,
    };
    socket.receive({ type: 'sourceStatus', sourceId: 's1', state });
    expect(live.sourceStates()).toEqual({ s1: state });
  });

  it('reconnects after a drop, waiting longer each time', () => {
    const [first = 0, second = 0] = RECONNECT_DELAYS_MS;
    vi.useFakeTimers();
    live.start();
    socketAt(sockets, 0).drop();
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(first);
    expect(sockets).toHaveLength(2);
    socketAt(sockets, 1).drop();
    vi.advanceTimersByTime(first);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(second - first);
    expect(sockets).toHaveLength(3);
  });

  it('watching another station starts a new connection', () => {
    live.start();
    connect();
    live.watch('main');
    expect(socketAt(sockets, 0).closed).toBe(true);
    expect(sockets).toHaveLength(2);
    expect(live.connected()).toBe(false);
  });

  it('stops on a refused session and asks for the password', () => {
    vi.useFakeTimers();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    TestBed.inject(Session).set('old');
    live.start();
    const socket = socketAt(sockets, 0);
    socket.open();
    socket.receive({ type: 'error', code: 'AUTH_FAILED', message: 'refused' });
    socket.drop();
    vi.advanceTimersByTime(60_000);

    expect(sockets).toHaveLength(1);
    expect(live.failure()).toEqual({ code: 'AUTH_FAILED', message: 'refused' });
    expect(TestBed.inject(Session).token()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login']);
  });

  it('reconnects with a new session as soon as it is set', () => {
    const session = TestBed.inject(Session);
    live.start();
    connect();
    session.set('new');
    TestBed.tick();
    expect(sockets).toHaveLength(2);
    socketAt(sockets, 1).open();
    expect(socketAt(sockets, 1).sent[0]).toMatchObject({ token: 'new' });
  });

  it('keeps the rights the server sends', () => {
    live.start();
    const socket = connect();
    const account = { accounts: true, user: null, role: 'admin' } as const;
    socket.receive({ type: 'account', account });
    expect(live.account()).toEqual(account);
  });

  it('waits for the new session once accounts are created', () => {
    vi.useFakeTimers();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const session = TestBed.inject(Session);
    live.start();
    const socket = connect();
    socket.receive({ type: 'error', code: 'AUTH_REQUIRED', message: 'log in' });
    socket.drop();
    expect(live.failure()).toBeNull();
    expect(navigate).not.toHaveBeenCalled();

    session.set('first-admin');
    TestBed.tick();
    expect(sockets).toHaveLength(2);
    socketAt(sockets, 1).open();
    expect(socketAt(sockets, 1).sent[0]).toMatchObject({ token: 'first-admin' });
  });

  it('carries on without a station that was removed', () => {
    live.watch('gone');
    live.start();
    socketAt(sockets, 0).open();
    socketAt(sockets, 0).receive({ type: 'error', code: 'STATION_NOT_FOUND', message: 'gone' });
    expect(live.stationId()).toBeNull();
    expect(sockets).toHaveLength(2);
    expect(socketAt(sockets, 1).sent).toEqual([]);
    socketAt(sockets, 1).open();
    expect(socketAt(sockets, 1).sent[0]).not.toHaveProperty('stationId');
  });
});
