import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Account } from '../core/account';
import { Api, ApiFailure } from '../core/api';
import { I18n } from '../core/i18n';
import { Live } from '../core/live';
import { Session } from '../core/session';

/** Login with a dock account, asked when the server refuses the dock (PLAN.md §20 M10). */
@Component({
  selector: 'td-login',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="card form login" (ngSubmit)="submit()">
      <h1>{{ t().login.title }}</h1>
      <p class="hint">{{ t().login.help }}</p>
      <label>
        {{ t().login.name }}
        <input name="name" autocomplete="username" required [(ngModel)]="name" />
      </label>
      <label>
        {{ t().login.password }}
        <input
          type="password"
          name="password"
          autocomplete="current-password"
          required
          [(ngModel)]="password"
        />
      </label>
      @if (error(); as error) {
        <p class="tone-error">{{ error }}</p>
      }
      <button class="primary" type="submit" [disabled]="busy()">{{ t().login.submit }}</button>
    </form>
  `,
  styles: `
    .login {
      max-width: 24rem;
      margin: 3rem auto;
    }
  `,
})
export class Login {
  protected readonly t = inject(I18n).t;
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly live = inject(Live);
  private readonly router = inject(Router);
  private readonly account = inject(Account);
  protected name = '';
  protected password = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const { token } = await this.api.login(this.name, this.password);
      this.session.set(token);
      this.enter();
    } catch (error) {
      if (error instanceof ApiFailure && error.code === 'NO_ACCOUNTS') {
        this.session.set(null); // the dock is open: nothing to ask
        this.enter();
      } else {
        this.error.set(error instanceof Error ? error.message : String(error));
      }
    } finally {
      this.busy.set(false);
    }
  }

  private enter(): void {
    this.password = '';
    void this.account.refresh();
    this.live.reconnect();
    void this.router.navigate(['/direct']);
  }
}
