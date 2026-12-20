import { QR_REFERENCES } from './qr-reference.fixture';
import { gfMul, gfPow } from './gf256';
import { QrCapacityError, encodeQr, encodeQrDetailed, formatBits, versionBits } from './qr-encoder';
import { MAX_VERSION, VERSIONS, byteCapacity, sizeOf } from './qr-tables';
import { generatorPolynomial, reedSolomonEncode, syndromes } from './reed-solomon';

/** Small deterministic generator so failures reproduce. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rowsOf = (matrix: boolean[][]): string[] =>
  matrix.map((r) => r.map((m) => (m ? '1' : '0')).join(''));

describe('qr-encoder', () => {
  it('matches the reference matrices module for module', () => {
    expect(QR_REFERENCES.some((r) => r.version === 1)).toBe(true);
    expect(QR_REFERENCES.some((r) => r.version >= 3)).toBe(true);
    expect(QR_REFERENCES.some((r) => r.version >= 7)).toBe(true); // version information blocks
    for (const ref of QR_REFERENCES) {
      const mine = encodeQrDetailed(ref.text, ref.mask);
      expect(mine.version, ref.text).toBe(ref.version);
      expect(rowsOf(mine.matrix), `${ref.text} (v${ref.version}, mask ${ref.mask})`).toEqual(
        ref.rows,
      );
    }
  });

  it('format and version information match the standard', () => {
    // Level M, mask 0 is 101010000010010 in the standard's format information table.
    expect(formatBits(0)).toBe(0b101010000010010);
    expect(formatBits(1)).toBe(0b101000100100101);
    // Version information words, ISO/IEC 18004 Annex D.
    expect([7, 8, 9, 10].map(versionBits)).toEqual([0x07c94, 0x085bc, 0x09a99, 0x0a4d3]);
  });

  it('reed solomon known answer: the standard worked example (01234567, version 1-M)', () => {
    const data = [16, 32, 12, 86, 97, 128, 236, 17, 236, 17, 236, 17, 236, 17, 236, 17];
    expect(reedSolomonEncode(data, 10)).toEqual([165, 36, 212, 193, 237, 54, 199, 135, 44, 85]);
  });

  it('reed solomon syndromes', () => {
    const next = rng(1);
    for (const [dataLength, ecLength] of [
      [16, 10],
      [28, 16],
      [44, 26],
      [32, 18],
      [43, 24],
      [27, 16],
      [44, 26],
      [1, 7],
    ] as const) {
      const data = Array.from({ length: dataLength }, () => Math.floor(next() * 256));
      const codeword = [...data, ...reedSolomonEncode(data, ecLength)];
      expect(syndromes(codeword, ecLength), `${dataLength}+${ecLength}`).toEqual(
        new Array<number>(ecLength).fill(0),
      );
      const damaged = [...codeword];
      damaged[3] = (damaged[3] ?? 0) ^ 0x55;
      expect(syndromes(damaged, ecLength).some((s) => s !== 0)).toBe(true);
    }
    // the generator polynomial has the right degree and leading coefficient
    expect(generatorPolynomial(10)).toHaveLength(11);
    expect(generatorPolynomial(10)[0]).toBe(1);
  });

  it('gf256 arithmetic', () => {
    expect(gfMul(2, 128)).toBe(0x1d); // x * x^7 wraps with the field polynomial
    expect(gfMul(0, 77)).toBe(0);
    expect(gfPow(0)).toBe(1);
    expect(gfPow(8)).toBe(0x1d);
    expect(gfPow(255)).toBe(1);
    for (let a = 1; a < 256; a += 17) expect(gfMul(a, gfPow(255 - 0))).toBe(a);
  });

  it('qr capacity', () => {
    expect(VERSIONS.map(byteCapacity)).toEqual([14, 26, 42, 62, 84, 106, 122, 152, 180, 213]);
    VERSIONS.forEach((spec, i) => {
      const cap = byteCapacity(spec);
      expect(encodeQrDetailed('a'.repeat(cap)).version).toBe(spec.version);
      if (i + 1 < VERSIONS.length)
        expect(encodeQrDetailed('a'.repeat(cap + 1)).version).toBe(spec.version + 1);
    });
    expect(() => encodeQr('a'.repeat(214))).toThrow(QrCapacityError);
    expect(() => encodeQr('a'.repeat(214))).toThrow(/214 bytes/);
    // capacity counts UTF-8 bytes, not characters
    expect(encodeQrDetailed('€'.repeat(5)).version).toBe(2); // 15 bytes
    expect(MAX_VERSION).toBe(10);
  });

  it('qr structure', () => {
    const next = rng(42);
    for (let n = 1; n <= 120; n += 7) {
      const text = Array.from({ length: n }, () =>
        String.fromCharCode(33 + Math.floor(next() * 90)),
      ).join('');
      const { matrix, version, mask } = encodeQrDetailed(text);
      const size = sizeOf(version);
      expect(matrix).toHaveLength(size);
      expect(matrix.every((row) => row.length === size)).toBe(true);
      // the smallest version that fits
      expect(n).toBeLessThanOrEqual(byteCapacity(VERSIONS[version - 1]!));
      if (version > 1) expect(n).toBeGreaterThan(byteCapacity(VERSIONS[version - 2]!));
      // finder patterns, with their light separators
      for (const [ox, oy] of [
        [0, 0],
        [size - 7, 0],
        [0, size - 7],
      ] as const) {
        for (let y = 0; y < 7; y++) {
          for (let x = 0; x < 7; x++) {
            const edge = x === 0 || y === 0 || x === 6 || y === 6;
            const core = x >= 2 && x <= 4 && y >= 2 && y <= 4;
            expect(matrix[oy + y]![ox + x], `finder ${ox},${oy} at ${x},${y}`).toBe(edge || core);
          }
        }
      }
      // timing patterns
      for (let i = 8; i < size - 8; i++) {
        expect(matrix[6]![i]).toBe(i % 2 === 0);
        expect(matrix[i]![6]).toBe(i % 2 === 0);
      }
      // the always-dark module
      expect(matrix[size - 8]![8]).toBe(true);
      // both copies of the format information read back, pass BCH validation, and name the mask
      const read = (cells: [number, number][]): number =>
        cells.reduce((acc, [x, y], i) => acc | (matrix[y]![x]! ? 1 << i : 0), 0);
      const copy1: [number, number][] = [
        [8, 0],
        [8, 1],
        [8, 2],
        [8, 3],
        [8, 4],
        [8, 5],
        [8, 7],
        [8, 8],
        [7, 8],
        [5, 8],
        [4, 8],
        [3, 8],
        [2, 8],
        [1, 8],
        [0, 8],
      ];
      const copy2: [number, number][] = [
        ...Array.from({ length: 8 }, (_, i): [number, number] => [size - 1 - i, 8]),
        ...Array.from({ length: 7 }, (_, i): [number, number] => [8, size - 7 + i]),
      ];
      for (const cells of [copy1, copy2]) {
        const bits = read(cells);
        expect(bits).toBe(formatBits(mask));
        let rem = bits ^ 0x5412;
        for (let b = 14; b >= 10; b--) if ((rem >>> b) & 1) rem ^= 0x537 << (b - 10);
        expect(rem, 'BCH remainder').toBe(0);
      }
      if (version >= 7) {
        const bits = Array.from({ length: 18 }, (_, i) =>
          matrix[Math.floor(i / 3)]![size - 11 + (i % 3)]! ? 1 << i : 0,
        ).reduce((a, b) => a | b, 0);
        expect(bits).toBe(versionBits(version));
      }
    }
  });

  it('is deterministic and handles empty and unicode text', () => {
    expect(rowsOf(encodeQr('same'))).toEqual(rowsOf(encodeQr('same')));
    expect(encodeQr('')).toHaveLength(21);
    expect(encodeQrDetailed('é€ ok').version).toBe(1);
  });
});
