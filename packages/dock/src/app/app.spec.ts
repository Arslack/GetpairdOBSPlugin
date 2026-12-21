import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { PROTOCOL_VERSION, type SessionInfo, type UserView } from '@texte-distant/shared';
import { fakeSockets, socketAt, type FakeSocket } from '../testing/fake-socket';
import { App } from './app';
import { routes } from './app.routes';

describe('App', () => {
  let sockets: FakeSocket[];

  /** Server answers: the account (`null`: open dock), an empty list otherwise. */
  function answerWith(user: UserView | null): void {
    const me: SessionInfo = { accounts: user !== null, user, role: user?.role ?? 'admin' };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => Response.json(url.endsWith('/api/me') ? me : [])),
    );
  }

  beforeEach(() => {
    localStorage.clear();
    // Pages ask the server for their data: an empty answer is enough here.
    answerWith(null);
    const fake = fakeSockets();
    sockets = fake.sockets;
    TestBed.configureTestingModule({ providers: [provideRouter(routes), fake.provider] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function render(languages: string[], url = '/settings'): Promise<HTMLElement> {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the pages and the connection state', async () => {
    const page = await render(['fr-FR']);
    expect(page.querySelector('.brand')?.textContent).toContain('Texte distant');
    expect([...page.querySelectorAll('nav a')].map((a) => a.textContent?.trim())).toEqual([
      'Direct',
      'Sources',
      'Postes',
      'Profils',
      'Utilisateurs',
      'Paramètres',
    ]);
    expect(page.querySelector('.banner')?.textContent).toContain('Serveur injoignable');

    socketAt(sockets, 0).open();
    socketAt(sockets, 0).receive({
      type: 'welcome',
      serverVersion: '1.0.0',
      protocolVersion: PROTOCOL_VERSION,
    });
    await TestBed.inject(Router).navigateByUrl('/profiles');
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).querySelector('.banner')).toBeNull();
  });

  it('shows an operator only the pages it may use', async () => {
    answerWith({ id: 'regie-1', name: 'Régie', role: 'operator' });
    const page = await render(['fr-FR']);
    expect([...page.querySelectorAll('nav a')].map((a) => a.textContent?.trim())).toEqual([
      'Direct',
      'Sources',
      'Profils',
      'Paramètres',
    ]);
    expect(page.textContent).toContain('Connecté : Régie (Opérateur).');
    expect(page.textContent).not.toContain('Port');

    await TestBed.inject(Router).navigateByUrl('/users');
    expect(TestBed.inject(Router).url).toBe('/direct');
  });

  it('leaves the administrator pages when the role is taken away', async () => {
    answerWith({ id: 'alice-1', name: 'Alice', role: 'admin' });
    await render(['fr-FR'], '/users');
    expect(TestBed.inject(Router).url).toBe('/users');

    const socket = socketAt(sockets, 0);
    socket.open();
    socket.receive({ type: 'welcome', serverVersion: '1.0.0', protocolVersion: PROTOCOL_VERSION });
    const user = { id: 'alice-1', name: 'Alice', role: 'operator' } as const;
    socket.receive({ type: 'account', account: { accounts: true, user, role: 'operator' } });
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/direct'));
  });

  it('speaks the browser language', async () => {
    expect((await render(['en-US'])).querySelector('nav')?.textContent).toContain('Stations');
    expect(document.documentElement.lang).toBe('en');
  });

  it('falls back to French for other languages', async () => {
    expect((await render(['de-DE'])).querySelector('nav')?.textContent).toContain('Postes');
  });

  it('offers a newer release until it is ignored', async () => {
    const release = { version: '1.3.0', url: 'https://github.com/x/releases/tag/v1.3.0' };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        Response.json(
          url.endsWith('/api/version')
            ? { version: '1.2.0', protocolVersion: PROTOCOL_VERSION, update: release }
            : url.endsWith('/api/me')
              ? { accounts: false, user: null }
              : [],
        ),
      ),
    );
    const fixture = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl('/settings');
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('.update')?.textContent).toContain('1.3.0');
    expect(page.querySelector('.update a')?.getAttribute('href')).toBe(release.url);

    page.querySelector<HTMLButtonElement>('.update button')?.click();
    await fixture.whenStable();
    expect(page.querySelector('.update')).toBeNull();
    expect(localStorage.getItem('td.ignoredUpdate')).toBe('1.3.0');
  });

  it('shows only the form on the login page', async () => {
    const page = await render(['fr-FR'], '/login');
    expect(page.querySelector('nav')).toBeNull();
    expect(page.querySelector('td-login input[type=password]')).not.toBeNull();
  });
});
