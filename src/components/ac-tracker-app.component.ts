import { Component, type OnDestroy, type OnInit, inject, signal } from '@angular/core';
import { SupabaseTrackerService } from '../services/supabase-tracker.service';
import { ThemeService } from '../services/theme.service';
import { LoginComponent } from './login.component';
import { DashboardViewComponent } from './dashboard-view.component';
import { CalendarViewComponent } from './calendar-view.component';
import { ReportsViewComponent } from './reports-view.component';
import { HistoryViewComponent } from './history-view.component';
import { QuickEntryModalComponent } from './quick-entry-modal.component';
import { SettingsModalComponent } from './settings-modal.component';
import { ThemeToggleComponent } from './theme-toggle.component';
import type { AppView, ReadingWithPhoto } from '../types/energy';

@Component({
  selector: 'app-ac-tracker',
  imports: [
    LoginComponent,
    DashboardViewComponent,
    CalendarViewComponent,
    ReportsViewComponent,
    HistoryViewComponent,
    QuickEntryModalComponent,
    SettingsModalComponent,
    ThemeToggleComponent,
  ],
  template: `
    @if (!tracker.authReady()) {
      <!-- Initial Boot / SSR-Safe Skeleton -->
      <div class="min-h-dvh flex items-center justify-center px-4">
        <div class="w-full max-w-md neu-surface rounded-3xl p-8 space-y-5">
          <div class="flex items-center gap-4">
            <div class="w-12 h-12 rounded-2xl neu-skeleton"></div>
            <div class="space-y-2 flex-1">
              <div class="h-4 w-32 rounded-full neu-skeleton"></div>
              <div class="h-3 w-44 rounded-full neu-skeleton"></div>
            </div>
          </div>
          <div class="h-24 w-full rounded-2xl neu-skeleton"></div>
          <div class="h-11 w-full rounded-2xl neu-skeleton"></div>
        </div>
      </div>
    } @else if (!tracker.isAuthenticated()) {
      <app-login />
    } @else {
      <div class="min-h-dvh flex flex-col md:flex-row">
        <!-- Desktop Compact Sidebar -->
        <aside class="hidden md:flex md:flex-col md:justify-between md:w-64 md:shrink-0 md:p-5 md:sticky md:top-0 md:h-dvh">
          <div class="space-y-6">
            <!-- Brand -->
            <div class="neu-surface-sm rounded-2xl p-4 flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl neu-inset-sm flex items-center justify-center shrink-0">
                <svg class="w-5 h-5 text-app-accent" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M13 2L4.5 13.5H11L10 22L19.5 10.5H13L13 2Z" />
                </svg>
              </div>
              <div class="min-w-0">
                <h1 class="text-sm font-bold text-app-primary truncate">ClimaWatt</h1>
                <p class="text-[11px] text-app-secondary truncate">Control A/C</p>
              </div>
            </div>

            <!-- Primary Quick Entry CTA (Gestor only) -->
            @if (tracker.isGestor()) {
              <button
                type="button"
                (click)="openCreateModal()"
                class="w-full py-3.5 px-4 rounded-2xl text-sm font-semibold neu-btn-accent flex items-center justify-center gap-2 cursor-pointer"
              >
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                <span>Registro rápido</span>
              </button>
            }

            <!-- Desktop Navigation -->
            <nav aria-label="Navegación principal" class="space-y-2">
              @for (tab of navItems; track tab.id) {
                <button
                  type="button"
                  (click)="activeView.set(tab.id)"
                  class="w-full px-4 py-3 rounded-2xl text-xs font-semibold flex items-center gap-3 transition-all cursor-pointer neu-focus"
                  [class]="
                    activeView() === tab.id
                      ? 'neu-inset text-app-accent'
                      : 'neu-btn text-app-secondary hover:text-app-primary'
                  "
                >
                  <span class="w-4 h-4 shrink-0" aria-hidden="true">
                    @switch (tab.id) {
                      @case ('dashboard') {
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-4 h-4">
                          <rect x="3" y="3" width="7" height="9" rx="1.5" />
                          <rect x="14" y="3" width="7" height="5" rx="1.5" />
                          <rect x="14" y="12" width="7" height="9" rx="1.5" />
                          <rect x="3" y="16" width="7" height="5" rx="1.5" />
                        </svg>
                      }
                      @case ('calendar') {
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-4 h-4">
                          <rect x="3" y="4" width="18" height="18" rx="2" />
                          <line x1="16" y1="2" x2="16" y2="6" />
                          <line x1="8" y1="2" x2="8" y2="6" />
                          <line x1="3" y1="10" x2="21" y2="10" />
                        </svg>
                      }
                      @case ('reports') {
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-4 h-4">
                          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                          <polyline points="14 2 14 8 20 8" />
                          <line x1="8" y1="13" x2="16" y2="13" />
                          <line x1="8" y1="17" x2="13" y2="17" />
                        </svg>
                      }
                      @case ('history') {
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-4 h-4">
                          <circle cx="12" cy="12" r="9" />
                          <polyline points="12 7 12 12 15 14" />
                        </svg>
                      }
                    }
                  </span>
                  <span>{{ tab.label }}</span>
                </button>
              }
            </nav>
          </div>

          <!-- Account / Role Button -->
          <button
            type="button"
            (click)="settingsOpen.set(true)"
            class="neu-btn rounded-2xl p-3.5 flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div class="min-w-0">
              <div class="text-xs font-semibold text-app-primary truncate">
                {{ tracker.profile()?.full_name || tracker.profile()?.email || 'Mi cuenta' }}
              </div>
              <div class="text-[10px] uppercase tracking-wider font-semibold" [class]="tracker.isGestor() ? 'text-app-accent' : 'text-app-secondary'">
                Rol {{ tracker.role() }}
              </div>
            </div>
            <svg class="w-4 h-4 text-app-secondary shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.79 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </aside>

        <!-- Main Workspace Column -->
        <div class="flex-1 flex flex-col min-w-0">
          <!-- Top Mobile / Compact Header -->
          <header class="sticky top-0 z-30 bg-app-header backdrop-blur-md px-4 sm:px-6 pt-4 pb-3 flex items-center justify-between gap-3">
            <div class="flex items-center gap-3 md:hidden">
              <div class="w-9 h-9 rounded-xl neu-inset-sm flex items-center justify-center">
                <svg class="w-4 h-4 text-app-accent" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M13 2L4.5 13.5H11L10 22L19.5 10.5H13L13 2Z" />
                </svg>
              </div>
              <div>
                <div class="text-sm font-bold text-app-primary leading-tight">ClimaWatt</div>
                <div class="text-[10px] uppercase tracking-wider font-semibold" [class]="tracker.isGestor() ? 'text-app-accent' : 'text-app-secondary'">
                  {{ tracker.role() }}
                </div>
              </div>
            </div>

            <div class="hidden md:block">
              <h2 class="text-lg font-bold text-app-primary">
                {{ activeTabTitle() }}
              </h2>
            </div>

            <div class="flex items-center gap-2.5">
              <!-- Theme Toggle (Always visible in top bar on mobile & desktop) -->
              <app-theme-toggle />

              <button
                type="button"
                (click)="tracker.refreshAll()"
                [disabled]="tracker.loadingData()"
                aria-label="Sincronizar lecturas"
                title="Sincronizar lecturas"
                class="w-9 h-9 rounded-xl neu-btn flex items-center justify-center text-app-secondary hover:text-app-accent cursor-pointer disabled:opacity-50"
              >
                <svg
                  class="w-4 h-4"
                  [class.animate-spin]="tracker.loadingData()"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                >
                  <polyline points="23 4 23 10 17 10" />
                  <polyline points="1 20 1 14 7 14" />
                  <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
                </svg>
              </button>

              <button
                type="button"
                (click)="settingsOpen.set(true)"
                aria-label="Configuración y cuenta"
                class="md:hidden w-9 h-9 rounded-xl neu-btn flex items-center justify-center text-app-secondary hover:text-app-primary cursor-pointer"
              >
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.79 1 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
              </button>
            </div>
          </header>

          @if (tracker.errorMessage(); as err) {
            <div class="mx-4 sm:mx-6 mb-3 neu-inset-sm rounded-2xl px-4 py-2.5 text-xs text-app-rose border border-[#fb7185]/25">
              {{ err }}
            </div>
          }

          <!-- View Outlet -->
          <main class="flex-1 px-4 sm:px-6 pb-28 md:pb-8 max-w-5xl w-full mx-auto">
            @switch (activeView()) {
              @case ('dashboard') {
                <app-dashboard-view (openQuickEntry)="openCreateModal()" />
              }
              @case ('calendar') {
                <app-calendar-view (openPhoto)="lightboxUrl.set($event)" />
              }
              @case ('reports') {
                <app-reports-view />
              }
              @case ('history') {
                <app-history-view
                  (editReading)="openEditModal($event)"
                  (openPhoto)="lightboxUrl.set($event)"
                  (toast)="showToast($event)"
                />
              }
            }
          </main>
        </div>

        <!-- Mobile Floating Quick Entry FAB (Gestor only) -->
        @if (tracker.isGestor()) {
          <button
            type="button"
            (click)="openCreateModal()"
            aria-label="Registrar lectura rápida"
            class="md:hidden fixed right-4 bottom-24 z-30 h-13 px-4 rounded-2xl neu-btn-accent flex items-center gap-2 text-xs font-bold shadow-[0_10px_25px_rgba(0,0,0,0.35)] cursor-pointer"
          >
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            <span>Registrar</span>
          </button>
        }

        <!-- Mobile Bottom Navigation -->
        <nav
          aria-label="Navegación inferior"
          class="md:hidden fixed bottom-0 inset-x-0 z-30 bg-app-nav backdrop-blur-md border-t border-app-divider px-3 pt-2 pb-safe"
        >
          <div class="grid grid-cols-4 gap-2 max-w-md mx-auto">
            @for (tab of navItems; track tab.id) {
              <button
                type="button"
                (click)="activeView.set(tab.id)"
                class="py-2 px-1 rounded-xl flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-all cursor-pointer neu-focus"
                [class]="
                  activeView() === tab.id
                    ? 'neu-inset-sm text-app-accent'
                    : 'text-app-secondary hover:text-app-primary'
                "
              >
                <span class="w-4 h-4" aria-hidden="true">
                  @switch (tab.id) {
                    @case ('dashboard') {
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-4 h-4">
                        <rect x="3" y="3" width="7" height="9" rx="1.5" />
                        <rect x="14" y="3" width="7" height="5" rx="1.5" />
                        <rect x="14" y="12" width="7" height="9" rx="1.5" />
                        <rect x="3" y="16" width="7" height="5" rx="1.5" />
                      </svg>
                    }
                    @case ('calendar') {
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-4 h-4">
                        <rect x="3" y="4" width="18" height="18" rx="2" />
                        <line x1="16" y1="2" x2="16" y2="6" />
                        <line x1="8" y1="2" x2="8" y2="6" />
                        <line x1="3" y1="10" x2="21" y2="10" />
                      </svg>
                    }
                    @case ('reports') {
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-4 h-4">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="8" y1="13" x2="16" y2="13" />
                        <line x1="8" y1="17" x2="13" y2="17" />
                      </svg>
                    }
                    @case ('history') {
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="w-4 h-4">
                        <circle cx="12" cy="12" r="9" />
                        <polyline points="12 7 12 12 15 14" />
                      </svg>
                    }
                  }
                </span>
                <span>{{ tab.shortLabel }}</span>
              </button>
            }
          </div>
        </nav>

        <!-- Quick Entry Modal (Gestor only) -->
        @if (quickEntryOpen() && tracker.isGestor()) {
          <app-quick-entry-modal
            [editingReading]="editingTarget()"
            (closed)="closeEntryModal()"
            (saved)="onEntrySaved($event)"
          />
        }

        <!-- Settings Modal -->
        @if (settingsOpen()) {
          <app-settings-modal
            (closed)="settingsOpen.set(false)"
            (saved)="showToast($event)"
          />
        }

        <!-- Photo Lightbox Modal -->
        @if (lightboxUrl(); as photoUrl) {
          <div
            class="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Fotografía del medidor ampliada"
            (click)="lightboxUrl.set(null)"
          >
            <div class="relative max-w-2xl w-full neu-surface rounded-3xl p-3 animate-modal-enter" (click)="$event.stopPropagation()">
              <img
                [src]="photoUrl"
                alt="Fotografía ampliada del medidor eléctrico"
                class="w-full max-h-[78dvh] object-contain rounded-2xl"
              />
              <button
                type="button"
                (click)="lightboxUrl.set(null)"
                aria-label="Cerrar imagen"
                class="absolute top-5 right-5 w-9 h-9 rounded-xl neu-btn text-app-primary flex items-center justify-center cursor-pointer"
              >
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
        }

        <!-- Toast Feedback -->
        @if (toastMessage(); as toast) {
          <div
            role="status"
            class="fixed top-5 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-2xl neu-surface border border-[#38bdf8]/40 text-xs font-semibold text-app-accent shadow-xl animate-modal-enter"
          >
            {{ toast }}
          </div>
        }
      </div>
    }
  `,
})
export class AcTrackerAppComponent implements OnInit, OnDestroy {
  readonly tracker = inject(SupabaseTrackerService);
  readonly theme = inject(ThemeService);

