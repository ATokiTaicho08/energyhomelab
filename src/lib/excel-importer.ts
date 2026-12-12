import type {
  ExcelColumnMapping,
  ExcelImportPreviewResult,
  ExcelPreviewRow,
  MeterReading,
  ParsedSheetData,
} from '../types/energy';
import {
  formatLocalDateISO,
  roundCost,
  roundKwh,
  sortReadingsChronological,
} from './consumption';

const DATE_HEADER_PATTERNS = ['fecha', 'date', 'dia', 'día', 'sesion', 'sesión', 'periodo'];
const READING_HEADER_PATTERNS = [
  'consumo',
  'consumption',
  'diario',
  'lectura',
  'acumulad',
  'kwh',
  'medidor',
  'reading',
  'meter',
  'contador',
  'valor',
];

function columnLetter(index: number): string {
  return `Columna ${String.fromCharCode(65 + (index % 26))}`;
}

function detectSuggestedColumns(headers: readonly string[]): {
  dateCol: number;
  readingCol: number;
  hasHeaderRow: boolean;
} {
  let dateCol = -1;
  let readingCol = -1;

  headers.forEach((header, idx) => {
    const normalized = header.toLowerCase().trim();
    if (!normalized) return;

    if (
      dateCol === -1 &&
      DATE_HEADER_PATTERNS.some((pattern) => normalized.includes(pattern))
    ) {
      dateCol = idx;
    }
    if (
      readingCol === -1 &&
      READING_HEADER_PATTERNS.some((pattern) => normalized.includes(pattern))
    ) {
      readingCol = idx;
    }
  });

  const hasHeaderRow = dateCol !== -1 || readingCol !== -1;

  return {
    dateCol: dateCol !== -1 ? dateCol : 0,
    readingCol: readingCol !== -1 ? readingCol : headers.length > 1 ? 1 : 0,
    hasHeaderRow,
  };
}

export async function parseSpreadsheetFile(file: File): Promise<ParsedSheetData> {
  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
  const sheetName = workbook.SheetNames[0];

  if (!sheetName) {
    throw new Error('El archivo no contiene hojas válidas.');
  }

  const worksheet = workbook.Sheets[sheetName];
  if (!worksheet) {
    throw new Error('No se pudo leer la primera hoja del archivo.');
  }

  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    raw: true,
    defval: '',
  });

  const nonEmptyRows = rawRows.filter((row) =>
    Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== ''),
  );

  if (nonEmptyRows.length === 0) {
    throw new Error('La hoja seleccionada está vacía.');
  }

  const maxCols = nonEmptyRows.reduce((max, row) => Math.max(max, row.length), 0);
  const firstRow = nonEmptyRows[0] ?? [];
  const headers: string[] = [];

  for (let i = 0; i < maxCols; i += 1) {
    const cellText = String(firstRow[i] ?? '').trim();
    headers.push(cellText || columnLetter(i));
  }

  const detection = detectSuggestedColumns(headers);

  return {
    fileName: file.name,
    sheetName,
    headers,
    rows: nonEmptyRows,
    suggestedDateCol: detection.dateCol,
    suggestedReadingCol: detection.readingCol,
    hasHeaderRow: detection.hasHeaderRow,
  };
}

function toISODateParts(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return null;
  }
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const candidate = new Date(year, month - 1, day);
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day
  ) {
    return null;
  }
  return formatLocalDateISO(candidate);
}

export async function parseExcelDateValue(raw: unknown): Promise<string | null> {
  if (raw === null || raw === undefined || raw === '') return null;

  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const XLSX = await import('xlsx');
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return toISODateParts(parsed.y, parsed.m, parsed.d);
    }
    return null;
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return formatLocalDateISO(raw);
  }

  const text = String(raw).trim();
  if (!text) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    return toISODateParts(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
    );
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:\s.*)?$/);
  if (dmyMatch) {
    const first = Number(dmyMatch[1]);
    const second = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    // Si el segundo supera 12 asumimos formato MM/DD/YYYY; por defecto DD/MM/YYYY
    if (second > 12 && first <= 12) {
      return toISODateParts(year, first, second);
    }
    return toISODateParts(year, second, first);
  }

  return null;
}

