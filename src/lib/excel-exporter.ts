import type { MeterReading } from '../types/energy';
import {
  formatLocalDateISO,
  roundCost,
  roundKwh,
  sortReadingsChronological,
} from './consumption';

export type HistoryExportFormat = 'csv' | 'xlsx';

interface ExportRow {
  Fecha: string;
  'Consumo (kWh)': number;
  'Tarifa ($/kWh)': number;
  Costo: number;
  Tipo: string;
  'Lectura medidor (kWh)': number | string;
  Notas: string;
}

const EXPORT_HEADERS: ReadonlyArray<keyof ExportRow> = [
  'Fecha',
  'Consumo (kWh)',
  'Tarifa ($/kWh)',
  'Costo',
  'Tipo',
  'Lectura medidor (kWh)',
  'Notas',
];

export function buildExportRows(readings: readonly MeterReading[]): ExportRow[] {
  return sortReadingsChronological(readings).map((item) => ({
    Fecha: item.reading_date,
    'Consumo (kWh)': roundKwh(item.kwh_delta),
    'Tarifa ($/kWh)': roundCost(item.rate_applied),
    Costo: roundCost(item.cost),
    Tipo: item.is_meter_reset ? 'Consumo diario' : 'Lectura acumulada',
    'Lectura medidor (kWh)': item.is_meter_reset ? '' : roundKwh(item.meter_reading),
    Notas: item.notes ?? '',
  }));
}

function escapeCsvCell(value: string | number): string {
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildReadingsCsvContent(readings: readonly MeterReading[]): string {
  const rows = buildExportRows(readings);
  const lines = [
    EXPORT_HEADERS.map(escapeCsvCell).join(','),
    ...rows.map((row) => EXPORT_HEADERS.map((key) => escapeCsvCell(row[key])).join(',')),
  ];
  // UTF-8 BOM para que Excel reconozca tildes y ñ automáticamente
  return `\uFEFF${lines.join('\r\n')}`;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportReadingsHistory(
  readings: readonly MeterReading[],
  format: HistoryExportFormat,
): Promise<void> {
  if (readings.length === 0) {
    throw new Error('No hay lecturas para exportar.');
  }

  const dateStamp = formatLocalDateISO(new Date());

  if (format === 'csv') {
    const csvContent = buildReadingsCsvContent(readings);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, `historial-climawatt-${dateStamp}.csv`);
    return;
  }

  const XLSX = await import('xlsx');
  const rows = buildExportRows(readings);
  const worksheet = XLSX.utils.json_to_sheet(rows, {
    header: [...EXPORT_HEADERS],
  });
  worksheet['!cols'] = [
    { wch: 12 },
    { wch: 15 },
    { wch: 15 },
    { wch: 12 },
    { wch: 18 },
    { wch: 22 },
    { wch: 32 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Historial');

  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, `historial-climawatt-${dateStamp}.xlsx`);
}
