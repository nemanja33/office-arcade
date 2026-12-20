/** Anything that survives `JSON.parse(JSON.stringify(v))` unchanged. */
export type JsonValue =
  string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

function isPlainObject(value: object): boolean {
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function walk(value: unknown, path: string, ancestors: object[]): void {
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return;
    case 'number':
      if (!Number.isFinite(value)) throw new Error(`Not JSON-safe at ${path}: ${String(value)}`);
      return;
    case 'undefined':
      throw new Error(`Not JSON-safe at ${path}: undefined`);
    case 'function':
    case 'symbol':
    case 'bigint':
      throw new Error(`Not JSON-safe at ${path}: ${typeof value}`);
    case 'object':
      break;
  }
  if (value === null) return;
  const obj = value as object;
  if (ancestors.includes(obj)) throw new Error(`Not JSON-safe at ${path}: cycle`);
  if (Array.isArray(obj)) {
    ancestors.push(obj);
    obj.forEach((item: unknown, i) => walk(item, `${path}[${i}]`, ancestors));
    ancestors.pop();
    return;
  }
  if (!isPlainObject(obj)) {
    const name = obj.constructor?.name ?? 'object';
    throw new Error(`Not JSON-safe at ${path}: ${name} instance`);
  }
  ancestors.push(obj);
  for (const [key, child] of Object.entries(obj)) walk(child, `${path}.${key}`, ancestors);
  ancestors.pop();
}

/**
 * Throws if `value` would not survive a JSON round trip: `undefined` values, NaN/Infinity, Map, Set,
 * Date, class instances, functions and cycles. Game state and room state must pass this, because a
 * hibernated room is rebuilt from storage.
 */
export function assertJsonRoundTrip(value: unknown): asserts value is JsonValue {
  walk(value, '$', []);
}
