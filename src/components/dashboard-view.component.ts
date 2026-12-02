import { Component, computed, inject, output, signal } from '@angular/core';
import { SupabaseTrackerService } from '../services/supabase-tracker.service';
import { AnimatedCounterComponent } from './animated-counter.component';
import {
  formatCurrency,
  formatDisplayDate,
  formatKwh,
  formatLocalDateISO,
  getMonthBoundsISO,
} from '../lib/consumption';
import type { DailyAggregation } from '../types/energy';

interface ChartBar {
  date: string;
  shortLabel: string;
  kwh: number;
  cost: number;
  latestMeterReading: number;
  hasReset: boolean;
  heightPercent: number;
}

@Component({
  selector: 'app-dashboard-view',
  imports: [AnimatedCounterComponent],
  template: `
    <div class="space-y-6 animate-view-enter">
      <!-- Skeleton state while loading -->
      @if (tracker.loadingData() && tracker.readings().length === 0) {
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          @for (item of [1, 2, 3, 4]; track item) {
            <div class="neu-surface rounded-2xl p-4 sm:p-5 space-y-3">
              <div class="h-3 w-24 rounded-full neu-skeleton"></div>
              <div class="h-7 w-28 rounded-xl neu-skeleton"></div>
              <div class="h-3 w-20 rounded-full neu-skeleton"></div>
            </div>
          }
        </div>
        <div class="neu-surface rounded-3xl p-5 sm:p-6 space-y-4">
          <div class="h-5 w-44 rounded-full neu-skeleton"></div>
          <div class="h-48 w-full rounded-2xl neu-skeleton"></div>
        </div>
      } @else {
        <!-- 4 KPI Cards -->
        <section aria-label="Indicadores clave de consumo" class="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          <!-- Último consumo -->
          <article class="neu-surface rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-semibold uppercase tracking-wider text-app-secondary">
                Último consumo
              </span>
              <span class="w-2 h-2 rounded-full bg-[#38bdf8] shadow-[0_0_8px_#38bdf8]"></span>
            </div>
            @if (kpis().lastReading; as last) {
              <div class="mt-3">
                <div class="text-xl sm:text-2xl font-bold text-app-accent leading-tight">
                  <app-animated-counter [value]="last.kwh_delta" [decimals]="2" suffix=" kWh" />
                </div>
                <div class="mt-1 flex items-center justify-between text-xs">
                  <span class="font-mono-num text-app-primary">
                    {{ formatMoney(last.cost) }}
                  </span>
                  <span class="text-app-muted">{{ formatShortDate(last.reading_date) }}</span>
                </div>
              </div>
            } @else {
              <div class="mt-3 text-sm text-app-muted font-mono-num">— kWh</div>
            }
          </article>

          <!-- Total del mes actual -->
          <article class="neu-surface rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
            <span class="text-[11px] font-semibold uppercase tracking-wider text-app-secondary">
              Total del mes
            </span>
            <div class="mt-3">
              <div class="text-xl sm:text-2xl font-bold text-app-accent leading-tight">
                <app-animated-counter [value]="kpis().monthTotalKwh" [decimals]="2" suffix=" kWh" />
              </div>
              <div class="mt-1 flex items-center justify-between text-xs">
                <span class="font-mono-num text-app-primary">
                  <app-animated-counter [value]="kpis().monthTotalCost" [decimals]="2" [prefix]="currencySymbol()" />
                </span>
                <span class="text-app-muted">{{ kpis().monthActiveDays }} días</span>
              </div>
            </div>
          </article>

          <!-- Promedio diario -->
          <article class="neu-surface rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
            <span class="text-[11px] font-semibold uppercase tracking-wider text-app-secondary">
              Promedio diario
            </span>
            <div class="mt-3">
              <div class="text-xl sm:text-2xl font-bold text-app-primary leading-tight">
                <app-animated-counter [value]="kpis().monthDailyAverageKwh" [decimals]="2" suffix=" kWh" />
              </div>
              <div class="mt-1 flex items-center justify-between text-xs">
                <span class="font-mono-num text-app-secondary">
                  {{ formatMoney(kpis().monthDailyAverageCost) }}/día
                </span>
                <span class="text-app-muted">uso</span>
              </div>
            </div>
          </article>

          <!-- Proyección fin de mes -->
          <article class="neu-surface rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
            <span class="text-[11px] font-semibold uppercase tracking-wider text-app-secondary">
              Proyección mes
            </span>
            <div class="mt-3">
              <div class="text-xl sm:text-2xl font-bold text-app-amber leading-tight">
                <app-animated-counter [value]="kpis().projectedMonthEndKwh" [decimals]="1" suffix=" kWh" />
              </div>
              <div class="mt-1 flex items-center justify-between text-xs">
                <span class="font-mono-num text-app-primary">
                  <app-animated-counter [value]="kpis().projectedMonthEndCost" [decimals]="2" [prefix]="currencySymbol()" />
                </span>
                <span class="text-app-muted">est.</span>
              </div>
            </div>
          </article>
        </section>

        <!-- Empty state onboarding -->
        @if (tracker.readings().length === 0) {
          <section class="neu-surface rounded-3xl p-6 sm:p-8 text-center space-y-4">
            <div class="w-14 h-14 mx-auto rounded-2xl neu-inset flex items-center justify-center text-app-accent">
              <svg class="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" />
              </svg>
            </div>
            <div class="space-y-1.5 max-w-md mx-auto">
              <h2 class="text-base font-semibold text-app-primary">
                Aún no hay lecturas registradas
              </h2>
              <p class="text-xs text-app-secondary leading-relaxed">
                Registra tu primera lectura acumulada del medidor (por ejemplo, la de ayer por la noche) para comenzar a calcular deltas diarios, proyección y racha.
              </p>
            </div>
            @if (tracker.isGestor()) {
              <button
                type="button"
                (click)="openQuickEntry.emit()"
                class="px-5 py-3 rounded-2xl text-sm font-semibold neu-btn-accent cursor-pointer"
              >
                + Registrar primera lectura
              </button>
            }
          </section>
        } @else {
          <!-- Interactive Chart Section -->
          <section class="neu-surface rounded-3xl p-5 sm:p-6 space-y-5">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 class="text-base font-semibold text-app-primary">
                  Evolución del consumo
                </h2>
                <p class="text-xs text-app-secondary">
                  Toca cualquier barra para inspeccionar la sesión nocturna
                </p>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <!-- Range switch -->
                <div class="inline-flex p-1 rounded-xl neu-inset-sm" role="group" aria-label="Rango del gráfico">
                  <button
                    type="button"
                    (click)="chartRange.set('30d')"
                    class="px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer neu-focus"
                    [class]="chartRange() === '30d' ? 'neu-surface-sm text-app-primary' : 'text-app-muted hover:text-app-secondary'"
                  >
                    30 días
                  </button>
                  <button
                    type="button"
                    (click)="chartRange.set('month')"
                    class="px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer neu-focus"
                    [class]="chartRange() === 'month' ? 'neu-surface-sm text-app-primary' : 'text-app-muted hover:text-app-secondary'"
                  >
                    Mes actual
                  </button>
                </div>

                <!-- Metric switch kWh vs $ -->
                <div class="inline-flex p-1 rounded-xl neu-inset-sm" role="group" aria-label="Unidad del gráfico">
                  <button
                    type="button"
                    (click)="chartUnit.set('kwh')"
                    class="px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer neu-focus"
                    [class]="chartUnit() === 'kwh' ? 'neu-surface-sm text-app-accent' : 'text-app-muted hover:text-app-secondary'"
                  >
                    kWh
                  </button>
                  <button
                    type="button"
                    (click)="chartUnit.set('cost')"
                    class="px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer neu-focus"
                    [class]="chartUnit() === 'cost' ? 'neu-surface-sm text-app-accent' : 'text-app-muted hover:text-app-secondary'"
                  >
                    Dinero ({{ currencySymbol() }})
                  </button>
                </div>
              </div>
            </div>

            <!-- Selected bar readout -->
            @if (activeBar(); as bar) {
              <div class="neu-inset rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div class="flex items-center gap-2.5">
                  <span class="w-2.5 h-2.5 rounded-full bg-[#38bdf8]"></span>
                  <span class="font-medium text-app-primary">{{ formatLongDate(bar.date) }}</span>
                  @if (bar.hasReset) {
                    <span class="px-2 py-0.5 rounded-full bg-[#fbbf24]/15 text-app-amber text-[10px] font-semibold">
                      Reinicio
                    </span>
                  }
                </div>
                <div class="flex items-center gap-4 font-mono-num">
                  <span class="text-app-accent font-semibold">{{ formatKwhVal(bar.kwh) }} kWh</span>
                  <span class="text-app-primary">{{ formatMoney(bar.cost) }}</span>
                  <span class="text-app-muted">Medidor: {{ formatKwhVal(bar.latestMeterReading) }}</span>
                </div>
              </div>
            }

            <!-- Neumorphic Bar Chart -->
            <div class="neu-inset rounded-2xl p-4 sm:p-5 overflow-x-auto">
              @if (chartBars().length === 0) {
                <div class="h-44 flex items-center justify-center text-xs text-app-muted">
                  Sin datos registrados en este periodo.
                </div>
              } @else {
                <div class="min-w-[300px] h-48 flex items-end gap-1.5 sm:gap-2">
                  @for (bar of chartBars(); track bar.date) {
                    <button
                      type="button"
                      (click)="selectedDate.set(bar.date)"
                      class="group flex-1 min-w-[14px] h-full flex flex-col justify-end items-center gap-1.5 cursor-pointer neu-focus rounded-lg"
                      [attr.aria-label]="bar.date + ': ' + formatKwhVal(bar.kwh) + ' kWh, ' + formatMoney(bar.cost)"
                    >
                      <div class="w-full flex-1 flex items-end justify-center">
                        <div
                          class="w-full max-w-[26px] rounded-t-lg transition-all duration-300"
                          [style.height.%]="bar.heightPercent"
                          [class]="
                            activeBar()?.date === bar.date
                              ? 'bg-gradient-to-t from-[#0284c7] to-[#38bdf8] shadow-[0_0_14px_rgba(56,189,248,0.45)]'
                              : bar.kwh > 0
                                ? 'bg-gradient-to-t from-[#0369a1]/70 to-[#38bdf8]/80 group-hover:to-[#38bdf8]'
                                : 'bg-[var(--bg-bar-muted)] opacity-55'
                          "
                        ></div>
                      </div>
                      <span
                        class="text-[9px] font-mono-num leading-none whitespace-nowrap"
                        [class]="activeBar()?.date === bar.date ? 'text-app-accent font-bold' : 'text-app-muted'"
                      >
                        {{ bar.shortLabel }}
                      </span>
                    </button>
                  }
                </div>
              }
            </div>
          </section>
        }
      }
    </div>
  `,
})
export class DashboardViewComponent {
  readonly tracker = inject(SupabaseTrackerService);
  readonly openQuickEntry = output<void>();

