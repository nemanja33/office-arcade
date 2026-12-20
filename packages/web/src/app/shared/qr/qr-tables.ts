/**
 * Tables from ISO/IEC 18004 for error correction level M, versions 1-10 (the range a join link needs).
 * Block structure is Table 9 ("Number of error correction codewords and blocks"); alignment
 * pattern centres are Annex E. Each row was cross-checked: blocks * (data + ec) equals the version's total codewords.
 */

export interface VersionSpec {
  readonly version: number;
  /** Error-correction codewords in every block. */
  readonly ecPerBlock: number;
  /** [number of blocks, data codewords per block] groups, in block order. */
  readonly groups: readonly (readonly [number, number])[];
  /** Alignment pattern centre coordinates (row and column share the list). */
  readonly alignment: readonly number[];
  /** Leftover bits after the last codeword. */
  readonly remainderBits: number;
  readonly totalCodewords: number;
}

const rows: [number, number, [number, number][], number[], number, number][] = [
  [1, 10, [[1, 16]], [], 0, 26],
  [2, 16, [[1, 28]], [6, 18], 7, 44],
  [3, 26, [[1, 44]], [6, 22], 7, 70],
  [4, 18, [[2, 32]], [6, 26], 7, 100],
  [5, 24, [[2, 43]], [6, 30], 7, 134],
  [6, 16, [[4, 27]], [6, 34], 7, 172],
  [7, 18, [[4, 31]], [6, 22, 38], 0, 196],
  [
    8,
    22,
    [
      [2, 38],
      [2, 39],
    ],
    [6, 24, 42],
    0,
    242,
  ],
  [
    9,
    22,
    [
      [3, 36],
      [2, 37],
    ],
    [6, 26, 46],
    0,
    292,
  ],
  [
    10,
    26,
    [
      [4, 43],
      [1, 44],
    ],
    [6, 28, 50],
    0,
    346,
  ],
];

export const VERSIONS: readonly VersionSpec[] = rows.map(
  ([version, ecPerBlock, groups, alignment, remainderBits, totalCodewords]) => ({
    version,
    ecPerBlock,
    groups,
    alignment,
    remainderBits,
    totalCodewords,
  }),
);

export const MAX_VERSION = 10;

export const sizeOf = (version: number): number => 17 + 4 * version;

export const dataCodewords = (spec: VersionSpec): number =>
  spec.groups.reduce((n, [blocks, size]) => n + blocks * size, 0);

/** Bits in the byte-mode character count field: 8 up to version 9, 16 from version 10. */
export const countBits = (version: number): number => (version < 10 ? 8 : 16);

/** How many bytes of text a version holds at level M in byte mode. */
export function byteCapacity(spec: VersionSpec): number {
  return Math.floor((dataCodewords(spec) * 8 - 4 - countBits(spec.version)) / 8);
}

/** Error correction level M is bits 00 in the format information. */
export const EC_LEVEL_M_BITS = 0b00;
