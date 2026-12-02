import {
  Component,
  type ElementRef,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { SupabaseTrackerService } from '../services/supabase-tracker.service';
import { ThemeService } from '../services/theme.service';
import {
  computePeriodReport,
  formatCurrency,
  formatDisplayDate,
  formatKwh,
  formatLocalDateISO,
  formatMonthTitle,
  getMonthBoundsISO,
} from '../lib/consumption';
import type { ReportPeriodFilter } from '../types/energy';

@Component({
  selector: 'app-reports-view',
  template: `
    <div class="space-y-6 animate-view-enter">
      <!-- Monthly Summary & Peak Day Highlight -->
      <section class="neu-surface rounded-3xl p-5 sm:p-6 space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="text-base sm:text-lg font-bold text-app-primary">
              Resumen de {{ currentMonthTitle() }}
            </h2>
            <p class="text-xs text-app-secondary">
              Consolidado operativo mensual y generador de tarjeta compartible
            </p>
          </div>
          <button
            type="button"
            (click)="openReportModal()"
            class="px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold neu-btn-accent inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
            <span>Reporte Rápido en Imagen</span>
          </button>
        </div>

        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div class="neu-inset rounded-2xl p-3.5">
            <div class="text-[10px] uppercase tracking-wider text-app-muted">Total kWh</div>
            <div class="text-lg font-mono-num font-bold text-app-accent mt-1">
              {{ formatKwhVal(monthlySummary().totalKwh) }}
            </div>
          </div>
          <div class="neu-inset rounded-2xl p-3.5">
            <div class="text-[10px] uppercase tracking-wider text-app-muted">Costo total</div>
            <div class="text-lg font-mono-num font-bold text-app-primary mt-1">
              {{ formatMoney(monthlySummary().totalCost) }}
            </div>
          </div>
          <div class="neu-inset rounded-2xl p-3.5">
            <div class="text-[10px] uppercase tracking-wider text-app-muted">Promedio diario</div>
            <div class="text-lg font-mono-num font-bold text-app-primary mt-1">
              {{ formatKwhVal(monthlySummary().dailyAverageKwh) }} <span class="text-xs text-app-secondary">kWh</span>
            </div>
          </div>
          <div class="neu-inset rounded-2xl p-3.5">
            <div class="text-[10px] uppercase tracking-wider text-app-muted">Racha máxima</div>
            <div class="text-lg font-mono-num font-bold text-app-accent mt-1">
              {{ monthlySummary().maxStreakDays }} <span class="text-xs text-app-secondary">días</span>
            </div>
          </div>
        </div>

        <!-- Highlighted Peak Day Card -->
        <div class="neu-inset rounded-2xl p-4 sm:p-5 border border-[#fbbf24]/25">
          <div class="flex items-center justify-between gap-2 mb-2">
            <span class="text-[11px] font-semibold uppercase tracking-wider text-app-amber flex items-center gap-2">
              <span class="w-2 h-2 rounded-full bg-[#fbbf24] shadow-[0_0_8px_#fbbf24]"></span>
              Día de Mayor Consumo del Mes
            </span>
            @if (monthlySummary().peakDay; as peak) {
              <span class="text-xs font-mono-num text-app-secondary">
                {{ formatShortDate(peak.date) }}
              </span>
            }
          </div>

          @if (monthlySummary().peakDay; as peak) {
            <div class="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <div class="text-2xl font-mono-num font-bold text-app-amber">
                  {{ formatKwhVal(peak.kwh) }} kWh
                </div>
                <p class="text-xs text-app-secondary capitalize mt-0.5">
                  {{ formatLongDate(peak.date) }}
                </p>
              </div>
              <div class="text-right">
                <div class="text-lg font-mono-num font-bold text-app-primary">
                  {{ formatMoney(peak.cost) }}
                </div>
                <div class="text-[11px] text-app-muted">Costo de la sesión</div>
              </div>
            </div>
          } @else {
            <p class="text-xs text-app-muted">
              Sin consumos mayores a 0 kWh registrados en el mes actual.
            </p>
          }
        </div>
      </section>

      <!-- PNG Report Generator Modal -->
      @if (modalOpen()) {
        <div
          class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="png-report-title"
          (click)="onBackdropClick($event)"
        >
          <div
            class="w-full sm:max-w-xl max-h-[94dvh] overflow-y-auto neu-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-5 animate-modal-enter"
            (click)="$event.stopPropagation()"
          >
            <div class="flex items-center justify-between gap-3">
              <div>
                <h3 id="png-report-title" class="text-base sm:text-lg font-bold text-app-primary">
                  Reporte Rápido en Imagen (PNG)
                </h3>
                <p class="text-xs text-app-secondary">
                  Elige el periodo y descarga la tarjeta lista para compartir
                </p>
              </div>
              <button
                type="button"
                (click)="modalOpen.set(false)"
                aria-label="Cerrar generador"
                class="w-9 h-9 rounded-xl neu-btn flex items-center justify-center text-app-secondary hover:text-app-primary cursor-pointer"
              >
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            <!-- Period Filter Selector -->
            <div class="grid grid-cols-3 gap-2 p-1.5 rounded-2xl neu-inset">
              <button
                type="button"
                (click)="periodFilter.set('current_month')"
                class="py-2 px-2 rounded-xl text-[11px] font-semibold cursor-pointer neu-focus"
                [class]="periodFilter() === 'current_month' ? 'neu-surface-sm text-app-accent' : 'text-app-secondary'"
              >
                Mes actual
              </button>
              <button
                type="button"
                (click)="periodFilter.set('custom')"
                class="py-2 px-2 rounded-xl text-[11px] font-semibold cursor-pointer neu-focus"
                [class]="periodFilter() === 'custom' ? 'neu-surface-sm text-app-accent' : 'text-app-secondary'"
              >
                Personalizado
              </button>
              <button
                type="button"
                (click)="periodFilter.set('all')"
                class="py-2 px-2 rounded-xl text-[11px] font-semibold cursor-pointer neu-focus"
                [class]="periodFilter() === 'all' ? 'neu-surface-sm text-app-accent' : 'text-app-secondary'"
              >
                Histórico
              </button>
            </div>

            @if (periodFilter() === 'custom') {
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label for="rep-start" class="block text-[11px] text-app-secondary mb-1">Desde</label>
                  <input
                    id="rep-start"
                    type="date"
                    [value]="customStart()"
                    (input)="customStart.set(readInput($event))"
                    class="w-full px-3 py-2 rounded-xl text-xs font-mono-num neu-input"
                  />
                </div>
                <div>
                  <label for="rep-end" class="block text-[11px] text-app-secondary mb-1">Hasta</label>
                  <input
                    id="rep-end"
                    type="date"
                    [value]="customEnd()"
                    (input)="customEnd.set(readInput($event))"
                    class="w-full px-3 py-2 rounded-xl text-xs font-mono-num neu-input"
                  />
                </div>
              </div>
            }

            <!-- Shareable PNG Card Preview (captured via html-to-image) -->
            <div
              #reportCard
              class="rounded-3xl p-6 space-y-5 neu-surface"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="flex items-center gap-3">
                  <div class="w-10 h-10 rounded-xl neu-inset-sm flex items-center justify-center">
                    <svg class="w-5 h-5 text-app-accent" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M13 2L4.5 13.5H11L10 22L19.5 10.5H13L13 2Z" />
                    </svg>
                  </div>
                  <div>
                    <div class="text-sm font-bold text-app-primary">ClimaWatt · Reporte A/C</div>
                    <div class="text-[11px] text-app-accent font-medium">
                      {{ activeReport().label }}
                    </div>
                  </div>
                </div>
                <span class="px-2.5 py-1 rounded-full neu-inset-sm text-[10px] font-mono-num text-app-secondary">
                  {{ activeReport().activeDays }} días activos
                </span>
              </div>

              <!-- Main Totals -->
              <div class="grid grid-cols-2 gap-3">
                <div class="rounded-2xl p-4 neu-inset">
                  <div class="text-[10px] uppercase tracking-wider text-app-secondary">Consumo total</div>
                  <div class="text-xl font-mono-num font-bold text-app-accent mt-1">
                    {{ formatKwhVal(activeReport().totalKwh) }} kWh
                  </div>
                </div>
                <div class="rounded-2xl p-4 neu-inset">
                  <div class="text-[10px] uppercase tracking-wider text-app-secondary">Costo total</div>
                  <div class="text-xl font-mono-num font-bold text-app-primary mt-1">
                    {{ formatMoney(activeReport().totalCost) }}
                  </div>
                </div>
              </div>

              <!-- Secondary Stats: Promedio & Racha -->
              <div class="grid grid-cols-2 gap-3">
                <div class="rounded-2xl p-3.5 bg-app-subtle border border-app-divider">
                  <div class="text-[10px] uppercase tracking-wider text-app-muted">Promedio diario</div>
                  <div class="text-sm font-mono-num font-bold text-app-primary mt-1">
                    {{ formatKwhVal(activeReport().dailyAverageKwh) }} kWh
                    <span class="text-xs font-normal text-app-secondary">
                      ({{ formatMoney(activeReport().dailyAverageCost) }})
                    </span>
                  </div>
                </div>
                <div class="rounded-2xl p-3.5 bg-app-subtle border border-app-divider">
                  <div class="text-[10px] uppercase tracking-wider text-app-muted">Racha de días seguidos</div>
                  <div class="text-sm font-mono-num font-bold text-app-accent mt-1">
                    {{ activeReport().maxStreakDays }}
                    {{ activeReport().maxStreakDays === 1 ? 'día seguido' : 'días seguidos' }}
                  </div>
                </div>
              </div>

              <!-- Peak Day inside Card -->
              <div class="rounded-2xl p-4 neu-inset border border-[#fbbf24]/25 flex items-center justify-between gap-3">
                <div>
                  <div class="text-[10px] uppercase tracking-wider text-app-amber font-semibold">
                    Día pico de consumo
                  </div>
                  @if (activeReport().peakDay; as peak) {
                    <div class="text-xs text-app-primary mt-0.5 font-medium">
                      {{ formatShortDate(peak.date) }}
                    </div>
                  } @else {
                    <div class="text-xs text-app-muted mt-0.5">Sin datos</div>
                  }
                </div>
                @if (activeReport().peakDay; as peak) {
                  <div class="text-right font-mono-num">
                    <div class="text-sm font-bold text-app-amber">{{ formatKwhVal(peak.kwh) }} kWh</div>
                    <div class="text-xs text-app-primary">{{ formatMoney(peak.cost) }}</div>
                  </div>
                }
              </div>

              <div class="flex items-center justify-between text-[10px] text-app-muted pt-1 border-t border-app-divider">
                <span>Sesiones nocturnas · Tarifa {{ formatMoney(tracker.settings().kwh_rate) }}/kWh</span>
                <span class="font-mono-num">ClimaWatt</span>
              </div>
            </div>

            @if (exportError()) {
              <div role="alert" class="neu-inset-sm rounded-xl px-3.5 py-2 text-xs text-app-rose">
                {{ exportError() }}
              </div>
            }

            <div class="flex gap-3">
              <button
                type="button"
                (click)="modalOpen.set(false)"
                class="flex-1 py-3 rounded-2xl text-sm font-semibold text-app-secondary neu-btn cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="button"
                [disabled]="exporting()"
                (click)="downloadPng()"
                class="flex-[1.5] py-3 rounded-2xl text-sm font-semibold neu-btn-accent cursor-pointer disabled:opacity-50"
              >
                {{ exporting() ? 'Generando PNG...' : 'Descargar PNG' }}
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class ReportsViewComponent {
  readonly tracker = inject(SupabaseTrackerService);
  readonly theme = inject(ThemeService);

  @ViewChild('reportCard') reportCardRef?: ElementRef<HTMLElement>;

  private readonly now = new Date();
  private readonly defaultBounds = getMonthBoundsISO(
    this.now.getFullYear(),
    this.now.getMonth(),
  );

  readonly modalOpen = signal<boolean>(false);
  readonly periodFilter = signal<ReportPeriodFilter>('current_month');
  readonly customStart = signal<string>(this.defaultBounds.start);
  readonly customEnd = signal<string>(formatLocalDateISO(this.now));
  readonly exporting = signal<boolean>(false);
  readonly exportError = signal<string | null>(null);

  readonly currentMonthTitle = computed(() =>
    formatMonthTitle(this.now.getFullYear(), this.now.getMonth()),
  );

  readonly monthlySummary = computed(() =>
    computePeriodReport(
      this.tracker.readings(),
      this.defaultBounds.start,
      this.defaultBounds.end,
      this.currentMonthTitle(),
    ),
  );

  readonly activeReport = computed(() => {
    const filter = this.periodFilter();
    const readings = this.tracker.readings();

    if (filter === 'current_month') {
      return this.monthlySummary();
    }

    if (filter === 'custom') {
      const start = this.customStart() || null;
      const end = this.customEnd() || null;
      const label =
        start && end
          ? `${formatDisplayDate(start, 'short')} – ${formatDisplayDate(end, 'medium')}`
          : 'Rango personalizado';
      return computePeriodReport(readings, start, end, label);
    }

    return computePeriodReport(readings, null, null, 'Histórico completo');
  });

  openReportModal(): void {
    this.exportError.set(null);
    this.modalOpen.set(true);
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.modalOpen.set(false);
    }
  }

  readInput(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  async downloadPng(): Promise<void> {
    const cardEl = this.reportCardRef?.nativeElement;
    if (!cardEl) return;

    this.exporting.set(true);
    this.exportError.set(null);

    try {
      const htmlToImage = await import('html-to-image');
      const dataUrl = await htmlToImage.toPng(cardEl, {
        pixelRatio: 2,
        backgroundColor: this.theme.isDark() ? '#1e2024' : '#e4e7ec',
        cacheBust: true,
      });

      const link = document.createElement('a');
      const suffix = this.periodFilter();
      link.download = `reporte-climawatt-${suffix}-${formatLocalDateISO(new Date())}.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      this.exportError.set(
        err instanceof Error
          ? err.message
          : 'No se pudo generar la imagen PNG del reporte.',
      );
    } finally {
      this.exporting.set(false);
    }
  }

  formatKwhVal(val: number): string {
    return formatKwh(val, 2);
  }

  formatMoney(val: number): string {
    return formatCurrency(val, this.tracker.settings().currency_symbol);
  }

  formatShortDate(iso: string): string {
    return formatDisplayDate(iso, 'short');
  }

  formatLongDate(iso: string): string {
    return formatDisplayDate(iso, 'long');
  }
}