  readonly chartUnit = signal<'kwh' | 'cost'>('kwh');
  readonly chartRange = signal<'30d' | 'month'>('30d');
  readonly selectedDate = signal<string | null>(null);

  readonly kpis = this.tracker.kpis;
  readonly currencySymbol = computed(() => this.tracker.settings().currency_symbol);

  readonly chartBars = computed<ChartBar[]>(() => {
    const allDays: readonly DailyAggregation[] = this.tracker.dailyAggregations();
    if (allDays.length === 0) return [];

    const now = new Date();
    let filtered: readonly DailyAggregation[];

    if (this.chartRange() === 'month') {
      const bounds = getMonthBoundsISO(now.getFullYear(), now.getMonth());
      filtered = allDays.filter((d) => d.date >= bounds.start && d.date <= bounds.end);
    } else {
      const cutoff = formatLocalDateISO(
        new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29),
      );
      filtered = allDays.filter((d) => d.date >= cutoff);
    }

    if (filtered.length === 0) return [];

    const unit = this.chartUnit();
    const maxVal = filtered.reduce((max, d) => {
      const v = unit === 'kwh' ? d.totalKwh : d.totalCost;
      return Math.max(max, v);
    }, 0);

    return filtered.map((d) => {
      const value = unit === 'kwh' ? d.totalKwh : d.totalCost;
      const pct = maxVal > 0 ? Math.max(6, Math.round((value / maxVal) * 100)) : 8;
      const dayNumber = d.date.slice(8, 10);
      return {
        date: d.date,
        shortLabel: dayNumber,
        kwh: d.totalKwh,
        cost: d.totalCost,
        latestMeterReading: d.latestMeterReading,
        hasReset: d.hasReset,
        heightPercent: pct,
      };
    });
  });

  readonly activeBar = computed<ChartBar | null>(() => {
    const bars = this.chartBars();
    if (bars.length === 0) return null;
    const target = this.selectedDate();
    if (target) {
      const match = bars.find((b) => b.date === target);
      if (match) return match;
    }
    return bars[bars.length - 1] ?? null;
  });

  formatKwhVal(val: number): string {
    return formatKwh(val, 2);
  }

  formatMoney(val: number): string {
    return formatCurrency(val, this.currencySymbol());
  }

  formatShortDate(iso: string): string {
    return formatDisplayDate(iso, 'short');
  }

  formatLongDate(iso: string): string {
    return formatDisplayDate(iso, 'long');
  }
}
