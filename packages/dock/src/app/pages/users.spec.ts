import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { SessionInfo, UserView } from '@texte-distant/shared';
import { fakeSockets } from '../../testing/fake-socket';
import { Notices } from '../core/notices';
import { Session } from '../core/session';
import { Users } from './users';

const bob: UserView = { id: 'bob-1', name: 'Bob', role: 'operator' };

describe('Users', () => {
  let me: SessionInfo;
  let requests: { method: string; url: string; body: unknown }[];

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['fr-FR']);
    me = { accounts: false, user: null, role: 'admin' };
    requests = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit = {}) => {
        const method = init.method ?? 'GET';
        const body: unknown = init.body === undefined ? undefined : JSON.parse(String(init.body));
        requests.push({ method, url, body });
        if (url.endsWith('/api/me')) return Response.json(me);
        if (url.endsWith('/api/setup')) {
          const user: UserView = { id: 'alice-1', name: 'Alice', role: 'admin' };
          me = { accounts: true, user, role: 'admin' };
          return Response.json({ token: 'new-session', user }, { status: 201 });
        }
        if (method === 'PUT') return Response.json(bob);
        return Response.json(me.accounts ? [me.user, bob] : []);
      }),
    );
    TestBed.configureTestingModule({ providers: [provideRouter([]), fakeSockets().provider] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function render(): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(Users);
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  function type(page: HTMLElement, name: string, value: string): void {
    const input = page.querySelector<HTMLInputElement>(`input[name=${name}]`);
    if (input === null) throw new Error(`no input ${name}`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  it('creates the first administrator of an open dock and keeps its session', async () => {
    const page = await render();
    expect(page.textContent).toContain('Créer le premier administrateur');
    type(page, 'name', 'Alice');
    type(page, 'password', 'secret12');
    page.querySelector('form')?.dispatchEvent(new Event('submit'));
    await vi.waitFor(() => expect(TestBed.inject(Session).token()).toBe('new-session'));
    expect(requests.find((r) => r.url.endsWith('/api/setup'))?.body).toEqual({
      name: 'Alice',
      password: 'secret12',
    });
  });

  it('lists the accounts once they exist', async () => {
    me = {
      accounts: true,
      user: { id: 'alice-1', name: 'Alice', role: 'admin' },
      role: 'admin',
    };
    const page = await render();
    await vi.waitFor(() => expect(page.textContent).toContain('Alice'));
    expect(page.textContent).toContain('Ajouter un compte');
    expect(page.textContent).toContain('(vous)');
  });

  it('gives another account a new password typed twice, never in clear', async () => {
    me = {
      accounts: true,
      user: { id: 'alice-1', name: 'Alice', role: 'admin' },
      role: 'admin',
    };
    const page = await render();
    await vi.waitFor(() => expect(page.textContent).toContain('Bob'));
    const reset = [...page.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Nouveau mot de passe'),
    );
    reset?.click();
    await vi.waitFor(() => expect(page.querySelector('input[name=reset]')).not.toBeNull());
    expect(page.querySelector('input[name=reset]')?.getAttribute('type')).toBe('password');
    type(page, 'reset', 'nouveau12');
    type(page, 'confirm', 'nouveau13');
    page.querySelector('input[name=reset]')?.closest('form')?.dispatchEvent(new Event('submit'));
    await vi.waitFor(() =>
      expect(
        TestBed.inject(Notices)
          .list()
          .map((n) => n.text),
      ).toContain('Les deux mots de passe diffèrent.'),
    );
    expect(requests.some((r) => r.method === 'PUT')).toBe(false);

    type(page, 'confirm', 'nouveau12');
    page.querySelector('input[name=reset]')?.closest('form')?.dispatchEvent(new Event('submit'));
    await vi.waitFor(() =>
      expect(requests.find((r) => r.method === 'PUT')).toMatchObject({
        url: expect.stringContaining('/api/users/bob-1') as unknown,
        body: { password: 'nouveau12' },
      }),
    );
  });
});
