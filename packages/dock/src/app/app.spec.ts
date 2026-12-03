import { TestBed } from '@angular/core/testing';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [App] }).compileComponents();
  });

  afterEach(() => vi.restoreAllMocks());

  async function render(languages: string[]): Promise<HTMLElement> {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders the dock title', async () => {
    const compiled = await render(['fr-FR']);
    expect(compiled.querySelector('h1')?.textContent).toContain('Texte distant');
  });

  it('speaks the browser language', async () => {
    expect((await render(['fr-FR'])).querySelector('p')?.textContent).toContain('Dock de pilotage');
    expect((await render(['en-US'])).querySelector('p')?.textContent).toContain('Control dock');
    expect(document.documentElement.lang).toBe('en');
  });

  it('falls back to French for other languages', async () => {
    expect((await render(['de-DE'])).querySelector('p')?.textContent).toContain('Dock de pilotage');
  });
});
