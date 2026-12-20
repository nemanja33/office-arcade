---
paths:
  - "packages/web/**/*.ts"
  - "packages/web/**/*.html"
  - "games/*/web/**"
---

# Angular components and DI

- Written for Angular 22 defaults: standalone, OnPush change detection and zoneless are the defaults. Don't write `standalone: true` or `changeDetection: OnPush`. If `package.json` pins an older major, stop and ask before adding them.
- `input()`, `output()`, `model()` functions; never `@Input`/`@Output`. Host bindings and listeners in the component's `host` object; never `@HostBinding`/`@HostListener`.
- `inject()` for DI, never constructor injection. No NgModules.
- One class per file; the file name matches the class in lowercase-hyphen (`ReplyAllHost` in `host.ts`, with `.html`, `.css`, `.spec.ts` beside it).
- Prefer the CLI (`ng generate`) for new components so files follow current schematics.
- Components are presentational: they render the view from `RoomConnection` and emit intents. No game rules, no sockets, no timers that decide outcomes.
- Typed everything: no `any`, use `unknown` and narrow. Derive types from the shared zod schemas.
- Don't reach into another feature's or game's internals; use its public export or the registry.
