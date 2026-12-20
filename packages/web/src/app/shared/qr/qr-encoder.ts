import { reedSolomonEncode } from './reed-solomon';
import {
  EC_LEVEL_M_BITS,
  MAX_VERSION,
  VERSIONS,
  byteCapacity,
  countBits,
  dataCodewords,
  sizeOf,
  type VersionSpec,
} from './qr-tables';

export class QrCapacityError extends Error {
  constructor(readonly bytes: number) {
    super(`text of ${bytes} bytes does not fit a version ${MAX_VERSION} QR code at level M`);
    this.name = 'QrCapacityError';
  }
}

export interface QrResult {
  /** `matrix[row][column]`, true = dark module. No quiet zone. */
  readonly matrix: boolean[][];
  readonly version: number;
  readonly mask: number;
}

/** The QR code for `text` (UTF-8, byte mode, level M, smallest version that fits, best mask). */
export function encodeQr(text: string): boolean[][] {
  return encodeQrDetailed(text).matrix;
}

export function encodeQrDetailed(text: string, forcedMask?: number): QrResult {
  const bytes = Array.from(new TextEncoder().encode(text));
  const spec = VERSIONS.find((v) => bytes.length <= byteCapacity(v));
  if (spec === undefined) throw new QrCapacityError(bytes.length);
  const codewords = interleave(spec, dataBitsToCodewords(spec, bytes));
  const grid = new Grid(spec.version);
  grid.drawFunctionPatterns(spec);
  grid.placeCodewords(codewords, spec.remainderBits);

  let best: { grid: Grid; mask: number; penalty: number } | null = null;
  for (let mask = 0; mask < 8; mask++) {
    if (forcedMask !== undefined && mask !== forcedMask) continue;
    const candidate = grid.clone();
    candidate.applyMask(mask);
    candidate.drawFormat(mask);
    const penalty = candidate.penalty();
    if (best === null || penalty < best.penalty) best = { grid: candidate, mask, penalty };
  }
  if (best === null) throw new RangeError('mask must be 0-7');
  return { matrix: best.grid.toMatrix(), version: spec.version, mask: best.mask };
}

// ---- data ----

function dataBitsToCodewords(spec: VersionSpec, bytes: readonly number[]): number[] {
  const bits: number[] = [];
  const push = (value: number, length: number): void => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4); // byte mode
  push(bytes.length, countBits(spec.version));
  for (const b of bytes) push(b, 8);
  const capacityBits = dataCodewords(spec) * 8;
  push(0, Math.min(4, capacityBits - bits.length)); // terminator
  while (bits.length % 8 !== 0) bits.push(0);
  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    codewords.push(bits.slice(i, i + 8).reduce((acc, bit) => (acc << 1) | bit, 0));
  }
  for (let pad = 0xec; codewords.length < dataCodewords(spec); pad ^= 0xec ^ 0x11)
    codewords.push(pad);
  return codewords;
}

/** Splits into blocks, appends each block's error correction, then interleaves as the spec requires. */
function interleave(spec: VersionSpec, data: readonly number[]): number[] {
  const blocks: { data: number[]; ec: number[] }[] = [];
  let offset = 0;
  for (const [count, size] of spec.groups) {
    for (let i = 0; i < count; i++) {
      const chunk = data.slice(offset, offset + size);
      offset += size;
      blocks.push({ data: chunk, ec: reedSolomonEncode(chunk, spec.ecPerBlock) });
    }
  }
  const out: number[] = [];
  const longest = Math.max(...blocks.map((b) => b.data.length));
  for (let i = 0; i < longest; i++)
    for (const b of blocks) if (i < b.data.length) out.push(b.data[i] ?? 0);
  for (let i = 0; i < spec.ecPerBlock; i++) for (const b of blocks) out.push(b.ec[i] ?? 0);
  return out;
}

// ---- matrix ----

