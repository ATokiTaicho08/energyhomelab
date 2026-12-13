import { Component, inject, output, signal } from '@angular/core';
import { SupabaseTrackerService } from '../services/supabase-tracker.service';
import {
  formatCurrency,
  formatDisplayDate,
  formatKwh,
} from '../lib/consumption';
import {
  buildExcelImportPreview,
  parseSpreadsheetFile,
} from '../lib/excel-importer';
import {
  exportReadingsHistory,
  type HistoryExportFormat,
} from '../lib/excel-exporter';
import type {
  ExcelImportPreviewResult,
  ParsedSheetData,
  ReadingInputMode,
  ReadingWithPhoto,
} from '../types/energy';

@Component({
  selector: 'app-history-view',
  template: `
    <div class="space-y-5 animate-view-enter">
      <!-- Top Bar -->
      <section class="neu-surface rounded-3xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 class="text-base sm:text-lg font-bold text-app-primary">
            Historial de lecturas
          </h2>
          <p class="text-xs text-app-secondary">
            {{ readings().length }} registros ordenados del más reciente al más antiguo
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          @if (readings().length > 0) {
            <button
              type="button"
              [disabled]="exportingFormat() !== null"
              (click)="exportHistory('csv')"
              class="px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-app-primary neu-btn inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <svg class="w-4 h-4 text-app-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>{{ exportingFormat() === 'csv' ? 'Exportando...' : 'Exportar CSV' }}</span>
            </button>

            <button
              type="button"
              [disabled]="exportingFormat() !== null"
              (click)="exportHistory('xlsx')"
              class="px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-app-primary neu-btn inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <svg class="w-4 h-4 text-app-emerald" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <polyline points="9 15 12 18 15 15" />
                <line x1="12" y1="12" x2="12" y2="18" />
              </svg>
              <span>{{ exportingFormat() === 'xlsx' ? 'Exportando...' : 'Exportar Excel' }}</span>
            </button>
          }

          @if (tracker.isGestor()) {
            <button
              type="button"
              (click)="openImportModal()"
              class="px-4 py-2.5 rounded-2xl text-xs font-semibold text-app-accent neu-btn inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="12" y1="18" x2="12" y2="12" />
                <line x1="9" y1="15" x2="15" y2="15" />
              </svg>
              <span>Importar Excel / CSV</span>
            </button>
          }
        </div>
      </section>

      <!-- Empty State -->
      @if (readings().length === 0) {
        <section class="neu-surface rounded-3xl p-8 text-center space-y-2">
          <p class="text-sm font-medium text-app-primary">Sin registros todavía</p>
          <p class="text-xs text-app-muted">
            {{
              tracker.isGestor()
                ? 'Usa el botón Registrar o importa un archivo histórico Excel/CSV.'
                : 'Aún no hay lecturas publicadas por el Gestor.'
            }}
          </p>
        </section>
      } @else {
        <!-- Responsive List -->
        <section class="space-y-3">
          @for (item of readings(); track item.id) {
            <article class="neu-surface-sm rounded-2xl p-4 flex items-center justify-between gap-3">
              <!-- Left: Photo Thumb + Info -->
              <div class="flex items-center gap-3.5 min-w-0">
                @if (item.signed_photo_url; as photoUrl) {
                  <button
                    type="button"
                    (click)="openPhoto.emit(photoUrl)"
                    aria-label="Ampliar foto del medidor"
                    class="w-12 h-12 rounded-xl overflow-hidden neu-btn p-0.5 shrink-0 cursor-pointer"
                  >
                    <img
                      [src]="photoUrl"
                      alt="Lectura del medidor"
                      class="w-full h-full object-cover rounded-[10px]"
                    />
                  </button>
                } @else {
                  <div class="w-12 h-12 rounded-xl neu-inset-sm flex items-center justify-center shrink-0 text-app-muted">
                    <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
                      <path d="M13 2L4.5 13.5H11L10 22L19.5 10.5H13L13 2Z" />
                    </svg>
                  </div>
                }

                <div class="min-w-0 space-y-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="text-xs sm:text-sm font-semibold text-app-primary">
                      {{ formatMedDate(item.reading_date) }}
                    </span>
                    @if (item.is_meter_reset) {
                      <span class="px-2 py-0.5 rounded-full bg-[#38bdf8]/12 text-app-accent text-[10px] font-semibold">
                        Consumo diario
                      </span>
                    }
                  </div>
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono-num text-app-secondary">
                    @if (!item.is_meter_reset) {
                      <span>Medidor: {{ formatKwhVal(item.meter_reading) }} kWh</span>
                    }
                    <span class="text-app-muted">Tarifa {{ formatMoney(item.rate_applied) }}</span>
                  </div>
                  @if (item.notes) {
                    <p class="text-[11px] text-app-muted truncate max-w-[240px] sm:max-w-md">
                      {{ item.notes }}
                    </p>
                  }
                </div>
              </div>

              <!-- Right: Delta + Cost + Gestor Actions -->
              <div class="flex items-center gap-3 shrink-0">
                <div class="text-right font-mono-num">
                  <div class="text-sm sm:text-base font-bold text-app-accent">
                    +{{ formatKwhVal(item.kwh_delta) }} <span class="text-[11px]">kWh</span>
                  </div>
                  <div class="text-xs text-app-primary">
                    {{ formatMoney(item.cost) }}
                  </div>
                </div>

                @if (tracker.isGestor()) {
                  <div class="flex flex-col sm:flex-row gap-1.5">
                    <button
                      type="button"
                      (click)="editReading.emit(item)"
                      aria-label="Editar lectura"
                      class="w-8 h-8 rounded-lg neu-btn flex items-center justify-center text-app-secondary hover:text-app-accent cursor-pointer"
                    >
                      <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
                        <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      (click)="confirmDeleteTarget.set(item)"
                      aria-label="Eliminar lectura"
                      class="w-8 h-8 rounded-lg neu-btn flex items-center justify-center text-app-secondary hover:text-app-rose cursor-pointer"
                    >
                      <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                        <path d="M10 11v6M14 11v6" />
                      </svg>
                    </button>
                  </div>
                }
              </div>
            </article>
          }
        </section>
      }

      <!-- Delete Confirmation Modal (Gestor only) -->
      @if (confirmDeleteTarget(); as target) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="del-title"
          (click)="confirmDeleteTarget.set(null)"
        >
          <div
            class="w-full max-w-sm neu-surface rounded-3xl p-6 space-y-4 animate-modal-enter"
            (click)="$event.stopPropagation()"
          >
            <h3 id="del-title" class="text-base font-bold text-app-primary">
              ¿Eliminar esta lectura?
            </h3>
            <p class="text-xs text-app-secondary leading-relaxed">
              Se eliminará el registro del <span class="text-app-primary font-semibold">{{ formatMedDate(target.reading_date) }}</span> ({{ formatKwhVal(target.meter_reading) }} kWh) y se recalcularán automáticamente los deltas cronológicos posteriores.
            </p>
            <div class="flex gap-3 pt-1">
              <button
                type="button"
                (click)="confirmDeleteTarget.set(null)"
                class="flex-1 py-2.5 rounded-xl text-xs font-semibold text-app-secondary neu-btn cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                [disabled]="tracker.busy()"
                (click)="executeDelete(target)"
                class="flex-1 py-2.5 rounded-xl text-xs font-semibold text-app-rose neu-btn border border-[#fb7185]/35 cursor-pointer disabled:opacity-50"
              >
                {{ tracker.busy() ? 'Eliminando...' : 'Eliminar' }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Excel / CSV Importer Modal (Gestor only) -->
      @if (importOpen() && tracker.isGestor()) {
        <div
          class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-title"
          (click)="onImportBackdropClick($event)"
        >
          <div
            class="w-full sm:max-w-2xl max-h-[92dvh] overflow-y-auto neu-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-5 animate-modal-enter"
            (click)="$event.stopPropagation()"
          >
            <div class="flex items-start justify-between gap-3">
              <div>
                <h3 id="import-title" class="text-base sm:text-lg font-bold text-app-primary">
                  Importar histórico desde Excel / CSV
                </h3>
                <p class="text-xs text-app-secondary">
                  Mapea Fecha y Consumo diario o Lectura acumulada; el sistema ordena y calcula costos automáticamente.
                </p>
              </div>
              <button
                type="button"
                (click)="importOpen.set(false)"
                aria-label="Cerrar importador"
                class="w-9 h-9 rounded-xl neu-btn flex items-center justify-center text-app-secondary hover:text-app-primary cursor-pointer"
              >
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            <!-- File Input -->
            <label class="block neu-inset rounded-2xl p-5 text-center border border-dashed border-[#38bdf8]/35 cursor-pointer hover:border-[#38bdf8]/65 transition-colors">
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                class="sr-only"
                (change)="onExcelFileSelected($event)"
              />
              <div class="space-y-1.5">
                <div class="text-xs font-semibold text-app-accent">
                  {{ parsedSheet() ? parsedSheet()!.fileName : 'Seleccionar archivo .xlsx, .xls o .csv' }}
                </div>
                <p class="text-[11px] text-app-muted">
                  @if (parsedSheet(); as sheet) {
                    Hoja "{{ sheet.sheetName }}" · {{ sheet.rows.length }} filas detectadas
                  } @else {
                    Se procesará localmente en tu navegador antes de guardar en Supabase
                  }
                </p>
              </div>
            </label>

            @if (parsingFile()) {
              <div class="text-xs text-center text-app-accent">Leyendo hoja de cálculo...</div>
            }

            @if (parsedSheet(); as sheet) {
              <!-- Import Mode Switch -->
              <div class="space-y-1.5">
                <span class="block text-xs font-medium text-app-secondary">
                  Tipo de valor en la columna kWh
                </span>
                <div class="grid grid-cols-2 gap-1.5 p-1 rounded-xl neu-inset-sm" role="group" aria-label="Tipo de dato a importar">
                  <button
                    type="button"
                    (click)="setImportMode('daily')"
                    class="py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer neu-focus"
                    [class]="
                      importMode() === 'daily'
                        ? 'neu-surface-sm text-app-accent'
                        : 'text-app-secondary hover:text-app-primary'
                    "
                  >
                    Consumo diario (kWh)
                  </button>
                  <button
                    type="button"
                    (click)="setImportMode('accumulated')"
                    class="py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer neu-focus"
                    [class]="
                      importMode() === 'accumulated'
                        ? 'neu-surface-sm text-app-accent'
                        : 'text-app-secondary hover:text-app-primary'
                    "
                  >
                    Lectura acumulada
                  </button>
                </div>
                <p class="text-[11px] text-app-muted">
                  {{
                    importMode() === 'daily'
                      ? 'Cada fila se toma como el consumo exacto de ese día (sin restar la fila anterior).'
                      : 'Cada fila es la lectura total del medidor; el consumo diario se calcula por diferencia.'
                  }}
                </p>
              </div>

              <!-- Column Mapping -->
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label for="map-date" class="block text-xs font-medium text-app-secondary mb-1.5">
                    Columna de Fecha
                  </label>
                  <select
                    id="map-date"
                    [value]="dateColIdx()"
                    (change)="onDateColChange($event)"
                    class="w-full px-3.5 py-2.5 rounded-xl text-xs neu-input"
                  >
                    @for (header of sheet.headers; track $index) {
                      <option [value]="$index">{{ header }}</option>
                    }
                  </select>
                </div>

                <div>
                  <label for="map-reading" class="block text-xs font-medium text-app-secondary mb-1.5">
                    {{
                      importMode() === 'daily'
                        ? 'Columna de Consumo Diario (kWh)'
                        : 'Columna de Lectura Acumulada (kWh)'
                    }}
                  </label>
                  <select
                    id="map-reading"
                    [value]="readingColIdx()"
                    (change)="onReadingColChange($event)"
                    class="w-full px-3.5 py-2.5 rounded-xl text-xs neu-input"
                  >
                    @for (header of sheet.headers; track $index) {
                      <option [value]="$index">{{ header }}</option>
                    }
                  </select>
                </div>
              </div>

              <label class="inline-flex items-center gap-2 text-xs text-app-secondary cursor-pointer">
                <input
                  type="checkbox"
                  [checked]="skipHeaderRow()"
                  (change)="onSkipHeaderToggle($event)"
                  class="accent-[#38bdf8]"
                />
                <span>La primera fila contiene encabezados</span>
              </label>

              <!-- Preview Table -->
              @if (previewResult(); as preview) {
                <div class="space-y-2.5">
                  <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span class="font-medium text-app-primary">
                      Vista previa (primeras {{ MathMin(preview.previewRows.length, 8) }} de {{ preview.previewRows.length }} filas)
                    </span>
                    <div class="flex items-center gap-3 text-[11px]">
                      <span class="text-app-emerald">{{ preview.validRows.length }} válidas</span>
                      @if (preview.resetCount > 0) {
                        <span class="text-app-amber">{{ preview.resetCount }} reinicios</span>
                      }
                      @if (preview.invalidCount > 0) {
                        <span class="text-app-rose">{{ preview.invalidCount }} omitidas</span>
                      }
                    </div>
                  </div>

                  <div class="neu-inset rounded-2xl overflow-x-auto">
                    <table class="w-full text-left text-[11px] font-mono-num">
                      <thead class="text-app-muted border-b border-app-divider">
                        <tr>
                          <th class="px-3 py-2.5">#</th>
                          <th class="px-3 py-2.5">Fecha</th>
                          @if (importMode() === 'accumulated') {
                            <th class="px-3 py-2.5">Lectura</th>
                          }
                          <th class="px-3 py-2.5">{{ importMode() === 'daily' ? 'Consumo' : 'Delta' }}</th>
                          <th class="px-3 py-2.5">Costo</th>
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-[var(--border-divider)]">
                        @for (row of preview.previewRows.slice(0, 8); track row.rowNumber) {
                          <tr>
                            <td class="px-3 py-2 text-app-muted">{{ row.rowNumber }}</td>
                            <td class="px-3 py-2">
                              @if (row.readingDate) {
                                <span class="text-app-primary">{{ row.readingDate }}</span>
                              } @else {
                                <span class="text-app-rose">{{ row.rawDate || '—' }} ({{ row.error }})</span>
                              }
                            </td>
                            @if (importMode() === 'accumulated') {
                              <td class="px-3 py-2">
                                @if (row.meterReading !== null) {
                                  <span class="text-app-primary">{{ formatKwhVal(row.meterReading) }}</span>
                                } @else {
                                  <span class="text-app-rose">{{ row.rawReading || '—' }}</span>
                                }
                              </td>
                            }
                            <td class="px-3 py-2 text-app-accent">
                              @if (!row.error) {
                                +{{ formatKwhVal(row.estimatedDelta) }}
                                @if (importMode() === 'accumulated' && row.isReset) {
                                  <span class="text-app-amber">(R)</span>
                                }
                              } @else {
                                <span class="text-app-rose">{{ row.rawReading || '—' }}</span>
                              }
                            </td>
                            <td class="px-3 py-2 text-app-secondary">
                              {{ !row.error ? formatMoney(row.estimatedCost) : '—' }}
                            </td>
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                </div>
              }
            }

            @if (importError()) {
              <div role="alert" class="neu-inset-sm rounded-xl px-3.5 py-2 text-xs text-app-rose">
                {{ importError() }}
              </div>
            }

            <div class="flex gap-3 pt-1">
              <button
                type="button"
                (click)="importOpen.set(false)"
                class="flex-1 py-3 rounded-2xl text-sm font-semibold text-app-secondary neu-btn cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                [disabled]="tracker.busy() || !previewResult() || previewResult()!.validRows.length === 0"
                (click)="confirmImport()"
                class="flex-[1.5] py-3 rounded-2xl text-sm font-semibold neu-btn-accent cursor-pointer disabled:opacity-45"
              >
                @if (tracker.busy()) {
                  Importando...
                } @else {
                  Confirmar importación ({{ previewResult()?.validRows?.length ?? 0 }})
                }
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class HistoryViewComponent {
  readonly tracker = inject(SupabaseTrackerService);

  readonly editReading = output<ReadingWithPhoto>();
  readonly openPhoto = output<string>();
  readonly toast = output<string>();

  readonly readings = this.tracker.readingsNewestFirst;
  readonly confirmDeleteTarget = signal<ReadingWithPhoto | null>(null);
  readonly exportingFormat = signal<HistoryExportFormat | null>(null);

  // Excel import state
  readonly importOpen = signal<boolean>(false);
  readonly parsingFile = signal<boolean>(false);
  readonly parsedSheet = signal<ParsedSheetData | null>(null);
  readonly dateColIdx = signal<number>(0);
  readonly readingColIdx = signal<number>(1);
  readonly skipHeaderRow = signal<boolean>(true);
  readonly importMode = signal<ReadingInputMode>('daily');
  readonly previewResult = signal<ExcelImportPreviewResult | null>(null);
  readonly importError = signal<string | null>(null);

  MathMin(a: number, b: number): number {
    return Math.min(a, b);
  }

  openImportModal(): void {
    this.importError.set(null);
    this.parsedSheet.set(null);
    this.previewResult.set(null);
    this.importMode.set('daily');
    this.importOpen.set(true);
  }

  onImportBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.importOpen.set(false);
    }
  }

  async onExcelFileSelected(event: Event): Promise<void> {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file) return;

    this.parsingFile.set(true);
    this.importError.set(null);

    try {
      const sheet = await parseSpreadsheetFile(file);
      this.parsedSheet.set(sheet);
      this.dateColIdx.set(sheet.suggestedDateCol);
      this.readingColIdx.set(sheet.suggestedReadingCol);
      this.skipHeaderRow.set(sheet.hasHeaderRow);
      await this.refreshImportPreview();
    } catch (err) {
      this.importError.set(
        err instanceof Error ? err.message : 'No se pudo procesar el archivo.',
      );
    } finally {
      this.parsingFile.set(false);
    }
  }

  onDateColChange(event: Event): void {
    this.dateColIdx.set(Number((event.target as HTMLSelectElement).value));
    void this.refreshImportPreview();
  }

  onReadingColChange(event: Event): void {
    this.readingColIdx.set(Number((event.target as HTMLSelectElement).value));
    void this.refreshImportPreview();
  }

  onSkipHeaderToggle(event: Event): void {
    this.skipHeaderRow.set((event.target as HTMLInputElement).checked);
    void this.refreshImportPreview();
  }

  setImportMode(mode: ReadingInputMode): void {
    this.importMode.set(mode);
    void this.refreshImportPreview();
  }

  private async refreshImportPreview(): Promise<void> {
    const sheet = this.parsedSheet();
    if (!sheet) return;

    const preview = await buildExcelImportPreview(
      sheet,
      {
        dateColumnIndex: this.dateColIdx(),
        readingColumnIndex: this.readingColIdx(),
        skipHeaderRow: this.skipHeaderRow(),
        importMode: this.importMode(),
      },
      this.tracker.readings(),
      this.tracker.settings().kwh_rate,
    );
    this.previewResult.set(preview);
  }

  async confirmImport(): Promise<void> {
    const preview = this.previewResult();
    if (!preview || preview.validRows.length === 0) return;

    this.importError.set(null);
    try {
      const count = await this.tracker.importReadingsBatch(preview.validRows);
      this.importOpen.set(false);
      this.toast.emit(`${count} lecturas importadas y recalculadas.`);
    } catch (err) {
      this.importError.set(
        err instanceof Error ? err.message : 'Error al importar en Supabase.',
      );
    }
  }

  async exportHistory(format: HistoryExportFormat): Promise<void> {
    if (this.readings().length === 0 || this.exportingFormat() !== null) return;

    this.exportingFormat.set(format);
    try {
      await exportReadingsHistory(this.readings(), format);
      this.toast.emit(
        format === 'csv'
          ? 'Historial exportado en CSV.'
          : 'Historial exportado en Excel (.xlsx).',
      );
    } catch (err) {
      this.toast.emit(
        err instanceof Error ? err.message : 'No se pudo exportar el historial.',
      );
    } finally {
      this.exportingFormat.set(null);
    }
  }

  async executeDelete(target: ReadingWithPhoto): Promise<void> {
    try {
      await this.tracker.deleteReading(target.id);
      this.confirmDeleteTarget.set(null);
      this.toast.emit('Lectura eliminada y serie recalculada.');
    } catch (err) {
      this.toast.emit(
        err instanceof Error ? err.message : 'Error al eliminar la lectura.',
      );
    }
  }

  formatKwhVal(val: number): string {
    return formatKwh(val, 2);
  }

  formatMoney(val: number): string {
    return formatCurrency(val, this.tracker.settings().currency_symbol);
  }

  formatMedDate(iso: string): string {
    return formatDisplayDate(iso, 'medium');
  }
}