  readonly activeView = signal<AppView>('dashboard');
  readonly quickEntryOpen = signal<boolean>(false);
  readonly editingTarget = signal<ReadingWithPhoto | null>(null);
  readonly settingsOpen = signal<boolean>(false);
  readonly lightboxUrl = signal<string | null>(null);
  readonly toastMessage = signal<string | null>(null);

  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  readonly navItems: ReadonlyArray<{
    id: AppView;
    label: string;
    shortLabel: string;
  }> = [
    { id: 'dashboard', label: 'Inicio', shortLabel: 'Inicio' },
    { id: 'calendar', label: 'Calendario', shortLabel: 'Calendario' },
    { id: 'reports', label: 'Reportes PNG', shortLabel: 'Reportes' },
    { id: 'history', label: 'Historial', shortLabel: 'Historial' },
  ];

  ngOnInit(): void {
    this.theme.init();
    void this.tracker.init();
  }

  ngOnDestroy(): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
  }

  activeTabTitle(): string {
    const match = this.navItems.find((item) => item.id === this.activeView());
    return match?.label ?? 'Inicio';
  }

  openCreateModal(): void {
    if (!this.tracker.isGestor()) return;
    this.editingTarget.set(null);
    this.quickEntryOpen.set(true);
  }

  openEditModal(reading: ReadingWithPhoto): void {
    if (!this.tracker.isGestor()) return;
    this.editingTarget.set(reading);
    this.quickEntryOpen.set(true);
  }

  closeEntryModal(): void {
    this.quickEntryOpen.set(false);
    this.editingTarget.set(null);
  }

  onEntrySaved(message: string): void {
    this.closeEntryModal();
    this.showToast(message);
  }

  showToast(message: string): void {
    this.toastMessage.set(message);
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.toastTimer = setTimeout(() => {
      this.toastMessage.set(null);
    }, 3200);
  }
}