/** BCH(15,5) format information for level M and `mask`, already XORed with the spec's mask 101010000010010. */
export function formatBits(mask: number): number {
  const data = (EC_LEVEL_M_BITS << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

/** BCH(18,6) version information (versions 7 and up). */
export function versionBits(version: number): number {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

class Grid {
  readonly size: number;
  private modules: boolean[][];
  private reserved: boolean[][];

  constructor(readonly version: number) {
    this.size = sizeOf(version);
    this.modules = Array.from({ length: this.size }, () =>
      new Array<boolean>(this.size).fill(false),
    );
    this.reserved = Array.from({ length: this.size }, () =>
      new Array<boolean>(this.size).fill(false),
    );
  }

  clone(): Grid {
    const copy = new Grid(this.version);
    copy.modules = this.modules.map((r) => [...r]);
    copy.reserved = this.reserved.map((r) => [...r]);
    return copy;
  }

  toMatrix(): boolean[][] {
    return this.modules.map((r) => [...r]);
  }

  private set(x: number, y: number, dark: boolean): void {
    this.modules[y]![x] = dark;
    this.reserved[y]![x] = true;
  }

  private get(x: number, y: number): boolean {
    return this.modules[y]![x]!;
  }

  drawFunctionPatterns(spec: VersionSpec): void {
    const n = this.size;
    for (let i = 0; i < n; i++) {
      this.set(6, i, i % 2 === 0); // vertical timing
      this.set(i, 6, i % 2 === 0); // horizontal timing
    }
    for (const [cx, cy] of [
      [3, 3],
      [n - 4, 3],
      [3, n - 4],
    ] as const)
      this.drawFinder(cx, cy);
    const last = spec.alignment.length - 1;
    spec.alignment.forEach((cy, i) => {
      spec.alignment.forEach((cx, j) => {
        const overlapsFinder =
          (i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0);
        if (!overlapsFinder) this.drawAlignment(cx, cy);
      });
    });
    this.drawFormat(0); // reserves the format areas; rewritten once the mask is known
    if (this.version >= 7) this.drawVersion();
  }

  private drawFinder(cx: number, cy: number): void {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= this.size || y >= this.size) continue;
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        this.set(x, y, dist !== 2 && dist !== 4); // rings: dark core and edge, light ring, light separator
      }
    }
  }

  private drawAlignment(cx: number, cy: number): void {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++)
        this.set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }

  drawFormat(mask: number): void {
    const bits = formatBits(mask);
    const bit = (i: number): boolean => ((bits >>> i) & 1) !== 0;
    const n = this.size;
    for (let i = 0; i <= 5; i++) this.set(8, i, bit(i));
    this.set(8, 7, bit(6));
    this.set(8, 8, bit(7));
    this.set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) this.set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) this.set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) this.set(8, n - 15 + i, bit(i));
    this.set(8, n - 8, true); // the always-dark module
  }

  private drawVersion(): void {
    const bits = versionBits(this.version);
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) !== 0;
      const a = this.size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      this.set(a, b, dark);
      this.set(b, a, dark);
    }
  }

  /** Zigzag over column pairs from the bottom right, skipping the vertical timing column. */
  placeCodewords(codewords: readonly number[], remainderBits: number): void {
    const totalBits = codewords.length * 8 + remainderBits;
    let index = 0;
    for (let right = this.size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < this.size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? this.size - 1 - vert : vert;
          if (this.reserved[y]![x] || index >= totalBits) continue;
          const dark =
            index < codewords.length * 8 &&
            (((codewords[index >>> 3] ?? 0) >>> (7 - (index & 7))) & 1) !== 0;
          this.modules[y]![x] = dark;
          index++;
        }
      }
    }
  }

  applyMask(mask: number): void {
    const condition = MASKS[mask];
    if (condition === undefined) throw new RangeError('mask must be 0-7');
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        if (!this.reserved[y]![x] && condition(x, y)) this.modules[y]![x] = !this.modules[y]![x];
      }
    }
  }

  /** Total penalty from the four ISO/IEC 18004 rules. */
  penalty(): number {
    const n = this.size;
    let total = 0;
    const lines: boolean[][] = [];
    for (let i = 0; i < n; i++) {
      lines.push(this.modules[i]!);
      lines.push(this.modules.map((row) => row[i]!));
    }
    for (const line of lines) {
      // rule 1: runs of five or more of one colour
      let run = 1;
      for (let i = 1; i <= n; i++) {
        if (i < n && line[i] === line[i - 1]) run++;
        else {
          if (run >= 5) total += 3 + (run - 5);
          run = 1;
        }
      }
      // rule 3: 1:1:3:1:1 finder-like pattern with four light modules on either side
      for (let i = 0; i + 11 <= n; i++) {
        const window = line
          .slice(i, i + 11)
          .map((m) => (m ? 1 : 0))
          .join('');
        if (window === '10111010000' || window === '00001011101') total += 40;
      }
    }
    // rule 2: 2x2 blocks of one colour
    for (let y = 0; y < n - 1; y++) {
      for (let x = 0; x < n - 1; x++) {
        const c = this.get(x, y);
        if (c === this.get(x + 1, y) && c === this.get(x, y + 1) && c === this.get(x + 1, y + 1))
          total += 3;
      }
    }
    // rule 4: balance of dark and light
    const dark = this.modules.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
    total += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
    return total;
  }
}
