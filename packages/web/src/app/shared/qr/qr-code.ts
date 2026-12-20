import { Component, computed, input } from '@angular/core';
import { QrCapacityError, encodeQr } from './qr-encoder';

const QUIET_ZONE = 4;

/**
 * A scannable QR code as one inline SVG path. Scanners expect dark modules on a light background, so
 * the colours do not follow the page theme: the host forces `color-scheme: light`, which makes the
 * `Canvas` and `CanvasText` system colours white and black even in dark mode.
 */
@Component({
  selector: 'app-qr-code',
  template: `
    @if (code(); as c) {
      <svg
        [attr.viewBox]="c.viewBox"
        role="img"
        [attr.aria-label]="label()"
        shape-rendering="crispEdges"
        xmlns="http://www.w3.org/2000/svg"
      >
        <rect class="light" [attr.width]="c.span" [attr.height]="c.span" />
        <path class="dark" [attr.d]="c.path" />
      </svg>
    }
  `,
  styles: `
    :host {
      display: block;
      color-scheme: light;
      inline-size: 100%;
    }
    svg {
      display: block;
      inline-size: 100%;
      block-size: auto;
    }
    .light {
      fill: Canvas;
    }
    .dark {
      fill: CanvasText;
    }
  `,
})
export class QrCode {
  /** The text to encode, usually the join URL. */
  readonly text = input.required<string>();
  /** Spoken description. Show the URL as text next to the code for people who cannot scan. */
  readonly label = input('QR code that opens the join page');

  protected readonly code = computed(() => {
    try {
      const matrix = encodeQr(this.text());
      const span = matrix.length + QUIET_ZONE * 2;
      const path = matrix
        .flatMap((row, y) =>
          row.map((dark, x) => (dark ? `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h1v1h-1z` : '')),
        )
        .join('');
      return { span, viewBox: `0 0 ${span} ${span}`, path };
    } catch (error) {
      // Too long to encode: render nothing rather than a code that will not scan.
      if (error instanceof QrCapacityError) return null;
      throw error;
    }
  });
}
