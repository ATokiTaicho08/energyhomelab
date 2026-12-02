import { isPlatformBrowser } from '@angular/common';
import {
  Component,
  type OnDestroy,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';

@Component({
  selector: 'app-animated-counter',
  template: `
    <span class="font-mono-num">{{ formattedText() }}</span>
  `,
})
export class AnimatedCounterComponent implements OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);
  private rafId: number | null = null;
  private currentDisplayed = 0;

  readonly value = input.required<number>();
  readonly decimals = input<number>(2);
  readonly prefix = input<string>('');
  readonly suffix = input<string>('');

  private readonly animatedValue = signal<number>(0);

  readonly formattedText = computed(() => {
    const val = this.isBrowser ? this.animatedValue() : this.value();
    const safe = Number.isFinite(val) ? val : 0;
    const dec = this.decimals();
    const formatted = safe.toLocaleString('en-US', {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec,
    });
    return `${this.prefix()}${formatted}${this.suffix()}`;
  });

  constructor() {
    effect(() => {
      const target = Number.isFinite(this.value()) ? this.value() : 0;

      if (!this.isBrowser) {
        this.currentDisplayed = target;
        this.animatedValue.set(target);
        return;
      }

      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
      }

      const start = this.currentDisplayed;
      const diff = target - start;
      if (Math.abs(diff) < 0.0001) {
        this.currentDisplayed = target;
        this.animatedValue.set(target);
        return;
      }

      const durationMs = 460;
      const startTime = performance.now();

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / durationMs);
        // Ease-out cubic para desaceleración suave
        const eased = 1 - Math.pow(1 - progress, 3);
        const nextVal = start + diff * eased;

        this.currentDisplayed = nextVal;
        this.animatedValue.set(nextVal);

        if (progress < 1) {
          this.rafId = requestAnimationFrame(tick);
        } else {
          this.currentDisplayed = target;
          this.animatedValue.set(target);
          this.rafId = null;
        }
      };

      this.rafId = requestAnimationFrame(tick);
    });
  }

  ngOnDestroy(): void {
    if (this.isBrowser && this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
  }
}
