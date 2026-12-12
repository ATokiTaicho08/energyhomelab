import { Component, computed, inject, output, signal } from '@angular/core';
import { SupabaseTrackerService } from '../services/supabase-tracker.service';
import {
  formatCurrency,
  formatDisplayDate,
  formatKwh,
  formatLocalDateISO,
  formatMonthTitle,
  getMonthBoundsISO,
} from '../lib/consumption';
import type { DailyAggregation } from '../types/energy';

interface CalendarDayCell {
  iso: string;
  dayNumber: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  aggregation: DailyAggregation | null;
  isPeakOfMonth: boolean;
}

@Component({
  selector: 'app-calendar-view',
  template: `
    <div class="space-y-5 animate-view-enter">
      <!-- Month Header -->
      <section class="neu-surface rounded-3xl p-4 sm:p-6 space-y-5">
        <div class="flex items-center justify-between gap-3">
          <div>
            <h2 class="text-base sm:text-lg font-bold text-app-primary">
              {{ monthTitle() }}
            </h2>
            <p class="text-[11px] text-app-secondary">
              Días atribuidos al inicio de la sesión nocturna (8:30 PM – 2:00 AM)
            </p>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              (click)="shiftMonth(-1)"
              aria-label="Mes anterior"
              class="w-9 h-9 rounded-xl neu-btn flex items-center justify-center text-app-primary cursor-pointer"
            >
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <button
              type="button"
              (click)="shiftMonth(1)"
              aria-label="Mes siguiente"
              class="w-9 h-9 rounded-xl neu-btn flex items-center justify-center text-app-primary cursor-pointer"
            >
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>
        </div>

        <!-- Legend -->
        <div class="flex flex-wrap items-center gap-4 text-[11px] text-app-secondary">
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2.5 h-2.5 rounded-full bg-[#38bdf8] shadow-[0_0_6px_#38bdf8]"></span>
            Con uso de A/C
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="w-2.5 h-2.5 rounded-full bg-[#fbbf24]"></span>
            Día pico del mes
          </span>
        </div>

        <!-- Weekday Headers (Mon-Sun) -->
        <div class="grid grid-cols-7 gap-1.5 sm:gap-2 text-center text-[11px] font-semibold text-app-muted">
          @for (wd of ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']; track wd) {
            <div class="py-1">{{ wd }}</div>
          }
        </div>

        <!-- Day Cells -->
        <div class="grid grid-cols-7 gap-1.5 sm:gap-2">
          @for (cell of calendarCells(); track cell.iso) {
            <button
              type="button"
              (click)="selectDay(cell)"
              [disabled]="!cell.inCurrentMonth"
              class="min-h-[54px] sm:min-h-[66px] rounded-xl sm:rounded-2xl p-1.5 flex flex-col items-center justify-between transition-all neu-focus"
              [class]="
                !cell.inCurrentMonth
                  ? 'opacity-20 cursor-default'
                  : selectedIso() === cell.iso
                    ? 'neu-inset border border-[#38bdf8]/50 cursor-pointer'
                    : cell.aggregation
                      ? 'neu-surface-sm border border-[#38bdf8]/25 cursor-pointer hover:border-[#38bdf8]/45'
                      : 'neu-inset-sm opacity-75 hover:opacity-100 cursor-pointer'
              "
            >
              <div class="w-full flex items-center justify-between px-0.5">
                <span
                  class="text-[11px] font-mono-num"
                  [class]="
                    cell.isToday
                      ? 'text-app-accent font-bold'
                      : cell.aggregation
                        ? 'text-app-primary font-semibold'
                        : 'text-app-muted'
                  "
                >
                  {{ cell.dayNumber }}
                </span>

                @if (cell.isPeakOfMonth) {
                  <span class="w-1.5 h-1.5 rounded-full bg-[#fbbf24]" title="Día pico"></span>
                } @else if (cell.aggregation && cell.aggregation.totalKwh > 0) {
                  <span class="w-1.5 h-1.5 rounded-full bg-[#38bdf8]"></span>
                }
              </div>

              @if (cell.aggregation; as agg) {
                <span class="text-[10px] font-mono-num font-semibold text-app-accent leading-none">
                  {{ formatCompactKwh(agg.totalKwh) }}
                </span>
              } @else {
                <span class="text-[10px] text-transparent select-none">0</span>
              }
            </button>
          }
        </div>
      </section>

      <!-- Selected Day Summary -->
      @if (selectedAggregation(); as dayAgg) {
        <section class="neu-surface rounded-3xl p-5 sm:p-6 space-y-4 animate-view-enter">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 class="text-sm sm:text-base font-bold text-app-primary capitalize">
                {{ formatLongDate(dayAgg.date) }}
              </h3>
              <p class="text-[11px] text-app-secondary">
                {{ dayAgg.count === 1 ? '1 lectura registrada' : dayAgg.count + ' lecturas registradas' }}
              </p>
            </div>
            @if (dayAgg.hasReset && !dayAgg.isAllDirectDaily) {
              <span class="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#fbbf24]/15 text-app-amber">
                Incluye reinicio de medidor
              </span>
            }
          </div>

          <div
            class="grid gap-2.5 sm:gap-3"
            [class]="dayAgg.isAllDirectDaily ? 'grid-cols-2' : 'grid-cols-3'"
          >
            <div class="neu-inset rounded-2xl p-3">
              <div class="text-[10px] uppercase tracking-wider text-app-muted">Consumo</div>
              <div class="text-sm sm:text-base font-mono-num font-bold text-app-accent mt-1">
                {{ formatKwhVal(dayAgg.totalKwh) }} kWh
              </div>
            </div>
            <div class="neu-inset rounded-2xl p-3">
              <div class="text-[10px] uppercase tracking-wider text-app-muted">Costo</div>
              <div class="text-sm sm:text-base font-mono-num font-bold text-app-primary mt-1">
                {{ formatMoney(dayAgg.totalCost) }}
              </div>
            </div>
            @if (!dayAgg.isAllDirectDaily) {
              <div class="neu-inset rounded-2xl p-3">
                <div class="text-[10px] uppercase tracking-wider text-app-muted">Acumulado</div>
                <div class="text-sm sm:text-base font-mono-num font-semibold text-app-secondary mt-1">
                  {{ formatKwhVal(dayAgg.latestMeterReading) }}
                </div>
              </div>
            }
          </div>

          <!-- Reading breakdown & Photo thumbnails -->
          <div class="space-y-2.5">
            @for (item of dayAgg.readings; track item.id) {
              <div class="neu-inset-sm rounded-2xl p-3 flex items-center justify-between gap-3">
                <div class="min-w-0 space-y-0.5">
                  <div class="text-xs font-mono-num text-app-primary">
                    @if (item.is_meter_reset) {
                      Consumo diario: <span class="font-semibold text-app-accent">{{ formatKwhVal(item.kwh_delta) }} kWh</span>
                    } @else {
                      Medidor: <span class="font-semibold">{{ formatKwhVal(item.meter_reading) }} kWh</span>
                      <span class="text-app-accent ml-2">(+{{ formatKwhVal(item.kwh_delta) }} kWh)</span>
                    }
                  </div>
                  @if (item.notes) {
                    <p class="text-[11px] text-app-secondary truncate">{{ item.notes }}</p>
                  }
                </div>

                @if (item.signed_photo_url; as photoUrl) {
                  <button
                    type="button"
                    (click)="openPhoto.emit(photoUrl)"
                    class="shrink-0 w-12 h-12 rounded-xl overflow-hidden neu-btn p-0.5 cursor-pointer"
                    aria-label="Ampliar foto del medidor"
                  >
                    <img
                      [src]="photoUrl"
                      alt="Foto del medidor"
                      class="w-full h-full object-cover rounded-[10px]"
                    />
                  </button>
                }
              </div>
            }
          </div>
        </section>
      } @else if (selectedIso()) {
        <section class="neu-surface-sm rounded-2xl p-4 text-center text-xs text-app-muted">
          No hay lectura registrada para el {{ formatLongDate(selectedIso()!) }}.
        </section>
      }
    </div>
  `,
})
export class CalendarViewComponent {
  readonly tracker = inject(SupabaseTrackerService);
  readonly openPhoto = output<string>();

