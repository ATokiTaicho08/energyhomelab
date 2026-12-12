import { isPlatformBrowser } from '@angular/common';
import {
  Component,
  type ElementRef,
  type OnDestroy,
  type OnInit,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { SupabaseTrackerService } from '../services/supabase-tracker.service';
import {
  calculateReadingPreview,
  findPreviousReading,
  formatCurrency,
  formatKwh,
  getSuggestedOperationalDate,
  roundCost,
  roundKwh,
} from '../lib/consumption';
import {
  compressMeterPhotoToWebP,
  compressVideoFrameToWebP,
} from '../lib/image-optimizer';
import type {
  CompressedPhotoResult,
  ReadingInputMode,
  ReadingWithPhoto,
} from '../types/energy';

@Component({
  selector: 'app-quick-entry-modal',
  template: `
    <div
      class="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-entry-title"
      (click)="onBackdropClick($event)"
    >
      <div
        class="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto neu-surface rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 animate-modal-enter"
        (click)="$event.stopPropagation()"
      >
        <!-- Header -->
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 id="quick-entry-title" class="text-lg font-bold text-app-primary">
              {{ editingReading() ? 'Editar lectura' : 'Registro rápido' }}
            </h2>
            <p class="text-[11px] text-app-accent mt-0.5 flex items-center gap-1.5">
              <span class="w-1.5 h-1.5 rounded-full bg-[#38bdf8]"></span>
              {{ tracker.settings().night_session_label }}
            </p>
          </div>
          <button
            type="button"
            (click)="closeModal()"
            aria-label="Cerrar formulario"
            class="w-9 h-9 rounded-xl neu-btn flex items-center justify-center text-app-secondary hover:text-app-primary cursor-pointer"
          >
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form (submit)="onSubmit($event)" class="space-y-4">
          <!-- Operational Date -->
          <div>
            <div class="flex items-center justify-between mb-1.5">
              <label for="entry-date" class="text-xs font-medium text-app-secondary">
                Fecha operativa de uso
              </label>
              @if (!editingReading()) {
                <span class="text-[10px] text-app-muted">
                  Sugerido: ayer (inicio nocturno)
                </span>
              }
            </div>
            <input
              id="entry-date"
              type="date"
              required
              [value]="readingDate()"
              (input)="readingDate.set(readInput($event))"
              class="w-full px-4 py-2.5 rounded-xl text-sm font-mono-num neu-input"
            />
          </div>

          <!-- Input Mode Switch (Daily vs Accumulated) -->
          <div>
            <span class="block text-xs font-medium text-app-secondary mb-1.5">
              Tipo de registro
            </span>
            <div class="grid grid-cols-2 gap-1.5 p-1 rounded-xl neu-inset-sm" role="group" aria-label="Tipo de registro">
              <button
                type="button"
                (click)="setInputMode('daily')"
                class="py-2 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer neu-focus"
                [class]="
                  inputMode() === 'daily'
                    ? 'neu-surface-sm text-app-accent'
                    : 'text-app-secondary hover:text-app-primary'
                "
              >
                Consumo diario
              </button>
              <button
                type="button"
                (click)="setInputMode('accumulated')"
                class="py-2 px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer neu-focus"
                [class]="
                  inputMode() === 'accumulated'
                    ? 'neu-surface-sm text-app-accent'
                    : 'text-app-secondary hover:text-app-primary'
                "
              >
                Lectura acumulada
              </button>
            </div>
          </div>

          <!-- kWh Input -->
          <div>
            <div class="flex items-center justify-between mb-1.5">
              <label for="entry-kwh" class="text-xs font-medium text-app-secondary">
                {{
                  inputMode() === 'daily'
                    ? 'Consumo diario del A/C (kWh)'
                    : 'Lectura acumulada del medidor (kWh)'
                }}
              </label>
              @if (inputMode() === 'accumulated' && previousReading(); as prev) {
                <span class="text-[11px] font-mono-num text-app-muted">
                  Ant: {{ formatKwhVal(prev.meter_reading) }} kWh
                </span>
              }
            </div>
            <input
              id="entry-kwh"
              type="text"
              inputmode="decimal"
              required
              autofocus
              [value]="meterInputText()"
              (input)="meterInputText.set(readInput($event))"
              [placeholder]="inputMode() === 'daily' ? 'Ej. 5.35' : 'Ej. 21.50'"
              class="w-full px-4 py-3 rounded-xl text-lg font-mono-num font-bold text-app-accent neu-input"
            />
          </div>

          <!-- Meter Reset Alert when accumulated reading < previous -->
          @if (inputMode() === 'accumulated' && preview().requiresResetPrompt) {
            <div
              role="alert"
              class="neu-inset rounded-2xl p-4 border border-[#fbbf24]/35 space-y-2.5"
            >
              <div class="flex items-start gap-2.5">
                <svg class="w-5 h-5 text-app-amber shrink-0 mt-0.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
                <div class="text-xs space-y-1">
                  <p class="font-semibold text-app-amber">
                    Lectura menor a la anterior ({{ formatKwhVal(preview().previousReadingValue ?? 0) }} kWh)
                  </p>
                  <p class="text-app-secondary">
                    Para evitar consumos negativos, confirma si el medidor físico se reinició a cero.
                  </p>
                </div>
              </div>
              <button
                type="button"
                (click)="isMeterReset.set(true)"
                class="w-full py-2.5 px-3 rounded-xl text-xs font-semibold neu-btn text-app-amber cursor-pointer"
              >
                El medidor se reinició (tomar {{ meterInputText() || '0' }} kWh como consumo)
              </button>
            </div>
          }

          @if (inputMode() === 'accumulated' && previousReading() !== null && isMeterReset()) {
            <div class="neu-inset-sm rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs border border-[#fbbf24]/30">
              <span class="text-app-amber font-medium">
                Modo reinicio activo (consumo = lectura ingresada)
              </span>
              <button
                type="button"
                (click)="isMeterReset.set(false)"
                class="text-app-secondary hover:text-app-primary underline cursor-pointer"
              >
                Deshacer
              </button>
            </div>
          }

          <!-- Live Calculation Preview -->
          <div class="neu-inset rounded-2xl p-4 space-y-3" aria-live="polite">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold text-app-primary flex items-center gap-1.5">
                <span class="w-1.5 h-1.5 rounded-full bg-[#38bdf8]"></span>
                Vista previa en vivo
              </span>
              <span class="font-mono-num text-app-muted">
                Tarifa: {{ formatMoney(tracker.settings().kwh_rate) }}/kWh
              </span>
            </div>

            @if (preview().isBaseline) {
              <div class="grid grid-cols-2 gap-1.5 p-1 rounded-xl neu-surface-sm">
                <button
                  type="button"
                  (click)="firstEntryMode.set('from_zero')"
                  class="py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all cursor-pointer neu-focus"
                  [class]="
                    firstEntryMode() === 'from_zero'
                      ? 'neu-inset-sm text-app-accent'
                      : 'text-app-secondary hover:text-app-primary'
                  "
                >
                  Consumo desde 0
                </button>
                <button
                  type="button"
                  (click)="firstEntryMode.set('baseline')"
                  class="py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all cursor-pointer neu-focus"
                  [class]="
                    firstEntryMode() === 'baseline'
                      ? 'neu-inset-sm text-app-accent'
                      : 'text-app-secondary hover:text-app-primary'
                  "
                >
                  Solo base (0 kWh hoy)
                </button>
              </div>
            }

            <div class="grid grid-cols-2 gap-3">
              <div class="neu-surface-sm rounded-xl p-3">
                <div class="text-[10px] uppercase tracking-wider text-app-muted">
                  {{ inputMode() === 'daily' ? 'Consumo del día' : 'Consumo delta' }}
                </div>
                <div class="text-base sm:text-lg font-mono-num font-bold text-app-accent mt-0.5">
                  {{ formatKwhVal(preview().deltaKwh) }} kWh
                </div>
              </div>
              <div class="neu-surface-sm rounded-xl p-3">
                <div class="text-[10px] uppercase tracking-wider text-app-muted">Costo estimado</div>
                <div class="text-base sm:text-lg font-mono-num font-bold text-app-primary mt-0.5">
                  {{ formatMoney(preview().cost) }}
                </div>
              </div>
            </div>

            @if (preview().isBaseline) {
              <p class="text-[11px] text-app-muted leading-snug">
                {{
                  firstEntryMode() === 'from_zero'
                    ? 'Primera lectura: se calcula el consumo completo desde 0 kWh. Cambia a "Solo base" si tu medidor ya tenía lectura acumulada.'
                    : 'Se guardará como punto de partida (0,00 kWh hoy); el consumo se calculará desde la siguiente lectura.'
                }}
              </p>
            }
          </div>

          <!-- Photo Capture (Live Camera via getUserMedia + File Upload) -->
          <div class="space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-xs font-medium text-app-secondary">
                Foto del medidor (opcional · WebP ligero)
              </span>
              @if (compressedPhoto(); as photo) {
                <span class="text-[11px] font-mono-num text-app-emerald">
                  {{ photo.sizeKb }} KB · {{ photo.width }}×{{ photo.height }}
                </span>
              }
            </div>

            <!-- Live Camera Viewfinder -->
            @if (cameraOpen()) {
              <div class="neu-inset rounded-2xl p-3 space-y-3 border border-[#38bdf8]/35 animate-modal-enter">
                <div class="relative rounded-xl overflow-hidden bg-black aspect-[4/3] flex items-center justify-center">
                  <video
                    #cameraVideo
                    autoplay
                    playsinline
                    muted
                    class="w-full h-full object-cover"
                  ></video>

                  @if (startingCamera()) {
                    <div class="absolute inset-0 flex items-center justify-center bg-black/70 text-xs text-white/80">
                      Solicitando acceso a la cámara...
                    </div>
                  }
                </div>

                @if (cameraError()) {
                  <div class="space-y-2">
                    <p class="text-xs text-app-amber leading-relaxed">
                      {{ cameraError() }}
                    </p>
                    <label class="w-full py-2.5 px-3 rounded-xl text-xs font-semibold neu-btn text-app-accent flex items-center justify-center gap-2 cursor-pointer">
                      <span>Abrir cámara / selector del sistema</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        class="sr-only"
                        (change)="onPhotoSelected($event)"
                      />
                    </label>
                  </div>
                }

                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    (click)="stopCamera()"
                    class="px-3.5 py-2.5 rounded-xl text-xs font-semibold text-app-secondary neu-btn cursor-pointer"
                  >
                    Cerrar
                  </button>
                  @if (canSwitchCamera()) {
                    <button
                      type="button"
                      (click)="switchCameraFacing()"
                      [disabled]="startingCamera()"
                      class="px-3.5 py-2.5 rounded-xl text-xs font-semibold text-app-primary neu-btn cursor-pointer disabled:opacity-45"
                    >
                      Voltear
                    </button>
                  }
                  <button
                    type="button"
                    (click)="captureFromCamera()"
                    [disabled]="startingCamera() || !cameraStream()"
                    class="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold neu-btn-accent cursor-pointer disabled:opacity-45"
                  >
                    Capturar foto
                  </button>
                </div>
              </div>
            } @else {
              <div class="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  (click)="openCamera()"
                  class="neu-btn rounded-xl py-2.5 px-3 flex items-center justify-center gap-2 text-xs font-semibold text-app-primary cursor-pointer"
                >
                  <svg class="w-4 h-4 text-app-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                  <span>Tomar foto</span>
                </button>

                <label class="neu-btn rounded-xl py-2.5 px-3 flex items-center justify-center gap-2 text-xs font-semibold text-app-primary cursor-pointer">
                  <svg class="w-4 h-4 text-app-secondary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                  <span>Subir archivo</span>
                  <input
                    type="file"
                    accept="image/*"
                    class="sr-only"
                    (change)="onPhotoSelected($event)"
                  />
                </label>
              </div>
            }

            @if (compressingPhoto()) {
              <div class="neu-inset-sm rounded-xl p-3 text-xs text-app-accent text-center">
                Optimizando fotografía a WebP (~50–80 KB)...
              </div>
            }

            @if (activePhotoPreviewUrl(); as previewUrl) {
              <div class="relative neu-inset rounded-2xl p-2">
                <img
                  [src]="previewUrl"
                  alt="Vista previa del medidor"
                  class="w-full max-h-44 object-contain rounded-xl"
                />
                <button
                  type="button"
                  (click)="clearPhoto()"
                  aria-label="Quitar fotografía"
                  class="absolute top-3 right-3 px-2.5 py-1 rounded-lg text-[11px] font-semibold neu-btn text-app-rose border border-[#fb7185]/30 cursor-pointer"
                >
                  Quitar
                </button>
              </div>
            }
          </div>

          <!-- Optional Note -->
          <div>
            <label for="entry-notes" class="block text-xs font-medium text-app-secondary mb-1.5">
              Nota breve (opcional)
            </label>
            <input
              id="entry-notes"
              type="text"
              maxlength="140"
              [value]="notes()"
              (input)="notes.set(readInput($event))"
              placeholder="Ej. Noche calurosa, 24°C"
              class="w-full px-4 py-2.5 rounded-xl text-xs neu-input"
            />
          </div>

          @if (formError()) {
            <div role="alert" class="neu-inset-sm rounded-xl px-3.5 py-2.5 text-xs text-app-rose border border-[#fb7185]/25">
              {{ formError() }}
            </div>
          }

          <div class="flex gap-3 pt-1">
            <button
              type="button"
              (click)="closeModal()"
              class="flex-1 py-3 rounded-2xl text-sm font-semibold text-app-secondary neu-btn cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              [disabled]="tracker.busy() || compressingPhoto() || preview().requiresResetPrompt"
              class="flex-[1.5] py-3 rounded-2xl text-sm font-semibold neu-btn-accent cursor-pointer disabled:opacity-45"
            >
              @if (tracker.busy()) {
                Guardando...
              } @else if (editingReading()) {
                Actualizar lectura
              } @else {
                Guardar lectura
              }
            </button>
          </div>
        </form>
      </div>
    </div>
  `,
})
export class QuickEntryModalComponent implements OnInit, OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);
  readonly tracker = inject(SupabaseTrackerService);

  readonly editingReading = input<ReadingWithPhoto | null>(null);
  readonly closed = output<void>();
  readonly saved = output<string>();

  readonly cameraVideoRef = viewChild<ElementRef<HTMLVideoElement>>('cameraVideo');

  readonly readingDate = signal<string>(getSuggestedOperationalDate());
  readonly inputMode = signal<ReadingInputMode>('daily');
  readonly meterInputText = signal<string>('');
  readonly isMeterReset = signal<boolean>(false);
  readonly firstEntryMode = signal<'from_zero' | 'baseline'>('from_zero');
  readonly notes = signal<string>('');
  readonly formError = signal<string | null>(null);

  readonly compressingPhoto = signal<boolean>(false);
  readonly compressedPhoto = signal<CompressedPhotoResult | null>(null);
  readonly removeExistingPhoto = signal<boolean>(false);

  // Live Camera state
  readonly cameraOpen = signal<boolean>(false);
  readonly startingCamera = signal<boolean>(false);
  readonly cameraStream = signal<MediaStream | null>(null);
  readonly cameraError = signal<string | null>(null);
  readonly cameraFacing = signal<'environment' | 'user'>('environment');
  readonly canSwitchCamera = signal<boolean>(false);

  constructor() {
    effect(() => {
      const videoRef = this.cameraVideoRef();
      const stream = this.cameraStream();
      if (videoRef && stream) {
        const video = videoRef.nativeElement;
        if (video.srcObject !== stream) {
          video.srcObject = stream;
          void video.play().catch(() => undefined);
        }
      }
    });
  }

  readonly parsedMeterReading = computed<number | null>(() => {
    const raw = this.meterInputText().trim().replace(',', '.');
    if (!raw || !/^\d+(\.\d*)?$/.test(raw)) return null;
    const val = Number(raw);
    return Number.isFinite(val) && val >= 0 ? val : null;
  });

  readonly previousReading = computed(() => {
    const editing = this.editingReading();
    return findPreviousReading(
      this.tracker.readings(),
      this.readingDate(),
      editing?.id,
      editing?.created_at,
    );
  });

  readonly effectiveResetFlag = computed<boolean>(() => {
    if (this.inputMode() === 'daily') {
      return true;
    }
    if (this.previousReading() === null) {
      return this.firstEntryMode() === 'from_zero';
    }
    return this.isMeterReset();
  });

  readonly preview = computed(() => {
    if (this.inputMode() === 'daily') {
      const val = this.parsedMeterReading();
      const rate = this.tracker.settings().kwh_rate;
      const safeRate = rate > 0 ? rate : 0.25;
      const deltaKwh = val !== null ? roundKwh(val) : 0;
      return {
        deltaKwh,
        cost: roundCost(deltaKwh * safeRate),
        requiresResetPrompt: false,
        isBaseline: false,
        previousReadingValue: null,
      };
    }

    return calculateReadingPreview({
      meterReading: this.parsedMeterReading(),
      previousMeterReading: this.previousReading()?.meter_reading ?? null,
      isMeterReset: this.effectiveResetFlag(),
      rate: this.tracker.settings().kwh_rate,
    });
  });

  readonly activePhotoPreviewUrl = computed<string | null>(() => {
    const fresh = this.compressedPhoto();
    if (fresh) return fresh.previewUrl;
    if (this.removeExistingPhoto()) return null;
    return this.editingReading()?.signed_photo_url ?? null;
  });

  ngOnInit(): void {
    const editing = this.editingReading();
    if (editing) {
      this.readingDate.set(editing.reading_date);
      this.inputMode.set(editing.is_meter_reset ? 'daily' : 'accumulated');
      this.meterInputText.set(String(editing.meter_reading));
      this.isMeterReset.set(editing.is_meter_reset);
      this.firstEntryMode.set(editing.is_meter_reset ? 'from_zero' : 'baseline');
      this.notes.set(editing.notes ?? '');
    } else {
      this.readingDate.set(getSuggestedOperationalDate());
      this.inputMode.set('daily');
    }
  }

  setInputMode(mode: ReadingInputMode): void {
    this.inputMode.set(mode);
    if (mode === 'accumulated') {
      this.isMeterReset.set(false);
    }
  }

  ngOnDestroy(): void {
    this.stopCamera();
    const current = this.compressedPhoto();
    if (current) {
      URL.revokeObjectURL(current.previewUrl);
    }
  }

  readInput(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  closeModal(): void {
    this.stopCamera();
    this.closed.emit();
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeModal();
    }
  }

  async openCamera(): Promise<void> {
    if (!this.isBrowser) return;

    this.formError.set(null);
    this.cameraError.set(null);
    this.cameraOpen.set(true);

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      this.cameraError.set(
        'Este navegador o contexto no permite abrir la cámara en vivo (requiere HTTPS o localhost). Usa el selector del sistema abajo.',
      );
      return;
    }

    await this.startStream(this.cameraFacing());
  }

  private async startStream(facing: 'environment' | 'user'): Promise<void> {
    this.stopTracksOnly();
    this.startingCamera.set(true);
    this.cameraError.set(null);

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        // Fallback genérico para webcams de escritorio que rechazan facingMode
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      if (!this.cameraOpen()) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      this.cameraStream.set(stream);

      if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter((d) => d.kind === 'videoinput');
        this.canSwitchCamera.set(videoInputs.length > 1);
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Permiso de cámara denegado. Habilítalo en tu navegador o usa el selector del sistema.'
          : 'No se encontró una cámara disponible en este dispositivo. Puedes usar el selector o subir un archivo.';
      this.cameraError.set(msg);
    } finally {
      this.startingCamera.set(false);
    }
  }

  async switchCameraFacing(): Promise<void> {
    const next: 'environment' | 'user' =
      this.cameraFacing() === 'environment' ? 'user' : 'environment';
    this.cameraFacing.set(next);
    await this.startStream(next);
  }

  async captureFromCamera(): Promise<void> {
    const video = this.cameraVideoRef()?.nativeElement;
    if (!video || !this.cameraStream()) return;

    this.compressingPhoto.set(true);
    this.formError.set(null);

    try {
      const previous = this.compressedPhoto();
      if (previous) {
        URL.revokeObjectURL(previous.previewUrl);
      }
      const compressed = await compressVideoFrameToWebP(video);
      this.compressedPhoto.set(compressed);
      this.removeExistingPhoto.set(false);
      this.stopCamera();
    } catch (err) {
      this.formError.set(
        err instanceof Error ? err.message : 'No se pudo capturar la foto.',
      );
    } finally {
      this.compressingPhoto.set(false);
    }
  }

  private stopTracksOnly(): void {
    const stream = this.cameraStream();
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      this.cameraStream.set(null);
    }
  }

  stopCamera(): void {
    this.stopTracksOnly();
    this.cameraOpen.set(false);
    this.startingCamera.set(false);
    this.cameraError.set(null);
  }

  async onPhotoSelected(event: Event): Promise<void> {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file) return;

    this.stopCamera();
    this.formError.set(null);
    this.compressingPhoto.set(true);

    try {
      const previous = this.compressedPhoto();
      if (previous) {
        URL.revokeObjectURL(previous.previewUrl);
      }
      const compressed = await compressMeterPhotoToWebP(file);
      this.compressedPhoto.set(compressed);
      this.removeExistingPhoto.set(false);
    } catch (err) {
      this.formError.set(
        err instanceof Error ? err.message : 'No se pudo procesar la foto.',
      );
    } finally {
      this.compressingPhoto.set(false);
    }
  }

  clearPhoto(): void {
    const current = this.compressedPhoto();
    if (current) {
      URL.revokeObjectURL(current.previewUrl);
      this.compressedPhoto.set(null);
    }
    if (this.editingReading()?.photo_path) {
      this.removeExistingPhoto.set(true);
    }
  }

  async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    this.formError.set(null);

    const meterVal = this.parsedMeterReading();
    if (meterVal === null) {
      this.formError.set('Ingresa una lectura numérica válida en kWh.');
      return;
    }

    if (this.preview().requiresResetPrompt) {
      this.formError.set(
        'Confirma el reinicio del medidor antes de guardar esta lectura.',
      );
      return;
    }

    const editing = this.editingReading();
    const photo = this.compressedPhoto();
    const resetFlag = this.effectiveResetFlag();

    try {
      if (editing) {
        await this.tracker.updateReading(editing.id, {
          reading_date: this.readingDate(),
          meter_reading: meterVal,
          is_meter_reset: resetFlag,
          notes: this.notes(),
          photoBlob: photo?.blob ?? null,
          photoMimeType: photo?.mimeType,
          removeExistingPhoto: this.removeExistingPhoto(),
        });
        this.saved.emit('Lectura actualizada y deltas recalculados.');
      } else {
        await this.tracker.createReading({
          reading_date: this.readingDate(),
          meter_reading: meterVal,
          is_meter_reset: resetFlag,
          notes: this.notes(),
          photoBlob: photo?.blob ?? null,
          photoMimeType: photo?.mimeType,
        });
        this.saved.emit('Lectura registrada correctamente.');
      }
    } catch (err) {
      this.formError.set(
        err instanceof Error ? err.message : 'Error al guardar la lectura.',
      );
    }
  }

  formatKwhVal(val: number): string {
    return formatKwh(val, 2);
  }

  formatMoney(val: number): string {
    return formatCurrency(val, this.tracker.settings().currency_symbol);
  }
}
