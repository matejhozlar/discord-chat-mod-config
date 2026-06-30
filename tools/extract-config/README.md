# extract-config

Build-time generator that turns the Discord Chat Mod's Java config classes into
the base schema the builder consumes. One toolchain with the app: a
`web-tree-sitter` + `tree-sitter-java` AST parse, no JVM (see PLAN.md §7).

## What it does

1. Read-only shallow **public** `git clone` of `denisnumb/discord-chat-mod` at a
   pinned tag/branch (no auth, no granted access), or read a local checkout.
2. Parse `ConfigDefaults` / `ConfigComments` (text blocks, `String.format`,
   `List.of`, escapes), the `configs/*` load methods (ordered keys, defaults,
   comments, numeric/enum/json/color constraints), `ChannelCategory` (the 11
   override keys), and `data/minecraft_locales/*.json` (the `modLocale` enum).
3. Emit `src/data/schema/<modVersion>.json`.

## Run

```sh
# From a local mod checkout (writes src/data/schema/<version>.json):
pnpm extract -- --mod-dir /path/to/discord-chat-mod --write-fixtures

# From a pinned public tag/branch (CI path):
pnpm extract -- --mod-ref 1.21.11

# Hermetic, from the committed Java fixtures:
pnpm extract -- --fixtures --out /tmp/schema.json
```

## Cross-checks (drift guards, PLAN.md §7.2)

```sh
pnpm crosscheck -- --mod-dir /path/to/discord-chat-mod
```

- **Golden TOML**: re-emitting the all-defaults config from the committed schema
  must equal `tools/fixtures/<version>/*.toml`. The golden is **builder-derived**
  (deterministic, escaped-basic-string TOML), not captured from the mod's
  NightConfig writer (there is no JVM here). Its job is to make any change in
  extraction a reviewable diff. The comment-faithful production serializer is
  Phase 2; the live Gradle harness that compares against real mod output is
  Phase 6.
- **Cross-branch hash**: the config package must hash identically across all six
  Minecraft branches (after normalizing away trailing whitespace and redundant
  imports), enforcing the "one schema per mod version" assumption. Needs a clone
  with the `origin/<branch>` refs present.

## Tests

`pnpm test` runs the Vitest suite against the committed Java fixtures under
`__fixtures__/` (hermetic, no clone or JVM): evaluator unit tests, full schema
shape/constraints, and the cross-check pure functions.