  private readonly now = new Date();
  readonly viewYear = signal<number>(this.now.getFullYear());
  readonly viewMonth = signal<number>(this.now.getMonth());
  readonly selectedIso = signal<string | null>(null);

  readonly monthTitle = computed(() =>
    formatMonthTitle(this.viewYear(), this.viewMonth()),
  );

  readonly aggregationByDate = computed(() => {
    const map = new Map<string, DailyAggregation>();
    for (const day of this.tracker.dailyAggregations()) {
      map.set(day.date, day);
    }
    return map;
  });

  readonly calendarCells = computed<CalendarDayCell[]>(() => {
    const year = this.viewYear();
    const month = this.viewMonth();
    const bounds = getMonthBoundsISO(year, month);
    const todayIso = formatLocalDateISO(new Date());
    const map = this.aggregationByDate();

    let peakDate: string | null = null;
    let peakVal = 0;
    for (const [date, agg] of map.entries()) {
      if (date >= bounds.start && date <= bounds.end && agg.totalKwh > peakVal) {
        peakVal = agg.totalKwh;
        peakDate = date;
      }
    }

    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const totalCells = Math.ceil((startOffset + bounds.totalDays) / 7) * 7;

    const cells: CalendarDayCell[] = [];
    for (let i = 0; i < totalCells; i += 1) {
      const dateObj = new Date(year, month, 1 - startOffset + i);
      const iso = formatLocalDateISO(dateObj);
      const inCurrentMonth = dateObj.getMonth() === month;
      const aggregation = inCurrentMonth ? (map.get(iso) ?? null) : null;

      cells.push({
        iso,
        dayNumber: dateObj.getDate(),
        inCurrentMonth,
        isToday: iso === todayIso,
        aggregation,
        isPeakOfMonth: Boolean(peakDate && iso === peakDate),
      });
    }

    return cells;
  });

  readonly selectedAggregation = computed<DailyAggregation | null>(() => {
    const iso = this.selectedIso();
    if (!iso) return null;
    return this.aggregationByDate().get(iso) ?? null;
  });

  shiftMonth(delta: number): void {
    const d = new Date(this.viewYear(), this.viewMonth() + delta, 1);
    this.viewYear.set(d.getFullYear());
    this.viewMonth.set(d.getMonth());
    this.selectedIso.set(null);
  }

  selectDay(cell: CalendarDayCell): void {
    if (!cell.inCurrentMonth) return;
    this.selectedIso.set(cell.iso);
  }

  formatCompactKwh(val: number): string {
    return val >= 10 ? val.toFixed(1) : val.toFixed(2);
  }

  formatKwhVal(val: number): string {
    return formatKwh(val, 2);
  }

  formatMoney(val: number): string {
    return formatCurrency(val, this.tracker.settings().currency_symbol);
  }

  formatLongDate(iso: string): string {
    return formatDisplayDate(iso, 'long');
  }
}
