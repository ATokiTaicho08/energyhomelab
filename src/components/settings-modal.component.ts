import { Component, type OnInit, inject, output, signal } from '@angular/core';
import { SupabaseTrackerService } from '../services/supabase-tracker.service';
import { ThemeService } from '../services/theme.service';
import { formatCurrency } from '../lib/consumption';

@Component({
  selector: 'app-settings-modal',
  template: `
    <div
      class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
      (click)="onBackdropClick($event)"
    >
      <div
        class="w-full sm:max-w-md neu-surface rounded-t-3xl sm:rounded-3xl p-6 space-y-5 animate-modal-enter"
        (click)="$event.stopPropagation()"
      >
        <div class="flex items-center justify-between gap-3">
          <h2 id="settings-title" class="text-lg font-bold text-app-primary">
            Configuración y Cuenta
          </h2>
          <button
            type="button"
            (click)="closed.emit()"
            aria-label="Cerrar configuración"
            class="w-9 h-9 rounded-xl neu-btn flex items-center justify-center text-app-secondary hover:text-app-primary cursor-pointer"
          >
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <!-- Account Summary -->
        <div class="neu-inset rounded-2xl p-4 space-y-2">
          <div class="flex items-center justify-between gap-2">
            <span class="text-xs text-app-secondary truncate">
              {{ tracker.profile()?.email || tracker.session()?.user?.email }}
            </span>
            <span
              class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider shrink-0"
              [class]="
                tracker.isGestor()
                  ? 'bg-[#38bdf8]/15 text-app-accent'
                  : 'bg-app-subtle text-app-secondary'
              "
            >
              {{ tracker.role() }}
            </span>
          </div>
          <p class="text-[11px] text-app-muted">
            {{
              tracker.isGestor()
                ? 'Tienes permisos completos para registrar, editar, eliminar e importar.'
                : 'Acceso de solo lectura: puedes consultar métricas y descargar reportes PNG.'
            }}
          </p>
        </div>

        <!-- Appearance Theme Switch -->
        <div class="neu-inset rounded-2xl p-4 flex items-center justify-between gap-3">
          <div>
            <div class="text-xs font-semibold text-app-primary">Apariencia visual</div>
            <div class="text-[11px] text-app-muted">
              {{ theme.isDark() ? 'Modo oscuro (grafito)' : 'Modo claro (neumórfico)' }}
            </div>
          </div>
          <div class="inline-flex p-1 rounded-xl neu-surface-sm gap-1">
            <button
              type="button"
              (click)="theme.setMode('dark')"
              class="px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer neu-focus"
              [class]="theme.isDark() ? 'neu-inset-sm text-app-accent' : 'text-app-secondary hover:text-app-primary'"
            >
              Oscuro
            </button>
            <button
              type="button"
              (click)="theme.setMode('light')"
              class="px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer neu-focus"
              [class]="!theme.isDark() ? 'neu-inset-sm text-app-accent' : 'text-app-secondary hover:text-app-primary'"
            >
              Claro
            </button>
          </div>
        </div>

        <!-- Tariff Settings -->
        @if (tracker.isGestor()) {
          <form (submit)="saveRate($event)" class="space-y-3.5">
            <div>
              <label for="rate-input" class="block text-xs font-medium text-app-secondary mb-1.5">
                Tarifa eléctrica por kWh ({{ tracker.settings().currency_symbol }})
              </label>
              <input
                id="rate-input"
                type="number"
                step="0.0001"
                min="0.0001"
                required
                [value]="rateText()"
                (input)="rateText.set(readInput($event))"
                class="w-full px-4 py-3 rounded-xl text-base font-mono-num font-bold text-app-accent neu-input"
              />
            </div>

            <label class="flex items-start gap-2.5 text-xs text-app-secondary cursor-pointer">
              <input
                type="checkbox"
                [checked]="applyToExisting()"
                (change)="applyToExisting.set(readChecked($event))"
                class="mt-0.5 accent-[#38bdf8]"
              />
              <span>Recalcular también el costo de todas las lecturas históricas existentes</span>
            </label>

            @if (error()) {
              <div role="alert" class="neu-inset-sm rounded-xl px-3.5 py-2 text-xs text-app-rose">
                {{ error() }}
              </div>
            }

            <button
              type="submit"
              [disabled]="tracker.busy()"
              class="w-full py-3 rounded-2xl text-sm font-semibold neu-btn-accent cursor-pointer disabled:opacity-50"
            >
              {{ tracker.busy() ? 'Guardando...' : 'Guardar tarifa' }}
            </button>
          </form>
        } @else {
          <div class="neu-inset rounded-2xl p-4 flex items-center justify-between">
            <span class="text-xs text-app-secondary">Tarifa vigente por kWh</span>
            <span class="text-sm font-mono-num font-bold text-app-accent">
              {{ formatMoney(tracker.settings().kwh_rate) }}
            </span>
          </div>
        }

        <div class="pt-2 border-t border-app-divider">
          <button
            type="button"
            (click)="signOut()"
            class="w-full py-3 rounded-2xl text-xs font-semibold text-app-rose neu-btn cursor-pointer"
          >
            Cerrar sesión
          </button>
        </div>
      </div>
    </div>
  `,
})
export class SettingsModalComponent implements OnInit {
  readonly tracker = inject(SupabaseTrackerService);
  readonly theme = inject(ThemeService);
  readonly closed = output<void>();
  readonly saved = output<string>();

  readonly rateText = signal<string>('0.25');
  readonly applyToExisting = signal<boolean>(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.rateText.set(String(this.tracker.settings().kwh_rate));
  }

  readInput(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  readChecked(event: Event): boolean {
    return (event.target as HTMLInputElement).checked;
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closed.emit();
    }
  }

  async saveRate(event: Event): Promise<void> {
    event.preventDefault();
    this.error.set(null);
    const parsed = Number(this.rateText());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      this.error.set('Ingresa una tarifa válida mayor que 0.');
      return;
    }

    try {
      await this.tracker.updateKwhRate(parsed, this.applyToExisting());
      this.saved.emit('Tarifa actualizada correctamente.');
      this.closed.emit();
    } catch (err) {
      this.error.set(
        err instanceof Error ? err.message : 'No se pudo actualizar la tarifa.',
      );
    }
  }

  async signOut(): Promise<void> {
    await this.tracker.signOut();
    this.closed.emit();
  }

  formatMoney(val: number): string {
    return formatCurrency(val, this.tracker.settings().currency_symbol);
  }
}
