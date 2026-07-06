# discord-chat-mod-config

A static, client-only web app for assembling a **valid** [Discord Chat Mod](https://github.com/denisnumb/discord-chat-mod)
config without hand-editing TOML. Versioned by mod release (the config is
byte-identical across the mod's Minecraft branches), with auto-extracted
option metadata, a live TOML preview, import/export, and account-free sharing.

See [`PLAN.md`](./PLAN.md) for the authoritative architecture, schema model,
extraction pipeline, deployment, and phased roadmap.

## Status

Phases 0-4 are implemented: scaffold, extraction pipeline, runtime model with
zod validation, all widgets (flat and dynamic, including the validated JSON
style editor), TOML/JSON import with legacy migration, account-free share
links (compressed diff in the URL hash, secrets excluded by default),
secret-safe export, and the warn-but-allow completion review. Overlay content
and polish land in Phase 5.

## Stack

React 19, Vite 6, TypeScript (strict ESM), react-router v7, Tailwind v4, zod v4,
and `@createrington/ui` from the private Gitea npm registry. pnpm, Node >= 22.

## Develop

```sh
pnpm install      # needs the @createrington registry in .npmrc
pnpm dev          # Vite dev server
pnpm build        # static build -> dist/
pnpm typecheck    # app + tools
pnpm lint
pnpm test         # Vitest (extractor suite)
```

## Config extraction

`tools/extract-config` parses the mod's Java config classes (tree-sitter, no
JVM) into `src/data/schema/<modVersion>.json`. See
[`tools/extract-config/README.md`](./tools/extract-config/README.md).

```sh
pnpm extract -- --mod-dir /path/to/discord-chat-mod --write-fixtures
pnpm crosscheck -- --mod-dir /path/to/discord-chat-mod
```
