export type UserRole = 'gestor' | 'consultor';

export type AppView = 'dashboard' | 'calendar' | 'reports' | 'history';

export type ReportPeriodFilter = 'current_month' | 'custom' | 'all';

export interface UserProfile {
  id: string;
  email: string | null;
  full_name: string | null;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface AppSettings {
  id: number;
  kwh_rate: number;
  currency_symbol: string;
  night_session_label: string;
  updated_at: string;
}

export interface MeterReading {
  id: string;
  reading_date: string;
  meter_reading: number;
  kwh_delta: number;
  rate_applied: number;
  cost: number;
  is_meter_reset: boolean;
  photo_path: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ReadingWithPhoto extends MeterReading {
  signed_photo_url: string | null;
}

export interface DailyAggregation {
  date: string;
  totalKwh: number;
  totalCost: number;
  latestMeterReading: number;
  count: number;
  hasReset: boolean;
  readings: ReadingWithPhoto[];
}

export interface PeakDaySummary {
  date: string;
  kwh: number;
  cost: number;
}

export interface DashboardKpis {
  lastReading: ReadingWithPhoto | null;
  monthTotalKwh: number;
  monthTotalCost: number;
  monthActiveDays: number;
  monthDailyAverageKwh: number;
  monthDailyAverageCost: number;
  projectedMonthEndKwh: number;
  projectedMonthEndCost: number;
  daysElapsedInMonth: number;
  totalDaysInMonth: number;
}

export interface PeriodReportSummary {
  label: string;
  startDate: string | null;
  endDate: string | null;
  totalKwh: number;
  totalCost: number;
  activeDays: number;
  dailyAverageKwh: number;
  dailyAverageCost: number;
  peakDay: PeakDaySummary | null;
  maxStreakDays: number;
  readingsCount: number;
}

export interface ReadingPreviewResult {
  deltaKwh: number;
  cost: number;
  requiresResetPrompt: boolean;
  isBaseline: boolean;
  previousReadingValue: number | null;
}

export interface CompressedPhotoResult {
  blob: Blob;
  previewUrl: string;
  sizeKb: number;
  width: number;
  height: number;
  mimeType: string;
}

export interface ParsedSheetData {
  fileName: string;
  sheetName: string;
  headers: string[];
  rows: unknown[][];
  suggestedDateCol: number;
  suggestedReadingCol: number;
  hasHeaderRow: boolean;
}

export interface ExcelColumnMapping {
  dateColumnIndex: number;
  readingColumnIndex: number;
  skipHeaderRow: boolean;
}

export interface ExcelPreviewRow {
  rowNumber: number;
  rawDate: string;
  rawReading: string;
  readingDate: string | null;
  meterReading: number | null;
  estimatedDelta: number;
  estimatedCost: number;
  isReset: boolean;
  error: string | null;
}

export interface ExcelImportPreviewResult {
  validRows: Array<{
    reading_date: string;
    meter_reading: number;
    is_meter_reset: boolean;
  }>;
  previewRows: ExcelPreviewRow[];
  invalidCount: number;
  resetCount: number;
}
