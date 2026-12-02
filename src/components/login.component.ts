import { Component, inject, signal } from '@angular/core';
import { SupabaseTrackerService } from '../services/supabase-tracker.service';
import { ThemeToggleComponent } from './theme-toggle.component';

@Component({
  selector: 'app-login',
  imports: [ThemeToggleComponent],
  template: `
    <div class="min-h-dvh flex items-center justify-center px-4 py-10 relative">
      <div class="absolute top-4 right-4">
        <app-theme-toggle />
      </div>

      <div class="w-full max-w-md neu-surface rounded-3xl p-7 sm:p-8 animate-modal-enter">
        <!-- Brand mark -->
        <div class="flex items-center gap-4 mb-7">
          <div class="w-14 h-14 rounded-2xl neu-inset flex items-center justify-center shrink-0">
            <svg class="w-7 h-7 text-app-accent" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M13 2L4.5 13.5H11L10 22L19.5 10.5H13L13 2Z" />
            </svg>
          </div>
          <div>
            <h1 class="text-xl font-bold tracking-tight text-app-primary">ClimaWatt</h1>
            <p class="text-xs text-app-secondary">Control diario eléctrico · A/C</p>
          </div>
        </div>

        @if (!tracker.isConfigured()) {
          <div class="neu-inset rounded-2xl p-4 border border-[#fbbf24]/30 text-sm text-app-amber space-y-2">
            <p class="font-semibold">Configuración de Supabase pendiente</p>
            <p class="text-xs text-app-secondary leading-relaxed">
              Define <code class="text-app-primary">PUBLIC_SUPABASE_URL</code> y
              <code class="text-app-primary">PUBLIC_SUPABASE_ANON_KEY</code> en tu archivo
              <code class="text-app-primary">.env</code> o en las variables de entorno de Vercel.
            </p>
          </div>
        } @else {
          <!-- Mode toggle -->
          <div class="grid grid-cols-2 gap-2 p-1.5 rounded-2xl neu-inset mb-6" role="tablist">
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="mode() === 'signin'"
              (click)="switchMode('signin')"
              class="py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer neu-focus"
              [class]="mode() === 'signin' ? 'neu-surface-sm text-app-accent' : 'text-app-secondary hover:text-app-primary'"
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="mode() === 'signup'"
              (click)="switchMode('signup')"
              class="py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer neu-focus"
              [class]="mode() === 'signup' ? 'neu-surface-sm text-app-accent' : 'text-app-secondary hover:text-app-primary'"
            >
              Crear cuenta
            </button>
          </div>

          <form (submit)="onSubmit($event)" class="space-y-4">
            @if (mode() === 'signup') {
              <div>
                <label for="auth-name" class="block text-xs font-medium text-app-secondary mb-1.5">
                  Nombre completo
                </label>
                <input
                  id="auth-name"
                  type="text"
                  [value]="fullName()"
                  (input)="fullName.set(readInput($event))"
                  placeholder="Ej. Carlos Guevara"
                  autocomplete="name"
                  class="w-full px-4 py-3 rounded-xl text-sm neu-input"
                />
              </div>
            }

            <div>
              <label for="auth-email" class="block text-xs font-medium text-app-secondary mb-1.5">
                Correo electrónico
              </label>
              <input
                id="auth-email"
                type="email"
                required
                [value]="email()"
                (input)="email.set(readInput($event))"
                placeholder="usuario@correo.com"
                autocomplete="email"
                class="w-full px-4 py-3 rounded-xl text-sm neu-input"
              />
            </div>

            <div>
              <label for="auth-password" class="block text-xs font-medium text-app-secondary mb-1.5">
                Contraseña
              </label>
              <div class="relative">
                <input
                  id="auth-password"
                  [type]="showPassword() ? 'text' : 'password'"
                  required
                  minlength="6"
                  [value]="password()"
                  (input)="password.set(readInput($event))"
                  placeholder="••••••••"
                  autocomplete="current-password"
                  class="w-full px-4 py-3 pr-12 rounded-xl text-sm neu-input"
                />
                <button
                  type="button"
                  (click)="showPassword.set(!showPassword())"
                  [attr.aria-label]="showPassword() ? 'Ocultar contraseña' : 'Mostrar contraseña'"
                  class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-app-secondary hover:text-app-accent cursor-pointer neu-focus"
                >
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    @if (showPassword()) {
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                      <line x1="1" y1="1" x2="23" y2="23" />
                    } @else {
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    }
                  </svg>
                </button>
              </div>
            </div>

            @if (feedbackError()) {
              <div role="alert" class="neu-inset-sm rounded-xl px-3.5 py-2.5 text-xs text-app-rose border border-[#fb7185]/25">
                {{ feedbackError() }}
              </div>
            }

            @if (feedbackSuccess()) {
              <div role="status" class="neu-inset-sm rounded-xl px-3.5 py-2.5 text-xs text-app-emerald border border-[#34d399]/25">
                {{ feedbackSuccess() }}
              </div>
            }

            <button
              type="submit"
              [disabled]="tracker.busy()"
              class="w-full py-3.5 rounded-2xl text-sm font-semibold neu-btn-accent cursor-pointer disabled:opacity-50"
            >
              @if (tracker.busy()) {
                Conectando...
              } @else if (mode() === 'signin') {
                Entrar al panel
              } @else {
                Registrar cuenta
              }
            </button>
          </form>

          <div class="mt-6 pt-5 border-t border-app-divider text-[11px] text-app-muted leading-relaxed">
            Las cuentas nuevas inician con rol <span class="text-app-secondary font-medium">Consultor</span> (solo lectura). El rol <span class="text-app-accent font-medium">Gestor</span> se habilita desde Supabase.
          </div>
        }
      </div>
    </div>
  `,
})
export class LoginComponent {
  readonly tracker = inject(SupabaseTrackerService);

  readonly mode = signal<'signin' | 'signup'>('signin');
  readonly fullName = signal<string>('');
  readonly email = signal<string>('');
  readonly password = signal<string>('');
  readonly showPassword = signal<boolean>(false);
  readonly feedbackError = signal<string | null>(null);
  readonly feedbackSuccess = signal<string | null>(null);

  readInput(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  switchMode(next: 'signin' | 'signup'): void {
    this.mode.set(next);
    this.feedbackError.set(null);
    this.feedbackSuccess.set(null);
  }

  async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    this.feedbackError.set(null);
    this.feedbackSuccess.set(null);

    try {
      if (this.mode() === 'signin') {
        await this.tracker.signIn(this.email(), this.password());
      } else {
        const msg = await this.tracker.signUp(
          this.email(),
          this.password(),
          this.fullName(),
        );
        this.feedbackSuccess.set(msg);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo completar la autenticación.';
      this.feedbackError.set(msg);
    }
  }
}
