# DJ decisions

The rules behind the DJ console's automatic choices live in one PureScript
library, `purescript/dj` (package `rocksky-dj`), so web and desktop share a
single, unit-tested implementation:

- `Rocksky.Dj.Key`: key parsing (`F#m`, `8A`) and Camelot wheel distance.
- `Rocksky.Dj.Tempo`: tempo gap and the sync pitch, allowing half and double time.
- `Rocksky.Dj.Transition`: how long to blend, whether to sync, where the phrase lines fall.
- `Rocksky.Dj.Programme`: the Auto DJ order of a set.

`dist/index.js` is the bundle of `Rocksky.Dj`, the module's plain-JavaScript
face. It is committed so the apps build without a PureScript toolchain;
`dist/index.d.ts` is written by hand to match it.

After changing the library, from `purescript/`:

```sh
bun run dj:test     # spago test -p rocksky-dj
bun run dj:bundle   # rebuilds apps/shared/dj/dist/index.js
```

The apps import it through `apps/shared/browser/autoDj.ts`,
`apps/shared/browser/musicKey.ts` and `src/lib/dj/transition.ts`.
