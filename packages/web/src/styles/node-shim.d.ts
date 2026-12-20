// Just enough of Node for the stylesheet specs, which read CSS from disk. `@types/node` is not an
// approved dependency, and the test builder does not expose CSS as text through `?raw`.
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
}
declare module 'node:path' {
  export function resolve(...parts: string[]): string;
}
declare const process: { cwd(): string };
