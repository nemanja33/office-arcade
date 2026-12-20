import { TestBed } from '@angular/core/testing';
import { QrCode } from './qr-code';
import { encodeQr } from './qr-encoder';

async function render(text: string, label?: string) {
  const fixture = TestBed.createComponent(QrCode);
  fixture.componentRef.setInput('text', text);
  if (label !== undefined) fixture.componentRef.setInput('label', label);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('QrCode', () => {
  it('renders one labelled svg whose path has every dark module', async () => {
    const url = 'https://example.com/play/ABCD';
    const el = await render(url, 'QR code for joining room ABCD');
    const svgs = el.querySelectorAll('svg');
    expect(svgs).toHaveLength(1);
    const svg = svgs[0]!;
    expect(svg.getAttribute('role')).toBe('img');
    expect(svg.getAttribute('aria-label')).toBe('QR code for joining room ABCD');
    expect(svg.getAttribute('shape-rendering')).toBe('crispEdges');
    const matrix = encodeQr(url);
    const span = matrix.length + 8; // 4-module quiet zone on each side
    expect(svg.getAttribute('viewBox')).toBe(`0 0 ${span} ${span}`);
    const modules = svg.querySelector('path')?.getAttribute('d')?.split('M').length ?? 0;
    expect(modules - 1).toBe(matrix.flat().filter(Boolean).length);
    expect(svg.querySelectorAll('rect')).toHaveLength(1);
  });

  it('has a default label and scales with its container', async () => {
    const el = await render('https://example.com');
    expect(el.querySelector('svg')?.getAttribute('aria-label')).toBeTruthy();
    expect(el.querySelector('svg')?.hasAttribute('width')).toBe(false); // sized by CSS, not fixed pixels
  });

  it('renders nothing for text that is too long to encode', async () => {
    const el = await render('x'.repeat(500));
    expect(el.querySelector('svg')).toBeNull();
  });
});