export function parseMeterReadingNumber(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? roundKwh(raw) : null;
  }

  const cleaned = String(raw ?? '')
    .replace(/kwh/gi, '')
    .replace(/[^\d.,-]/g, '')
    .trim();

  if (!cleaned) return null;

  let normalized = cleaned;
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');

  if (hasComma && hasDot) {
    // Determinar separador decimal según cuál aparezca último
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (hasComma && !hasDot) {
    normalized = cleaned.replace(',', '.');
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? roundKwh(parsed) : null;
}

export async function buildExcelImportPreview(
  sheet: ParsedSheetData,
  mapping: ExcelColumnMapping,
  existingReadings: readonly MeterReading[],
  rate: number,
): Promise<ExcelImportPreviewResult> {
  const startIndex = mapping.skipHeaderRow ? 1 : 0;
  const safeRate = rate > 0 ? rate : 0.25;

  const parsedEntries: Array<{
    rowNumber: number;
    rawDate: string;
    rawReading: string;
    readingDate: string | null;
    meterReading: number | null;
    error: string | null;
  }> = [];

  for (let i = startIndex; i < sheet.rows.length; i += 1) {
    const row = sheet.rows[i] ?? [];
    const rawDateCell = row[mapping.dateColumnIndex] ?? '';
    const rawReadingCell = row[mapping.readingColumnIndex] ?? '';

    const rawDate = String(rawDateCell).trim();
    const rawReading = String(rawReadingCell).trim();

    if (!rawDate && !rawReading) continue;

    const readingDate = await parseExcelDateValue(rawDateCell);
    const meterReading = parseMeterReadingNumber(rawReadingCell);

    let error: string | null = null;
    if (!readingDate) {
      error = 'Fecha inválida';
    } else if (meterReading === null) {
      error =
        mapping.importMode === 'daily'
          ? 'Consumo kWh inválido'
          : 'Lectura kWh inválida';
    }

    parsedEntries.push({
      rowNumber: i + 1,
      rawDate,
      rawReading,
      readingDate,
      meterReading,
      error,
    });
  }

  // Combinar lecturas existentes con las filas válidas para previsualizar deltas cronológicos reales
  const validSource = parsedEntries
    .filter(
      (entry): entry is typeof entry & { readingDate: string; meterReading: number } =>
        entry.error === null &&
        entry.readingDate !== null &&
        entry.meterReading !== null,
    )
    .map((entry, idx) => ({
      tempKey: `import-${entry.rowNumber}-${idx}`,
      rowNumber: entry.rowNumber,
      reading_date: entry.readingDate,
      meter_reading: entry.meterReading,
      created_at: `9999-${String(idx).padStart(6, '0')}`,
      isExisting: false,
    }));

  const computedByKey = new Map<
    string,
    { delta: number; cost: number; isReset: boolean }
  >();

  let resetCount = 0;

  if (mapping.importMode === 'daily') {
    // Modo consumo diario: cada fila representa el consumo directo del día (sin restar la fila anterior)
    for (const entry of validSource) {
      const delta = roundKwh(entry.meter_reading);
      computedByKey.set(entry.tempKey, {
        delta,
        cost: roundCost(delta * safeRate),
        isReset: true,
      });
    }
  } else {
    const combined = sortReadingsChronological([
      ...existingReadings.map((r) => ({
        tempKey: r.id,
        rowNumber: -1,
        reading_date: r.reading_date,
        meter_reading: r.meter_reading,
        created_at: r.created_at,
        isExisting: true,
      })),
      ...validSource,
    ]);

    for (let i = 0; i < combined.length; i += 1) {
      const current = combined[i];
      if (!current) continue;

      let delta = 0;
      let isReset = false;

      if (i === 0) {
        delta = 0;
      } else {
        const prev = combined[i - 1];
        const prevVal = prev ? prev.meter_reading : 0;
        if (current.meter_reading < prevVal) {
          isReset = true;
          delta = roundKwh(current.meter_reading);
        } else {
          delta = roundKwh(current.meter_reading - prevVal);
        }
      }

      if (!current.isExisting) {
        if (isReset) resetCount += 1;
        computedByKey.set(current.tempKey, {
          delta,
          cost: roundCost(delta * safeRate),
          isReset,
        });
      }
    }
  }

  let validSeq = 0;
  const previewRows: ExcelPreviewRow[] = parsedEntries.map((entry) => {
    if (entry.error || entry.readingDate === null || entry.meterReading === null) {
      return {
        rowNumber: entry.rowNumber,
        rawDate: entry.rawDate,
        rawReading: entry.rawReading,
        readingDate: entry.readingDate,
        meterReading: entry.meterReading,
        estimatedDelta: 0,
        estimatedCost: 0,
        isReset: false,
        error: entry.error,
      };
    }

    const tempKey = `import-${entry.rowNumber}-${validSeq}`;
    validSeq += 1;
    const computed = computedByKey.get(tempKey);

    return {
      rowNumber: entry.rowNumber,
      rawDate: entry.rawDate,
      rawReading: entry.rawReading,
      readingDate: entry.readingDate,
      meterReading: entry.meterReading,
      estimatedDelta: computed?.delta ?? 0,
      estimatedCost: computed?.cost ?? 0,
      isReset: computed?.isReset ?? false,
      error: null,
    };
  });

  const validRows = previewRows
    .filter(
      (row): row is ExcelPreviewRow & { readingDate: string; meterReading: number } =>
        row.error === null && row.readingDate !== null && row.meterReading !== null,
    )
    .map((row) => ({
      reading_date: row.readingDate,
      meter_reading: row.meterReading,
      is_meter_reset: row.isReset,
    }));

  return {
    validRows,
    previewRows,
    invalidCount: previewRows.filter((r) => r.error !== null).length,
    resetCount,
  };
}
