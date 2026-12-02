import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';

export type ThemeMode = 'dark' | 'light';

const STORAGE_KEY = 'climawatt-theme';

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);
  private initialized = false;

  readonly mode = signal<ThemeMode>('dark');

  isDark(): boolean {
    return this.mode() === 'dark';
  }

  init(): void {
    if (!this.isBrowser || this.initialized) return;
    this.initialized = true;

    let initial: ThemeMode = 'dark';
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        initial = saved;
      }
    } catch {
      // Ignorar si el almacenamiento está restringido
    }

    this.applyMode(initial, false);
  }

  toggle(): void {
    const next: ThemeMode = this.mode() === 'dark' ? 'light' : 'dark';
    this.applyMode(next, true);
  }

  setMode(next: ThemeMode): void {
    this.applyMode(next, true);
  }

  private applyMode(next: ThemeMode, persist: boolean): void {
    this.mode.set(next);
    if (!this.isBrowser) return;

    const root = document.documentElement;
    if (next === 'light') {
      root.classList.remove('dark');
      root.classList.add('light');
    } else {
      root.classList.remove('light');
      root.classList.add('dark');
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', next === 'light' ? '#e4e7ec' : '#1e2024');
    }

    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignorar errores de cuota/modo privado
      }
    }
  }
}
