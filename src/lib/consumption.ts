import type {
  DailyAggregation,
  DashboardKpis,
  MeterReading,
  PeakDaySummary,
  PeriodReportSummary,
  ReadingPreviewResult,
  ReadingWithPhoto,
} from '../types/energy';

const SPANISH_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

const SPANISH_MONTHS_SHORT = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

const SPANISH_WEEKDAYS_SHORT = [
  'dom',
  'lun',
  'mar',
  'mié',
  'jue',
  'vie',
  'sáb',
] as const;

export function roundKwh(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function roundCost(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function formatKwh(value: number, decimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatCurrency(value: number, symbol = '$'): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `${symbol}${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatLocalDateISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDateISO(iso: string): Date {
  const parts = iso.split('-');
  const year = Number(parts[0] ?? 2026);
  const month = Number(parts[1] ?? 1);
  const day = Number(parts[2] ?? 1);
  return new Date(year, month - 1, day);
}

/**
 * Regla operativa nocturna (20:30 - 02:00):
 * El consumo de la noche corresponde al día en que inició la sesión (ayer).
 */
export function getSuggestedOperationalDate(now: Date = new Date()): string {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return formatLocalDateISO(yesterday);
}

export function formatDisplayDate(
  iso: string,
  style: 'short' | 'medium' | 'long' = 'medium',
): string {
  if (!iso) return '';
  const date = parseLocalDateISO(iso);
  const day = String(date.getDate()).padStart(2, '0');
  const monthIdx = date.getMonth();
  const year = date.getFullYear();

  if (style === 'short') {
    return `${day} ${SPANISH_MONTHS_SHORT[monthIdx] ?? ''}`;
  }
  if (style === 'long') {
    const weekday = SPANISH_WEEKDAYS_SHORT[date.getDay()] ?? '';
    return `${weekday}, ${date.getDate()} de ${SPANISH_MONTHS[monthIdx] ?? ''} de ${year}`;
  }
  return `${day} ${SPANISH_MONTHS_SHORT[monthIdx] ?? ''} ${year}`;
}

export function formatMonthTitle(year: number, monthIndex0: number): string {
  const monthName = SPANISH_MONTHS[monthIndex0] ?? '';
  return `${monthName.charAt(0).toUpperCase()}${monthName.slice(1)} ${year}`;
}

export function getMonthBoundsISO(year: number, monthIndex0: number): {
  start: string;
  end: string;
  totalDays: number;
} {
  const start = formatLocalDateISO(new Date(year, monthIndex0, 1));
  const lastDay = new Date(year, monthIndex0 + 1, 0);
  return {
    start,
    end: formatLocalDateISO(lastDay),
    totalDays: lastDay.getDate(),
  };
}

export function sortReadingsChronological<
  T extends { reading_date: string; created_at?: string; id?: string },
>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const dateCmp = a.reading_date.localeCompare(b.reading_date);
    if (dateCmp !== 0) return dateCmp;
    const createdCmp = (a.created_at ?? '').localeCompare(b.created_at ?? '');
    if (createdCmp !== 0) return createdCmp;
    return (a.id ?? '').localeCompare(b.id ?? '');
  });
}

export function sortReadingsNewestFirst<
  T extends { reading_date: string; created_at?: string; id?: string },
>(items: readonly T[]): T[] {
  return sortReadingsChronological(items).reverse();
}

export function findPreviousReading(
  readings: readonly MeterReading[],
  targetDate: string,
  excludeId?: string,
  targetCreatedAt?: string,
): MeterReading | null {
  const ordered = sortReadingsChronological(
    readings.filter((item) => item.id !== excludeId),
  );

  let previous: MeterReading | null = null;
  for (const item of ordered) {
    if (item.reading_date < targetDate) {
      previous = item;
      continue;
    }
    if (
      item.reading_date === targetDate &&
      targetCreatedAt &&
      item.created_at < targetCreatedAt
    ) {
      previous = item;
      continue;
    }
    if (item.reading_date === targetDate && !targetCreatedAt) {
      previous = item;
      continue;
    }
    break;
  }

  return previous;
}

export function calculateReadingPreview(params: {
  meterReading: number | null;
  previousMeterReading: number | null;
  isMeterReset: boolean;
  rate: number;
}): ReadingPreviewResult {
  const { meterReading, previousMeterReading, isMeterReset, rate } = params;
  const safeRate = rate > 0 ? rate : 0.25;

  if (meterReading === null || !Number.isFinite(meterReading) || meterReading < 0) {
    return {
      deltaKwh: 0,
      cost: 0,
      requiresResetPrompt: false,
      isBaseline: previousMeterReading === null,
      previousReadingValue: previousMeterReading,
    };
  }

  if (previousMeterReading === null) {
    const deltaKwh = isMeterReset ? roundKwh(meterReading) : 0;
    return {
      deltaKwh,
      cost: roundCost(deltaKwh * safeRate),
      requiresResetPrompt: false,
      isBaseline: true,
      previousReadingValue: null,
    };
  }

  if (meterReading < previousMeterReading) {
    if (!isMeterReset) {
      return {
        deltaKwh: 0,
        cost: 0,
        requiresResetPrompt: true,
        isBaseline: false,
        previousReadingValue: previousMeterReading,
      };
    }

    const deltaKwh = roundKwh(meterReading);
    return {
      deltaKwh,
      cost: roundCost(deltaKwh * safeRate),
      requiresResetPrompt: false,
      isBaseline: false,
      previousReadingValue: previousMeterReading,
    };
  }

  const deltaKwh = isMeterReset
    ? roundKwh(meterReading)
    : roundKwh(meterReading - previousMeterReading);

  return {
    deltaKwh,
    cost: roundCost(deltaKwh * safeRate),
    requiresResetPrompt: false,
    isBaseline: false,
    previousReadingValue: previousMeterReading,
  };
}

export interface RecalculatedReadingPatch {
  id: string;
  kwh_delta: number;
  rate_applied: number;
  cost: number;
  is_meter_reset: boolean;
  changed: boolean;
}

/**
 * Recalcula en estricto orden cronológico los deltas (kWh) y costos ($).
 * Garantiza ausencia de valores negativos incluso tras editar, borrar o importar fechas pasadas.
 */
export function recalculateChronologicalSeries(
  items: readonly MeterReading[],
  fallbackRate: number,
  overrideRate?: number,
): RecalculatedReadingPatch[] {
  const ordered = sortReadingsChronological(items);
  const safeFallback = fallbackRate > 0 ? fallbackRate : 0.25;
  const results: RecalculatedReadingPatch[] = [];

  for (let i = 0; i < ordered.length; i += 1) {
    const current = ordered[i];
    if (!current) continue;

    let nextDelta = 0;
    let effectiveReset = current.is_meter_reset;

    if (i === 0) {
      nextDelta = effectiveReset ? roundKwh(current.meter_reading) : 0;
    } else {
      const prev = ordered[i - 1];
      const prevValue = prev ? prev.meter_reading : 0;
      if (current.meter_reading < prevValue) {
        effectiveReset = true;
        nextDelta = roundKwh(current.meter_reading);
      } else if (effectiveReset) {
        nextDelta = roundKwh(current.meter_reading);
      } else {
        nextDelta = roundKwh(current.meter_reading - prevValue);
      }
    }

    const nextRate =
      overrideRate && overrideRate > 0
        ? overrideRate
        : current.rate_applied > 0
          ? current.rate_applied
          : safeFallback;

    const nextCost = roundCost(nextDelta * nextRate);

    const changed =
      Math.abs(nextDelta - current.kwh_delta) > 0.0005 ||
      Math.abs(nextRate - current.rate_applied) > 0.00005 ||
      Math.abs(nextCost - current.cost) > 0.00005 ||
      effectiveReset !== current.is_meter_reset;

    results.push({
      id: current.id,
      kwh_delta: nextDelta,
      rate_applied: nextRate,
      cost: nextCost,
      is_meter_reset: effectiveReset,
      changed,
    });
  }

  return results;
}

export function aggregateByDay(
  readings: readonly ReadingWithPhoto[],
): DailyAggregation[] {
  const ordered = sortReadingsChronological(readings);
  const byDate = new Map<string, DailyAggregation>();

  for (const reading of ordered) {
    const existing = byDate.get(reading.reading_date);
    if (!existing) {
      byDate.set(reading.reading_date, {
        date: reading.reading_date,
        totalKwh: roundKwh(reading.kwh_delta),
        totalCost: roundCost(reading.cost),
        latestMeterReading: reading.meter_reading,
        count: 1,
        hasReset: reading.is_meter_reset,
        readings: [reading],
      });
    } else {
      existing.totalKwh = roundKwh(existing.totalKwh + reading.kwh_delta);
      existing.totalCost = roundCost(existing.totalCost + reading.cost);
      existing.latestMeterReading = reading.meter_reading;
      existing.count += 1;
      existing.hasReset = existing.hasReset || reading.is_meter_reset;
      existing.readings.push(reading);
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function diffCalendarDaysUTC(isoA: string, isoB: string): number {
  const [yA, mA, dA] = isoA.split('-').map(Number);
  const [yB, mB, dB] = isoB.split('-').map(Number);
  const utcA = Date.UTC(yA ?? 2026, (mA ?? 1) - 1, dA ?? 1);
  const utcB = Date.UTC(yB ?? 2026, (mB ?? 1) - 1, dB ?? 1);
  return Math.round((utcB - utcA) / 86_400_000);
}

export function computeMaxStreakDays(days: readonly DailyAggregation[]): number {
  const activeDates = days
    .filter((day) => day.totalKwh > 0)
    .map((day) => day.date)
    .sort((a, b) => a.localeCompare(b));

  if (activeDates.length === 0) return 0;

  let maxStreak = 1;
  let currentStreak = 1;

  for (let i = 1; i < activeDates.length; i += 1) {
    const prevDate = activeDates[i - 1];
    const currDate = activeDates[i];
    if (!prevDate || !currDate) continue;

    if (diffCalendarDaysUTC(prevDate, currDate) === 1) {
      currentStreak += 1;
      if (currentStreak > maxStreak) {
        maxStreak = currentStreak;
      }
    } else {
      currentStreak = 1;
    }
  }

  return maxStreak;
}

export function computeDashboardKpis(
  readings: readonly ReadingWithPhoto[],
  referenceDate: Date = new Date(),
): DashboardKpis {
  const newestFirst = sortReadingsNewestFirst(readings);
  const lastReading = newestFirst[0] ?? null;

  const year = referenceDate.getFullYear();
  const monthIdx = referenceDate.getMonth();
  const monthPrefix = `${year}-${String(monthIdx + 1).padStart(2, '0')}`;
  const totalDaysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const daysElapsedInMonth = Math.max(1, referenceDate.getDate());

  const monthReadings = readings.filter((r) =>
    r.reading_date.startsWith(monthPrefix),
  );
  const monthDays = aggregateByDay(monthReadings);

  const monthTotalKwh = roundKwh(
    monthDays.reduce((acc, day) => acc + day.totalKwh, 0),
  );
  const monthTotalCost = roundCost(
    monthDays.reduce((acc, day) => acc + day.totalCost, 0),
  );

  const activeUsageDays = monthDays.filter((d) => d.totalKwh > 0);
  const monthActiveDays = activeUsageDays.length;

  const monthDailyAverageKwh =
    monthActiveDays > 0 ? roundKwh(monthTotalKwh / monthActiveDays) : 0;
  const monthDailyAverageCost =
    monthActiveDays > 0 ? roundCost(monthTotalCost / monthActiveDays) : 0;

  // Proyección basada en ritmo calendario transcurrido del mes actual
  const calendarDailyRateKwh = monthTotalKwh / daysElapsedInMonth;
  const calendarDailyRateCost = monthTotalCost / daysElapsedInMonth;

  return {
    lastReading,
    monthTotalKwh,
    monthTotalCost,
    monthActiveDays,
    monthDailyAverageKwh,
    monthDailyAverageCost,
    projectedMonthEndKwh: roundKwh(calendarDailyRateKwh * totalDaysInMonth),
    projectedMonthEndCost: roundCost(calendarDailyRateCost * totalDaysInMonth),
    daysElapsedInMonth,
    totalDaysInMonth,
  };
}

export function computePeriodReport(
  readings: readonly ReadingWithPhoto[],
  startDate: string | null,
  endDate: string | null,
  label: string,
): PeriodReportSummary {
  const filtered = readings.filter((item) => {
    if (startDate && item.reading_date < startDate) return false;
    if (endDate && item.reading_date > endDate) return false;
    return true;
  });

  const days = aggregateByDay(filtered);
  const totalKwh = roundKwh(days.reduce((acc, d) => acc + d.totalKwh, 0));
  const totalCost = roundCost(days.reduce((acc, d) => acc + d.totalCost, 0));

  const activeUsageDays = days.filter((d) => d.totalKwh > 0);
  const activeDays = activeUsageDays.length;

  const dailyAverageKwh = activeDays > 0 ? roundKwh(totalKwh / activeDays) : 0;
  const dailyAverageCost = activeDays > 0 ? roundCost(totalCost / activeDays) : 0;

  let peakDay: PeakDaySummary | null = null;
  for (const day of activeUsageDays) {
    if (!peakDay || day.totalKwh >= peakDay.kwh) {
      peakDay = {
        date: day.date,
        kwh: day.totalKwh,
        cost: day.totalCost,
      };
    }
  }

  return {
    label,
    startDate,
    endDate,
    totalKwh,
    totalCost,
    activeDays,
    dailyAverageKwh,
    dailyAverageCost,
    peakDay,
    maxStreakDays: computeMaxStreakDays(days),
    readingsCount: filtered.length,
  };
}
