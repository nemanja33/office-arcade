import { gfMul, gfPow } from './gf256';

/** Generator polynomial (x - a^0)(x - a^1)...(x - a^(degree-1)), highest power first, leading 1 included. */
export function generatorPolynomial(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    poly.forEach((coef, j) => {
      next[j] = (next[j] ?? 0) ^ coef;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(coef, gfPow(i));
    });
    poly = next;
  }
  return poly;
}

/** The `ecLength` error-correction codewords for `data` (remainder of data * x^ecLength divided by the generator). */
export function reedSolomonEncode(data: readonly number[], ecLength: number): number[] {
  const generator = generatorPolynomial(ecLength);
  const remainder = new Array<number>(ecLength).fill(0);
  for (const byte of data) {
    const factor = byte ^ (remainder.shift() ?? 0);
    remainder.push(0);
    for (let i = 0; i < ecLength; i++) {
      remainder[i] = (remainder[i] ?? 0) ^ gfMul(generator[i + 1] ?? 0, factor);
    }
  }
  return remainder;
}

/** Evaluates the codeword polynomial at a^0 .. a^(ecLength-1). All zeros means a valid codeword. */
export function syndromes(codeword: readonly number[], ecLength: number): number[] {
  const result: number[] = [];
  for (let i = 0; i < ecLength; i++) {
    let acc = 0;
    for (const byte of codeword) acc = gfMul(acc, gfPow(i)) ^ byte;
    result.push(acc);
  }
  return result;
}
