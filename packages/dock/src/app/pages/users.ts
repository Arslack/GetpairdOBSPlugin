import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  type OnInit,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  PASSWORD_MIN_LENGTH,
  USER_ROLES,
  type UserRole,
  type UserView,
} from '@texte-distant/shared';
import { Account } from '../core/account';
import { Api } from '../core/api';
import { I18n } from '../core/i18n';
import { Live } from '../core/live';
import { Notices } from '../core/notices';
import { Session } from '../core/session';

/** Account being added. */
interface UserDraft {
  name: string;
  role: UserRole;
  password: string;
}

const emptyDraft = (): UserDraft => ({ name: '', role: 'operator', password: '' });

/**
 * Dock accounts (PLAN.md §20 M10), for administrators. While none exists the dock is open and
 * this page creates the first administrator, logged in at once.
 */
@Component({
  selector: 'td-users',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1>{{ t().users.title }}</h1>
    <p class="hint">{{ t().users.help }}</p>

    <form class="card form" (ngSubmit)="open() ? setup() : create()">
      <h2>{{ open() ? t().users.setupTitle : t().users.add }}</h2>
      @if (open()) {
        <p class="hint">{{ t().users.setupHelp }}</p>
      }
      <div class="row">
        <label class="grow">
          {{ t().users.name }}
          <input
            name="name"
            [attr.autocomplete]="open() ? 'username' : 'off'"
            required
            [(ngModel)]="draft.name"
          />
        </label>
        @if (!open()) {
          <label>
            {{ t().users.role }}
            <select name="role" [(ngModel)]="draft.role">
              @for (role of roles; track role) {
                <option [value]="role">{{ t().users.roles[role] }}</option>
              }
            </select>
          </label>
        }
      </div>
      <label>
        {{ t().users.password }}
        <input
          type="password"
          name="password"
          autocomplete="new-password"
          required
          [minlength]="passwordMin"
          [(ngModel)]="draft.password"
        />
        <span class="hint">{{ t().users.passwordHint(passwordMin) }}</span>
      </label>
      <div class="row">
        <button class="primary" type="submit" [disabled]="busy()">
          {{ open() ? t().users.setupSubmit : t().common.save }}
        </button>
      </div>
    </form>

    @if (!open()) {
      @for (user of users(); track user.id) {
        <section class="card form">
          <div class="row spread user">
            <strong>
              {{ user.name }}
              @if (user.id === account.user()?.id) {
                <span class="muted">{{ t().users.you }}</span>
              }
            </strong>
            <span class="row">
              <select
                [attr.aria-label]="t().users.role"
                (change)="setRole(user, $any($event.target).value)"
              >
                @for (role of roles; track role) {
                  <option [value]="role" [selected]="role === user.role">
                    {{ t().users.roles[role] }}
                  </option>
                }
              </select>
              <!-- One's own password is changed in Settings, after the current one. -->
              @if (user.id !== account.user()?.id) {
                <button class="small" (click)="startReset(user)">
                  {{ t().users.resetPassword }}
                </button>
              }
              <button class="small danger" (click)="remove(user)">
                {{ t().common.delete }}
              </button>
            </span>
          </div>
          @if (resetting()?.id === user.id) {
            <form class="form" (ngSubmit)="resetPassword(user)">
              <label>
                {{ t().users.resetPassword }}
                <input
                  type="password"
                  name="reset"
                  autocomplete="new-password"
                  required
                  [minlength]="passwordMin"
                  [(ngModel)]="reset.password"
                />
                <span class="hint">{{ t().users.passwordHint(passwordMin) }}</span>
              </label>
              <label>
                {{ t().settings.confirmPassword }}
                <input
                  type="password"
                  name="confirm"
                  autocomplete="new-password"
                  required
                  [(ngModel)]="reset.confirm"
                />
              </label>
              <div class="row spread">
                <button type="button" (click)="resetting.set(null)">
                  {{ t().common.cancel }}
                </button>
                <button class="primary" type="submit" [disabled]="busy()">
                  {{ t().common.save }}
                </button>
              </div>
            </form>
          }
        </section>
      }
    }
  `,
  styles: `
    .user select {
      width: auto;
    }
    .user + form {
      margin-top: 0.75rem;
    }
  `,
})
export class Users implements OnInit {
  protected readonly t = inject(I18n).t;
  protected readonly account = inject(Account);
  private readonly api = inject(Api);
  private readonly notices = inject(Notices);
  private readonly session = inject(Session);
  private readonly live = inject(Live);
  private readonly router = inject(Router);
  protected readonly roles = USER_ROLES;
  protected readonly passwordMin = PASSWORD_MIN_LENGTH;
  protected readonly users = signal<readonly UserView[]>([]);
  protected readonly busy = signal(false);
  protected draft = emptyDraft();
  /** No account yet: the form creates the first administrator. */
  protected readonly open = computed(() => this.account.info()?.accounts === false);
  /** Account whose new password is being typed. */
  protected readonly resetting = signal<UserView | null>(null);
  protected reset = { password: '', confirm: '' };

  ngOnInit(): void {
    void this.reload();
  }

  protected async setup(): Promise<void> {
    // The server closes the open docks once the account exists: this one leaves first, so that
    // the refusal does not send it to the login page, then comes back with its session.
    this.live.disconnect();
    const result = await this.submit(this.api.setup(this.draft.name, this.draft.password));
    if (result !== undefined) this.session.set(result.token);
    this.live.reconnect();
    if (result !== undefined) await this.reload();
  }

  protected async create(): Promise<void> {
    const created = await this.submit(this.api.createUser(this.draft));
    if (created === undefined) return;
    this.notices.show('ok', this.t().users.created(created.name));
    await this.reload();
  }

  protected async setRole(user: UserView, role: UserRole): Promise<void> {
    await this.notices.run(this.api.updateUser(user.id, { role }));
    await this.reload();
    if (user.id !== this.account.user()?.id) return;
    await this.account.refresh();
    if (!this.account.admin()) void this.router.navigate(['/direct']);
  }

  protected startReset(user: UserView): void {
    this.reset = { password: '', confirm: '' };
    this.resetting.set(user);
  }

  protected async resetPassword(user: UserView): Promise<void> {
    const { password, confirm } = this.reset;
    if (password !== confirm) {
      this.notices.show('error', this.t().settings.passwordMismatch);
      return;
    }
    this.busy.set(true);
    const done = await this.notices.run(this.api.updateUser(user.id, { password }));
    this.busy.set(false);
    if (!done) return;
    this.resetting.set(null);
    this.notices.show('ok', this.t().users.passwordReset(user.name));
  }

  protected async remove(user: UserView): Promise<void> {
    if (!confirm(this.t().users.deleteConfirm(user.name))) return;
    await this.notices.run(this.api.deleteUser(user.id));
    await this.reload();
  }

  /** Runs a form request; the form is emptied when it succeeds. */
  private async submit<T>(request: Promise<T>): Promise<T | undefined> {
    this.busy.set(true);
    const result = await this.notices.attempt(request);
    this.busy.set(false);
    if (result !== undefined) this.draft = emptyDraft();
    return result;
  }

  private async reload(): Promise<void> {
    const users = await this.notices.attempt(this.api.users());
    if (users !== undefined) this.users.set(users);
  }
}
