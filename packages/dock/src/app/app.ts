import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { PROTOCOL_VERSION } from '@texte-distant/shared';

@Component({
  selector: 'td-root',
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <h1>Texte distant</h1>
      <p>Dock de pilotage — protocole v{{ protocolVersion }}</p>
      <router-outlet />
    </main>
  `,
  styles: `
    main {
      padding: 1rem;
    }
  `,
})
export class App {
  protected readonly protocolVersion = PROTOCOL_VERSION;
}
