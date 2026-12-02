import { Component, inject, input } from '@angular/core';
import { ThemeService } from '../services/theme.service';

@Component({
  selector: 'app-theme-toggle',
  template: `
    <button
      type="button"
      (click)="theme.toggle()"
      [attr.aria-pressed]="theme.isDark()"
      [attr.aria-label]="theme.isDark() ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
      [title]="theme.isDark() ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'"
      class="neu-btn rounded-xl flex items-center justify-center gap-2 cursor-pointer text-app-secondary hover:text-app-accent"
      [class]="compact() ? 'w-9 h-9' : 'h-9 px-3 text-xs font-semibold'"
    >
      @if (theme.isDark()) {
        <!-- Sun icon: click switches to light mode -->
        <svg class="w-4 h-4 text-app-amber shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
        </svg>
        @if (!compact()) {
          <span class="hidden sm:inline">Claro</span>
        }
      } @else {
        <!-- Moon icon: click switches to dark mode -->
        <svg class="w-4 h-4 text-app-accent shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
        @if (!compact()) {
          <span class="hidden sm:inline">Oscuro</span>
        }
      }
    </button>
  `,
})
export class ThemeToggleComponent {
  readonly theme = inject(ThemeService);
  readonly compact = input<boolean>(false);
}
