import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { PROTOCOL_VERSION } from '@texte-distant/shared';
import { fakeSockets, socketAt, type FakeSocket } from '../testing/fake-socket';
import { App } from './app';
import { routes } from './app.routes';

describe('App', () => {
  let sockets: FakeSocket[];

  beforeEach(() => {
    localStorage.clear();
    // Pages ask the server for their data: an empty answer is enough here.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json([])),
    );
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

  it('speaks the browser language', async () => {
    expect((await render(['en-US'])).querySelector('nav')?.textContent).toContain('Stations');
    expect(document.documentElement.lang).toBe('en');
  });

  it('falls back to French for other languages', async () => {
    expect((await render(['de-DE'])).querySelector('nav')?.textContent).toContain('Postes');
  });

  it('shows only the form on the login page', async () => {
    const page = await render(['fr-FR'], '/login');
    expect(page.querySelector('nav')).toBeNull();
    expect(page.querySelector('td-login input[type=password]')).not.toBeNull();
  });
});
