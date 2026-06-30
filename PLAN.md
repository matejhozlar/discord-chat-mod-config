# Discord Chat Mod — Web Config Builder: Implementation Plan

> Status: planning only. No application code is written yet and nothing is committed.
> This document is the single deliverable. It is grounded in two prior investigations:
> - `discord-chat-mod/CONFIG-BUILDER-SCOPING.md` (config structure, consistency, extraction, data model)
> - `Createrington/skin-api/UI-CONVENTIONS-CONTEXT.md` (stack + `@createrington/ui` conventions)
>
> Repo: `discord-chat-mod-config` (this repo, currently empty: no commits, only `.git` + `.claude`).
> Target mod: `denisnumb/discord-chat-mod`, mod version **2.7.0**, identical config across all six MC branches.

---

## 0. Goal & confirmed decisions

Build a static, client-only web app that lets a server admin assemble a **valid** Discord Chat Mod config
without hand-editing TOML. The app:

- is versioned by **mod release** (start at **2.7.0**, latest-first), because the config is byte-identical
  across the six MC-version branches (only one schema per mod release is needed);
- **auto-extracts** the option set / types / defaults / comments / validation from the mod's Java, then layers
  a **hand-authored overlay** (labels, help, images, showcases, widget hints, grouping);
- renders each option with the right widget, shows a **live TOML preview**, and supports **import/export** and
  **share-without-accounts**;
- replicates the mod's cheap Java validation in **zod** so the builder can't emit a config the mod silently resets.

Locked-in decisions this plan is built around:

| Decision | Choice |
|---|---|
| Home repo | This repo (`discord-chat-mod-config`) |
| Stack | **React 19** — verified supported: `@createrington/ui@0.8.1` peerDeps are `react: ">=18"` / `react-dom: ">=18"` (no `^18` cap; Radix deps all React-19-capable). See §2.4. TS strict ESM, Vite 6, react-router v7, Tailwind v4, pnpm |
| Design system | `@createrington/ui` from the private Gitea npm registry (`.npmrc` registry line mandatory) |
| Validation source of truth | zod v4 (`z.infer` for types) |
| Accounts | None |
| Deployment | **Self-hosted on the user's Hetzner box**, static assets built in CI and served by nginx, via a **Gitea Actions workflow modeled on skin-api's** `frontend` job. App-only (no marketing/legal). Vite `base: "/"` (dedicated subdomain at root). See §9. |
| Non-commercial | Purely functional; no monetization, marketing, or legal pages. Looks good, but functionality first. |
| Sharing | Export/import (TOML + JSON) as baseline **+** sparse-diff-compressed URL-hash links; optional shortener deferred |
| Embed editing | Validated textarea for v1; visual embed editor deferred |
| Validation scope | Replicate the cheap Java rules (numeric ranges, enums, color hex, JSON `content`/`embed` rule) in zod |
| Secrets | Excluded from shares/exports by default; secret inputs reuse skin-api's **`Sensitive`** component + its CSS (blurred same-shape decoy, click-to-reveal). See §4.6, §5.4. |
| Finishing a config | A **completion-review** modal (warn-but-allow) surfacing "required-to-run" vs optional fields. Replaces the old export-strictness question. See §4.7. |
| Mod source access | CI does a read-only **public `git clone`** of `denisnumb/discord-chat-mod` at a tag/branch; no authed/granted access. See §7.3. |

---

## 1. Ground truth: the 2.7.0 config (verified against source)

Two TOML files are written by `ConfigManager` into `./config/`. Section **emit order** (from
`ConfigManager.loadCommon`) is authoritative for round-trip fidelity:

`discord_chat_mod-common.toml`
1. **root** (`CommonConfig`) → `discordBotToken`, `modLocale`, `utcOffsetHours`, `enableBotPresenceStatus`, `mentionBots`
2. **`[[guilds]]`** (`DiscordGuildsConfig`, array of tables, repeatable)
3. **`logsConfig`** (`LogsConfig`, 9 options)
4. **`webhookModeConfig`** (`WebhookModeConfig`, 6 options)
5. **`discordProxyConfig`** (`DiscordProxyConfig`, 4 options)
6. **`minecraftChatStyle`** (`MinecraftChatStyleConfig`, 19 options)
7. **`discordChatStyle`** (`DiscordChatStyleConfig`, 28 options)

`discord_chat_mod-client.toml`
- **root** (`ClientConfig`) → `emojifulCompatibility`(bool, def `false`), `maxChatHistory`(int, **≥20**, def `500`)

### 1.1 Leaf options, types, defaults

Root (common): `discordBotToken`(str, `""`, **secret**), `modLocale`(enum-ish str, `"en_us"`, one of **138** codes
under the mod's `data/minecraft_locales/*.json`), `utcOffsetHours`(int, `0`, **−12..14**),
`enableBotPresenceStatus`(bool, `true`), `mentionBots`(bool, `true`).

`logsConfig`: `logDiscordMessages`(bool,`true`), `logDiscordErrorsToServerChat`(bool,`true`),
`discordErrorsChatPlayerSelector`(str,`"@a"`), `serverLogsToDiscordEnabled`(bool,`false`),
`serverLogsToDiscordLoggingLevel`(**enum `INFO|WARN|ERROR`**, `"INFO"`), `serverLogsPattern`(str, log4j pattern),
`commandLogEnabled`(bool,`false`), `commandLogMinPermissionLevel`(int,`2`,**0..4**),
`commandLogIgnoredCommands`(list<string>,`[]`).

`webhookModeConfig`: `enableWebhookMode`(bool,`false`), `webhookServerName`(str,`"Minecraft Server"`),
`webhookServerAvatarUrl`(str-url,`""`), `enableSetAvatarUrlCommand`(bool,`true`),
`webhookPlayerAvatarUrl`(str-url, `https://mc-heads.net/avatar/<name>.png`),
`webhookPlayerDefaultAvatarUrl`(str-url). Avatar URLs support `<uuid>`/`<name>`/`<texture>` tokens.

`discordProxyConfig`: `proxyHostname`(str,`""`), `proxyPort`(int,`1234`,**0..65535**), `proxyUser`(str,`""`),
`proxyPassword`(str,`""`, **secret, has no comment in Java**).

`minecraftChatStyle`: `enableMinecraftChatCustomization`(bool,`false`),
`minecraftChatLinkColor`(**color `#rrggbb`**, `"#00b7ff"`), + **17 template strings** using `<color>…<color/>`
tags and `{placeholder}` tokens. Three are uncommented in Java (`minecraftPlayerDeathNameStyle`,
`minecraftPlayerDeathSecondEntityNameStyle`, `minecraftPlayerDeathWeaponStyle`).

`discordChatStyle` (28 fields): **21 are JSON-blob strings** validated to be parseable JSON containing a
`content` or `embed` key (blank → falls back to default); **7 are plain strings**
(`discordPlayerDeathCauseStyle`, `…DeathNameStyle`, `…DeathSecondEntityStyle`, `…DeathWeaponStyle`,
`discordPinnedStatusMessagePlayerListDelimiter` def `"\n"`, `…PlayerListNicknameStyle`,
`discordGuildForwardedMessageUserNameStyle`). Three are uncommented (`…DeathNameStyle`,
`…DeathSecondEntityStyle`, `…DeathWeaponStyle`). JSON defaults are Java text-blocks (multi-line).

### 1.2 Dynamic / open-ended structures (the hard part)

- **`[[guilds]]`** — array of tables (repeatable; user adds N Discord servers). Each guild:
  `guildId`, `defaultChannelId`, `serverLogsChannelId`, `enablePinnedStatusMessage`(bool),
  `enableSlashCommands`(bool), plus two sub-tables:
  - **`slashCommandPermissions`** — `mode`(**enum `merge|top-role`**, def `merge`), `allow`(list), `deny`(list),
    **plus arbitrary `<RoleName>` sub-tables** each `{allow, deny}` (open-ended map keyed by role name/ID; the
    default config seeds one `ExampleRole`).
  - **`channelOverrides`** — `duplicateMessages`(bool, def `false`) **plus 11 fixed channel-id keys** from the
    `ChannelCategory` enum (`pinnedStatusMessageChannelId`, `deathsChannelId`, `advancementsChannelId`,
    `serverStartStopChannelId`, `playerJoinLeaveChannelId`, `playerChatMessagesChannelId`,
    `screenshotsChannelId`, `tellrawChannelId`, `sayChannelId`, `meChannelId`, `commandLogChannelId`).
    Each defaults to `""` (inherit `defaultChannelId`); **`"-1"` disables** that category (confirmed in
    `ConfigComments`). `pinnedStatusMessageChannelId` has no `-1` disable note in the comments (it is gated by
    `enablePinnedStatusMessage` instead).

### 1.3 Validation that lives ONLY in Java (must be mirrored in zod)

| Path | Rule |
|---|---|
| `utcOffsetHours` | clamp to −12..14 |
| `logsConfig.commandLogMinPermissionLevel` | clamp to 0..4 |
| `logsConfig.serverLogsToDiscordLoggingLevel` | case-insensitive `^(INFO\|WARN\|ERROR)$`, else default |
| `discordProxyConfig.proxyPort` | 0..65535, else reset to `1234` |
| `client.maxChatHistory` | min 20 |
| `guilds.*.slashCommandPermissions.mode` | case-insensitive `merge\|top-role`, else `merge` |
| `discordChatStyle.*` (21 JSON fields) | parse as JSON **and** contain `content` or `embed` (blank → default) |
| `minecraftChatStyle.minecraftChatLinkColor` | hex color (`ColorUtils.parseColor`) |

**Key risk this addresses:** if the builder emits a value the mod rejects, the mod *silently resets it* on load.
Mirroring these eight rule families in zod (and clamping on import) is what makes the builder trustworthy.

### 1.4 Migration / deprecation logic (matters for import round-trip)

The mod actively migrates old configs on load; the builder's TOML import must not choke on legacy shapes:

- `LogsConfig.migrateOrElse` — moves log fields from common root into `logsConfig` (pre-2.6.4 configs).
- `DiscordGuildsConfig.migrateSlashCommandsConfig` — `slashCommands.enableSlashCommands → enableSlashCommands`;
  `slashCommandAllowedRoles → slashCommandPermissions.<Role>{allow:["*"]}`; removes the old `slashCommands` table.
- `ConfigManager.removeDeprecatedParameters` — strips a fixed list of legacy keys.

For v1, the importer should (a) accept current-shape TOML cleanly, (b) tolerate-and-drop unknown legacy keys with
a warning, and (c) apply the two simple key renames above. Full historical migration parity is out of scope.

---

## 2. Architecture

A **single standalone pnpm package** (not a monorepo), matching the skin-api client conventions. Pure client-side
SPA: no backend in v1. The "data plane" (config schemas + overlays) is generated by a build-time **tools/** pipeline
and bundled into the app.

### 2.1 Layered runtime model

```
                Java source (per mod ref)
                        │  tools/extract-config  (AST parse + cross-check)
                        ▼
   src/data/schema/<version>.json     ← AUTO-GENERATED base (structure/type/default/comment/constraints)
                        │
   widget-defaults.json               ← SHARED defaults keyed by type (type → widget + per-widget defaults)
                        │
   src/data/overlay/<version>.json    ← HUMAN overlay keyed by dotted path (label/help/media/widget/group/order)
                        │  lib/schema-model.ts  (deterministic merge)
                        ▼
              Runtime model (in-memory)
                 ├─ lib/build-zod.ts   → zod schema (validation + z.infer types)
                 └─ widgets/*          → rendered form
                        │
              Form state ⇄ TOML (lib/toml-serialize / toml-parse)
              Form state ⇄ share hash (lib/share-codec)
```

**Merge precedence** (deterministic, codified in `schema-model.ts`):
1. **Base** is authoritative for *structure & validation*: `{ path, type, default, comment, constraints, section,
   sourceOrder }`. Overlay may **not** change `type`/`default`/`constraints`.
2. **widget-defaults[type]** fills presentation defaults broadly (e.g. every `integer` → `widget:"number"`).
3. **overlay[path]** is highest precedence for *presentation only*: `label`, `help`, `media`, `showcase`,
   `widget` (override), `group`, `order`, `placeholder`, `secret`, `enumLabels`, `tokens`.

Result node (conceptual): `{ ...base, widget, label, help, media?, showcase?, group, order, secret? }`.

### 2.2 Repo / folder layout (aligned to skin-api §7)

```
discord-chat-mod-config/
  .npmrc                     # @createrington registry line (MANDATORY) + shamefully-hoist
  .prettierrc  .editorconfig .gitignore
  package.json               # "type":"module", private, packageManager pnpm@10.x, node >=22
  pnpm-lock.yaml
  tsconfig.base.json  tsconfig.json  tsconfig.tools.json
  vite.config.ts  eslint.config.js  index.html
  .gitea/
    actions/setup/action.yml # trimmed copy of skin-api's setup (Node 22 + pnpm + cache + frozen install; NO gl/Xvfb/Mesa)
    workflows/
      ci.yml                 # format / lint / typecheck / test / build (modeled on skin-api ci.yml, trimmed)
      deploy.yml             # build static → rsync to /var/www on Hetzner (modeled on skin-api deploy.yml `frontend` job)
      extract-schema.yml     # workflow_dispatch: clone mod at tag → regenerate schema → open PR (§7.3)
  public/
    fonts/                   # Geist, JetBrains Mono (self-hosted, preloaded)
    media/<version>/         # overlay images/showcases, served at /media/...
  tools/
    extract-config/          # Node/TS generator (one toolchain with the app)
      index.ts               # CLI: --mod-ref <ref> --out src/data/schema/<v>.json
      parse-defaults.ts      # ConfigDefaults.java → { CONST → literal } (text-blocks, List.of)
      parse-comments.ts      # ConfigComments.java → { CONST → string } (resolve String.format)
      parse-configs.ts       # configs/*.java → ordered nodes + constraints (if-clamps/regex/enum)
      parse-channels.ts      # ChannelCategory.java → 11 override keys + comments
      collect-locales.ts     # data/minecraft_locales/*.json → modLocale enum values
      emit-schema.ts         # assemble base schema JSON
      crosscheck.ts          # Option-B drift guard vs golden emitted TOML + cross-branch hash
    fixtures/<version>/       # golden emitted *.toml + per-branch config hashes
  widget-defaults.json        # shared type→widget defaults (committed, hand-authored, version-agnostic)
  src/
    main.tsx App.tsx index.css
    components/
      ui/                    # vendored shadcn primitives (forwardRef'd): textarea, slider, toggle-group, combobox
      sensitive.tsx          # COPIED verbatim from skin-api packages/client/src/components/sensitive.tsx
      version-selector.tsx
      config-section.tsx     # Accordion/Card per logical section
      option-field.tsx       # dispatch node.widget → widgets/*
      live-toml-preview.tsx  # two-file preview + copy/download
      completion-review.tsx  # finish-review modal: required-to-run vs optional (§4.7)
      import-dialog.tsx  share-dialog.tsx
      error-banner.tsx  loader.tsx  confirm-dialog.tsx
    widgets/                 # one component per widget kind (see §4.2)
      string-widget.tsx number-widget.tsx boolean-widget.tsx enum-widget.tsx
      locale-widget.tsx string-list-widget.tsx color-widget.tsx json-style-widget.tsx
      template-string-widget.tsx guilds-widget.tsx role-permissions-widget.tsx
      channel-overrides-widget.tsx
    lib/
      versions.ts            # registry: available versions, which is "latest"
      schema-model.ts        # load + merge base/overlay/widget-defaults → runtime model
      build-zod.ts           # runtime model → zod schema (per file)
      config-state.ts        # state type + defaults init from model
      use-config-store.ts    # useReducer-based store (no external dep needed)
      toml-serialize.ts      # state → { common, client } TOML (comment-faithful)
      toml-parse.ts          # TOML → state (round-trip + clamp/migrate + warnings)
      share-codec.ts         # sparse-diff + deflate + base64url ⇄ state (URL hash)
      completeness.ts        # evaluate required-to-run / conditional flags → review findings (§4.7)
      format.ts  page-meta.ts
    data/
      schema/<version>.json  # AUTO-GENERATED (PR-reviewed)
      overlay/<version>.json # HUMAN-authored
      registry.ts            # import.meta.glob of schema/* + overlay/*  → typed maps
    pages/
      Builder.tsx            # main route (default + /v/:version)
      Landing.tsx            # optional marketing page (scoped CSS register #2)
      NotFound.tsx
    styles/                  # optional .cfg-landing scoped CSS for a marketing page
```

Conventions to follow exactly (from UI doc): `@/` → `src/`; route pages `PascalCase.tsx`, shared components
`kebab-case.tsx`, lib helpers `kebab-case.ts`; named exports; **explicit return types on every function**
(`: ReactElement`); `strict` + `noUncheckedIndexedAccess`; merge classes with `cn`; animated icons via
`useAnimatedHover`. Vendored shadcn primitives: see the React-version note in §2.4 (under React 19 the
`forwardRef` requirement relaxes, but authoring them `forwardRef`'d still works and matches the shared package).

### 2.3 Why static-first works here

The schema, overlay, widget-defaults, and locale list are all **build-time JSON** bundled into the SPA. The
extractor runs in CI (not in the browser). Nothing the builder does at runtime needs a server: validation is zod,
serialization is in-TS, sharing is URL-hash. The only thing that would need a backend is the *optional* share-link
shortener (§5.3), explicitly deferred.

### 2.4 React version — CHECKED decision: use React 19

The UI conventions doc describes skin-api as pinned to React 18.3, but that is **skin-api's own choice, not a
constraint imposed by `@createrington/ui`.** I verified the actual published packages on disk (skin-api's installed
copies):

- **`@createrington/ui@0.8.1` `peerDependencies`:** `react: ">=18"`, `react-dom: ">=18"` — **React 19 satisfies
  this range.** (`@types/react@^18` appears only in the package's *devDependencies*, used for its own build; it does
  not constrain consumers, who bring their own `@types/react`.)
- **Its bundled Radix deps are all React-19-capable versions:** `react-dialog ^1.1.15`, `react-dropdown-menu ^2.1.16`,
  `react-select ^2.2.6`, `react-accordion ^1.2.12`, `react-tabs ^1.1.13`, `react-tooltip ^1.2.8`, `react-popover
  ^1.1.15`, `react-switch ^1.2.6`, `react-slot ^1.1.0`, etc. The `@radix-ui/react-*` 1.1.x/1.2.x/2.x line added
  React 19 to its peer ranges, so none of these block 19.
- **`@createrington/icons@0.3.4` `peerDependencies`:** `react: ">=18"`, `react-dom: ">=18"`, `motion: ">=11"` — also
  fine on 19.
- **Rest of the stack:** `@vitejs/plugin-react` 4, `react-router-dom` v7, `motion` 12, `cmdk` 1.x, `lucide-react` all
  support React 19.

**The `forwardRef` rule in the UI doc is React-18-specific.** Under React 18 a plain function component can't receive
a `ref` (ref isn't a normal prop), so Radix's ref-forwarding / roving-focus requires vendored primitives to be
`React.forwardRef`'d. **Under React 19, `ref` is a regular prop**, so that requirement is lifted — vendored shadcn
primitives may use the modern ref-as-prop style *or* `forwardRef` (both work). `@createrington/ui` itself ships its
components `forwardRef`'d, which is compatible with both React 18 and 19, so nothing in the package breaks.

**Decision: build the new app on React 19** (`react@^19`, `react-dom@^19`, `@types/react@^19`,
`@types/react-dom@^19`). Only fall back to 18.3 if a concrete incompatibility surfaces — none was found in the
package metadata. **One small caveat to budget for in Phase 0:** React 19 removed a few legacy TS types (e.g. the
implicit `children` on `FC`, some `JSX.Element` globals moved under `React.JSX`). `@createrington/ui` ships compiled
`.d.ts` built against React 18 types; a quick typecheck spike at scaffold time confirms they resolve cleanly under
`@types/react@19` (expected to, since the components use `ReactElement`/`ReactNode`, which are unchanged). If any
type friction appears it is cosmetic and local, not a reason to abandon 19.

---

## 3. The three-layer schema model — concrete file shapes

### 3.1 Base schema (auto-generated): `src/data/schema/2.7.0.json`

```jsonc
{
  "modVersion": "2.7.0",
  "minecraftVersions": ["1.20.1","1.21.1","1.21.8","1.21.9","1.21.10","1.21.11"],
  "files": {
    "common": {
      "fileName": "discord_chat_mod-common.toml",
      "nodes": [
        { "path": "discordBotToken", "type": "string", "default": "", "section": "general",
          "sourceOrder": 0, "comment": "Your Discord bot token …" },
        { "path": "modLocale", "type": "enum", "default": "en_us", "section": "general", "sourceOrder": 1,
          "enumValues": ["en_us","ru_ru","…138 total…"], "comment": "Locale used by the mod …" },
        { "path": "utcOffsetHours", "type": "integer", "default": 0, "section": "general", "sourceOrder": 2,
          "constraints": { "min": -12, "max": 14 }, "comment": "The offset of the current time from UTC …" },
        { "path": "enableBotPresenceStatus", "type": "boolean", "default": true, "section": "general", "sourceOrder": 3 },
        { "path": "mentionBots", "type": "boolean", "default": true, "section": "general", "sourceOrder": 4 },

        { "path": "guilds", "type": "array<table>", "section": "guilds", "sourceOrder": 5,
          "repeatable": true, "itemSchemaRef": "#guild" },

        { "path": "logsConfig.serverLogsToDiscordLoggingLevel", "type": "enum", "default": "INFO",
          "section": "logs", "enumValues": ["INFO","WARN","ERROR"], "constraints": { "ci": true } },
        { "path": "logsConfig.commandLogMinPermissionLevel", "type": "integer", "default": 2,
          "section": "logs", "constraints": { "min": 0, "max": 4 } },
        { "path": "logsConfig.commandLogIgnoredCommands", "type": "list<string>", "default": [], "section": "logs" },
        // … remaining logsConfig / webhookModeConfig / discordProxyConfig / minecraftChatStyle nodes …

        { "path": "discordChatStyle.discordPlayerJoinedStyle", "type": "json", "section": "discordStyle",
          "default": "{\n  \"embed\": { \"author\": { … } }\n}",
          "constraints": { "jsonRequiresKey": ["content","embed"] } },
        { "path": "discordChatStyle.discordPlayerDeathNameStyle", "type": "string", "section": "discordStyle",
          "default": "{player}", "comment": null }
      ]
    },
    "client": {
      "fileName": "discord_chat_mod-client.toml",
      "nodes": [
        { "path": "emojifulCompatibility", "type": "boolean", "default": false, "section": "client" },
        { "path": "maxChatHistory", "type": "integer", "default": 500, "section": "client",
          "constraints": { "min": 20 } }
      ]
    }
  },
  "itemSchemas": {
    "guild": {
      "nodes": [
        { "path": "guildId", "type": "string", "default": "" },
        { "path": "defaultChannelId", "type": "string", "default": "" },
        { "path": "serverLogsChannelId", "type": "string", "default": "" },
        { "path": "enablePinnedStatusMessage", "type": "boolean", "default": true },
        { "path": "enableSlashCommands", "type": "boolean", "default": true },
        { "path": "slashCommandPermissions.mode", "type": "enum", "default": "merge",
          "enumValues": ["merge","top-role"], "constraints": { "ci": true } },
        { "path": "slashCommandPermissions.allow", "type": "list<string>", "default": [] },
        { "path": "slashCommandPermissions.deny", "type": "list<string>", "default": [] },
        { "path": "slashCommandPermissions.*", "type": "map<table>", "keyLabel": "Role name or ID",
          "itemSchemaRef": "#rolePerms" },
        { "path": "channelOverrides.duplicateMessages", "type": "boolean", "default": false },
        { "path": "channelOverrides.pinnedStatusMessageChannelId", "type": "channel-id", "default": "",
          "constraints": { "disableSentinel": null } },
        { "path": "channelOverrides.deathsChannelId", "type": "channel-id", "default": "",
          "constraints": { "disableSentinel": "-1" } }
        // … 9 more channelOverrides keys, all disableSentinel "-1" …
      ]
    },
    "rolePerms": {
      "nodes": [
        { "path": "allow", "type": "list<string>", "default": [] },
        { "path": "deny", "type": "list<string>", "default": [] }
      ]
    }
  }
}
```

Notes: `comment` is copied verbatim from Java (or `null` for the intentionally-uncommented fields). `constraints`
is the machine form of the §1.3 rules. `type` is a small closed vocabulary the widget map and zod builder both key
off: `string | integer | boolean | list<string> | enum | json | color | channel-id | array<table> | map<table>`.

### 3.2 Shared widget defaults (version-agnostic): `widget-defaults.json`

```jsonc
{
  "byType": {
    "string":        { "widget": "string" },
    "integer":       { "widget": "number" },
    "boolean":       { "widget": "switch" },
    "enum":          { "widget": "select" },
    "list<string>":  { "widget": "string-list" },
    "json":          { "widget": "json-style" },
    "color":         { "widget": "color" },
    "channel-id":    { "widget": "channel-id" },
    "array<table>":  { "widget": "guilds" },
    "map<table>":    { "widget": "role-permissions" }
  },
  "sections": {
    "general":      { "title": "General",            "order": 0 },
    "guilds":       { "title": "Discord servers",    "order": 1 },
    "logs":         { "title": "Logging",            "order": 2 },
    "webhook":      { "title": "Webhook mode",       "order": 3 },
    "proxy":        { "title": "Proxy",              "order": 4 },
    "minecraftStyle": { "title": "Minecraft chat style", "order": 5 },
    "discordStyle": { "title": "Discord message style",  "order": 6 },
    "client":       { "title": "Client",             "order": 7 }
  }
}
```

### 3.3 Human overlay (sparse, by dotted path): `src/data/overlay/2.7.0.json`

```jsonc
{
  "discordBotToken": { "label": "Bot token", "widget": "secret", "secret": true, "requiredToRun": true,
    "help": "From the Discord Developer Portal → Bot → Reset Token. Never share this." },
  "modLocale": { "label": "Mod language", "widget": "locale",
    "help": "Language for mod-generated messages. 138 Minecraft locales available." },
  "utcOffsetHours": { "label": "UTC offset (hours)", "widget": "number-slider",
    "help": "Your server's timezone offset so Discord timestamps line up.", "media": ["media/2.7.0/utc-offset.png"] },

  "guilds": { "label": "Discord servers", "itemLabel": "Server",
    "help": "Add one entry per Discord server the mod bridges to." },

  "discordChatStyle.discordPlayerJoinedStyle": { "label": "Player joined embed", "widget": "discord-embed",
    "showcase": "media/2.7.0/join-embed.png", "help": "Must contain a `content` or `embed` key. Markdown supported." },

  "discordProxyConfig.proxyPassword": { "label": "Proxy password", "widget": "secret", "secret": true,
    "requiredToRun": "conditional", "requiredIf": "discordProxyConfig.proxyHostname != ''",
    "help": "Leave blank if your proxy needs no auth." },

  // Per-guild fields (overlay keys for itemSchema nodes are prefixed `guild.`):
  "guild.guildId": { "label": "Discord server (guild) ID", "requiredToRun": true,
    "help": "Right-click your server → Copy Server ID (Developer Mode on)." },
  "guild.defaultChannelId": { "label": "Default channel ID", "requiredToRun": true,
    "help": "Where messages post unless a category override says otherwise." },

  // Supplies labels/help for the Java-uncommented fields:
  "minecraftChatStyle.minecraftPlayerDeathNameStyle": { "label": "Death message — player name",
    "help": "How the dying player's name renders inside the death message." }
}
```

Because the overlay is **keyed by stable dotted paths and is sparse**, it survives regeneration: a new auto-extracted
option appears unannotated (falls back to widget-defaults), and a CI "overlay coverage" check lists unannotated paths
so curators know what to write next. `secret: true` flags fields excluded from share links/JSON export by default and
rendered with the `Sensitive` component (§4.6, §5.4). `requiredToRun` (`true` | `"conditional"` + `requiredIf`)
drives the completion-review step (§4.7); it is hand-authored in the overlay because "needed for the mod to actually
work" is semantic, not extractable from the Java.

---

## 4. UI

### 4.1 Layout

- **Top bar:** app title, **version selector** (`Select`, latest-first; v1 has only `2.7.0`), import button, share button.
- **Left / main:** sectioned form. Each logical section (`General`, `Discord servers`, `Logging`, `Webhook mode`,
  `Proxy`, `Minecraft chat style`, `Discord message style`, `Client`) is a `Card` + `Accordion`/`Collapsible` group.
  Build fields with the `Field` family (`FieldGroup`/`Field`/`FieldLabel`/`FieldDescription`/`FieldError`).
- **Right (sticky on desktop, drawer/`Sheet` on mobile):** **live TOML preview** with two tabs (`common` / `client`),
  per-file Copy and Download, and a validity badge (counts of errors). Below it: per-section "reset to defaults".
- **Help/media:** each option's `help` renders as `FieldDescription`; `media`/`showcase` images render in a
  `Popover`/`Dialog` (lightbox) next to the field via an `Info` icon trigger.

### 4.2 Config-type → widget mapping

| Node `type` (+ overlay `widget`) | Component | UX |
|---|---|---|
| `string` | `string-widget` | `Input` |
| `string` + `secret` | `secret-widget` (wraps copied `Sensitive`) | masked blurred decoy, click-to-reveal; see §4.6 |
| `string` (url) | `string-widget` | `Input type=url`; token hint chips (`<name>`, `<uuid>`, `<texture>`) |
| `color` | `color-widget` | native color input + hex `Input`, kept in sync; zod hex guard |
| `integer` (+ range) | `number-widget` / `number-slider` | `Input type=number` with min/max; `Slider` for small ranges (utcOffset, perm level) |
| `boolean` | `boolean-widget` | `Switch` |
| `enum` (small) | `enum-widget` | `Select` (or `Segmented` for 2–3 options like `mode`, logging level) |
| `enum` (modLocale, 138) | `locale-widget` | searchable combobox (`cmdk`/`Command`) |
| `list<string>` | `string-list-widget` | tag/chip editor: add on Enter, remove on ✕ (allow/deny, ignoredCommands) |
| `json` | `json-style-widget` | `Textarea` (mono) + live JSON parse + `content`/`embed` check + read-only preview stub; **`discord-embed` later** |
| template string (minecraft styles) | `template-string-widget` | `Textarea`/`Input` + `{placeholder}` & `<color>` token palette + (later) live render |
| `array<table>` (guilds) | `guilds-widget` | repeatable `Card` list, add/remove/duplicate, each opens a nested sub-form |
| `map<table>` (role perms) | `role-permissions-widget` | rows of `{ roleName Input, allow chips, deny chips }`, add/remove |
| `channel-id` (11 override keys) | `channel-overrides-widget` | fixed 11 rows: channel-id `Input` + "Disable" `Switch` that sets `-1` (where `disableSentinel` present) |

### 4.3 Rendering manual docs / images / showcases

`option-field.tsx` receives a merged node and renders: label (`FieldLabel`), control (dispatched widget),
`help` (`FieldDescription`), validation (`FieldError` from the per-field zod issue), and an optional media affordance.
`help` falls back to the verbatim Java `comment` when the overlay has none; uncommented Java fields rely on the overlay.

### 4.4 Handling the hard / dynamic structures (concretely)

- **`[[guilds]]`** — `guilds-widget` manages `state.common.guilds: GuildState[]`. "Add server" pushes a default
  guild (seeded from `itemSchemas.guild` defaults, **without** the `ExampleRole`). Each card hosts the guild's flat
  fields plus the two sub-widgets below. Remove/duplicate per card. At least zero guilds allowed (the mod seeds an
  example if none); the builder warns if zero before export.
- **`slashCommandPermissions.<Role>`** — `role-permissions-widget` edits `Record<string, {allow,deny}>`. Role name
  is a free `Input` (validated non-empty, unique, not one of the reserved keys `mode|allow|deny`). `allow`/`deny`
  use the chip editor. The default `ExampleRole` is offered as a one-click "add example" but not forced.
- **`channelOverrides`** — `channel-overrides-widget` renders `duplicateMessages` (`Switch`) + the 11 fixed keys.
  Each key: a channel-id `Input`; empty = "inherit default channel"; a "Disable category" `Switch` writes `-1`
  (disabled for `pinnedStatusMessageChannelId`, which has no `-1` semantics). Serialization always emits all 11 keys
  to match the mod's emitted file.
- **28 `discordChatStyle` fields** — `json-style-widget` for the 21 JSON fields (parse + `content`/`embed` guard +
  pretty/minify toggle + a read-only "this is what Discord-ish output looks like" stub), plain `string-widget` for
  the 7 non-JSON fields. The full **visual embed editor is Phase 6** and slots in behind the same node `type:"json"`
  by swapping the overlay `widget` to `discord-embed`.

### 4.5 Live TOML preview

`live-toml-preview.tsx` calls `toml-serialize.ts` on every state change (debounced) and shows both files. The preview
is the *same* serializer used by Export, so "what you see is what you download." A validity badge surfaces the zod
issue count; invalid fields still render in the preview (so users can see the shape) but Export warns. **Secret values
are masked in the preview** (rendered via `Sensitive`, §4.6) so a screenshot/share of the preview never leaks a token.

### 4.6 Secret inputs — reuse skin-api's `Sensitive` component

Secret fields (`discordBotToken`, `proxyPassword`; any overlay node with `secret: true`) reuse skin-api's redacted-value
component verbatim:

- **Copy `packages/client/src/components/sensitive.tsx`** from skin-api into `src/components/sensitive.tsx`. It is
  self-contained (no external deps; React-19-compatible: `ReactElement` + hooks). It renders a `<button>` showing a
  **deterministic same-shape decoy** (FNV-1a-seeded PRNG over a no-ambiguous-character alphabet, separators passed
  through) under a blur, and toggles to the real value on click (`aria-pressed`, reveal/hide labels). The decoy is
  never derived from anything the real value reveals.
- **Copy its CSS** from skin-api `packages/client/src/styles/dashboard.css` (the `.sensitive`, `.sensitive:hover`,
  `.sensitive--revealed`, and `prefers-reduced-motion` rules: mono font, `filter: blur(2px)`, `user-select: none`,
  120ms transitions). **Drop the `.sa-landing` scope prefix** (this app has no landing scope) and place the rules in
  `index.css` (or a small `src/styles/sensitive.css` imported there). The tokens it uses (`--font-mono`,
  `--muted-foreground`, `--foreground`) resolve from the `@createrington/ui` theme app-wide.
- **`secret-widget.tsx`** composes this for *input*: when not editing, show the `Sensitive` masked decoy; an edit/reveal
  affordance swaps to a real `Input` for typing, then re-masks on blur. This keeps the value off-screen while filling
  the form (shoulder-surfing / screenshot safe) while still allowing entry and a deliberate reveal.

### 4.7 Completion review (finish step) — required-to-run vs optional

When the user signals they are done (a "Review & finish" button; also reachable from Export/Share), open
`completion-review.tsx`: a modal that runs `lib/completeness.ts` over current state and the merged model, then lists
what still needs attention. **Warn-but-allow: it never hard-blocks.** "Export anyway / Copy anyway" is always present.

`completeness.ts` evaluates the overlay `requiredToRun` flags into findings, grouped:

- **Required to actually run** (the mod can't function without these):
  - `discordBotToken` empty → the bot can't connect (top finding).
  - Zero `[[guilds]]`, or any guild with empty `guildId` → no server to bridge.
  - A guild with empty `defaultChannelId` **and** no `channelOverrides` channel set → nowhere to post.
- **Conditionally required** (only when a feature is on):
  - `serverLogsToDiscordEnabled = true` but `serverLogsChannelId` empty.
  - `discordProxyConfig.proxyHostname` set but `proxyPort` is 0/unset.
  - `enableWebhookMode = true` (webhook fields have working defaults, so this is a soft nudge, not a block).
- **Optional suggestions** (everything else has working defaults): unset locale/timezone, untouched style sections,
  plus any zod validity warnings (out-of-range that will be clamped, invalid embed JSON that will fall back to default).

Each finding links to the offending field (scrolls/opens its section). The review is the *mechanism* that replaces the
old "block export on zod errors?" question: the mod will clamp/reset bad values anyway, so the builder's job is to
*tell the user what's missing*, not to forbid export.

### 5.1 Baseline: file export / import (always available)

- **Export TOML** — the real artifact. Two files (`discord_chat_mod-common.toml`, `-client.toml`) via the
  comment-faithful serializer (§6). This is mandatory regardless of any link mechanism.
- **Export JSON** — the builder's own state (sparse diff from defaults), for high-fidelity re-import and as the
  payload format reused by share links.
- **Import** — paste or upload TOML (round-trips through `toml-parse.ts`, §6.2) or a builder JSON.

### 5.2 v1 share links: sparse-diff, compressed, in the URL hash (recommended)

Mechanism (`share-codec.ts`), fully static:

1. Compute the **sparse diff** of state vs the version's defaults (only changed leaves; this is what keeps links
   short, since most users tweak a handful of fields).
2. Wrap as `{ v: "2.7.0", d: <diff> }`, `JSON.stringify`, **deflate** (e.g. `fflate`), **base64url**-encode.
3. Put it in `location.hash` (`#c=<payload>`). The hash never hits a server; loading the page rehydrates state.

Why this over encoding the whole config: a full config (all 90+ options, multiple guilds, 28 embed blobs) is large,
but the **delta** is usually tiny, and deflate handles the repetitive JSON/embed text well. The version is embedded
so links keep working as new schema versions ship.

**Secrets:** `discordBotToken` and `proxyPassword` (overlay `secret:true`) are **excluded from share links and JSON
export by default**, with an explicit "include secrets" opt-in in the share dialog (default off). They are also
masked on-screen (and in the live preview) via the `Sensitive` component (§4.6). This prevents accidental token
leakage through a shared URL *or* a screenshot.

### 5.3 Optional later: a minimal share-link shortener (no accounts)

Only if hash URLs get uncomfortably long for some target (a few chat clients truncate very long URLs). Smallest
possible surface, still account-free:

- A tiny KV service (Cloudflare Workers KV / Deno Deploy KV / a minimal Fastify + Redis, following skin-api §12
  server conventions if self-hosted): `POST /s {payload} → { id }`, `GET /s/:id → { payload }`. Content-addressed
  (id = short hash of payload) so identical configs dedupe and there's nothing to "own."
- Client: share dialog tries the shortener, falls back to the hash link offline. Add a basic rate-limit and a max
  payload size. No PII, no accounts, no expiry needed (or a long TTL).

Adding it later is non-breaking: the codec already produces the payload; the shortener just stores/returns it.

### 5.4 Recommendation

**v1 ships §5.1 (TOML + JSON export/import) + §5.2 (sparse-diff compressed hash links, secrets excluded by default).**
Defer §5.3. This is fully static, self-contained, and covers "send someone my config" without a backend.

---

## 6. TOML serialization & round-trip

### 6.1 Serialize (state → TOML)

The output must match what the mod emits so users paste it directly. `@iarna/toml` (or similar) does not write
comments, and **comment fidelity matters**, so use a **thin custom emitter driven by the schema**:

- Emit keys in `sourceOrder` (root scalars, then `[[guilds]]`, `logsConfig`, `webhookModeConfig`,
  `discordProxyConfig`, `minecraftChatStyle`, `discordChatStyle`).
- Above each key, emit the node's `comment` as `#`-prefixed lines (NightConfig style); skip when `comment` is null.
- `[[guilds]]` → array-of-tables blocks; nested `slashCommandPermissions` / `channelOverrides` → sub-tables;
  arbitrary role keys → sub-tables; always emit all 11 channelOverrides keys + `duplicateMessages`.
- JSON style strings contain newlines → emit as TOML **multi-line** strings; preserve `""` empties.
- Client file emitted separately.

A golden-file test (§7) asserts the serializer's output for the all-defaults state equals the mod's actual emitted
TOML fixture (modulo trailing whitespace).

### 6.2 Parse / import (TOML → state)

- Parse with `@iarna/toml` to a plain object (comments dropped — fine, comments come from the schema).
- Map known keys → state nodes; **clamp out-of-range values and warn** (mirroring the mod's silent reset, but
  *visible* to the user); apply the two simple migrations (§1.4); collect arbitrary role subtables and extra guilds
  via the dynamic widgets; fill missing keys from defaults.
- Unknown/legacy keys → dropped with a warning. Present a post-import summary: "Adjusted N values, added M missing
  defaults, ignored K unknown keys."
- Round-trip invariant (tested): `parse(serialize(state))` is stable for any valid state.

---

## 7. Extraction pipeline

### 7.1 Generator (Option A — static AST, primary)

`tools/extract-config` is a **Node/TS** CLI using **`web-tree-sitter` + `tree-sitter-java`** (keeps a single
toolchain with the app; no JVM needed to *generate*). Steps:

1. `parse-defaults.ts` — `ConfigDefaults.java` → `{ *_DEFAULT → literal }` (handles `int`/`boolean`/`String`,
   Java **text-blocks** for the JSON defaults, and `List.of(...)`).
2. `parse-comments.ts` — `ConfigComments.java` → `{ *_COMMENT → string }`, resolving `String.format(...)` cases
   by substituting the referenced `*_DEFAULT` (e.g. the `utcOffsetHours` "Range: -12 ~ 14" suffix).
3. `parse-configs.ts` — walk each `loadXxx` method **in order**; for every `getOrElse("key", X_DEFAULT)` emit a
   node `{ path, type (from the field declaration), default (X_DEFAULT), comment (matching setComment), sourceOrder }`
   and capture adjacent `if`-clamps / regex / enum checks as `constraints`.
4. `parse-channels.ts` — `ChannelCategory.java` → the 11 override keys + their comments.
5. `collect-locales.ts` — the mod's `data/minecraft_locales/*.json` filenames → `modLocale` `enumValues` (138 codes).
6. `emit-schema.ts` — assemble `src/data/schema/<modVersion>.json` (modVersion from `gradle.properties`;
   minecraftVersions from the known branch set).

### 7.2 Cross-check (Option B — runtime-emitted TOML, drift guard)

The scoping doc wants the schema validated against the **TOML the mod actually emits** (the real source of truth):

- **Ideal:** a Gradle harness in the mod checkout calls the `loadXxxConfig(CommentedConfig)` methods against an
  empty in-memory `CommentedConfig` and writes the resulting TOML. NightConfig is pure Java, but the loaders import
  `ColorUtils` / `ChannelCategory` / `SlashCommandPermissions`, so this may need part of the MC-adjacent classpath.
- **Pragmatic v1:** capture the emitted `*.toml` **once per version** as a committed golden fixture under
  `tools/fixtures/<version>/`, and have `crosscheck.ts` assert the extracted defaults/keys/order reconstruct that
  golden TOML. Promote to the live Gradle harness later (Phase 6).
- **Cross-branch hash check:** hash the `common/.../config/` tree across all six MC branches and **fail on divergence**
  — this enforces the "one schema per mod version" assumption that nothing in the mod currently guarantees.

### 7.3 Where it runs & onboarding a NEW mod version

Builder-side, version-pinned, human-in-the-loop. **CI has no authed/granted access to the mod repo and needs none:
`denisnumb/discord-chat-mod` is public and open source, so the pipeline does a read-only `git clone` at a specific
tag/branch.** This runs as a `.gitea/workflows/extract-schema.yml` `workflow_dispatch` job on the self-hosted Hetzner
runner (`runs-on: hetzner`), same runner family as deploy.

1. Maintainer triggers **`extract-schema.yml` via `workflow_dispatch`** with input `modRef` (a tag/branch, e.g.
   `1.21.11` today or a future `2.8.0` tag). Optional weekly **cron** lists new upstream tags and opens a tracking issue.
2. CI **shallow read-only clone** of the public repo at the pinned ref:
   `git clone --depth 1 --branch <modRef> https://github.com/denisnumb/discord-chat-mod` (no token, no SSH key, no
   granted access). For the cross-branch hash check it additionally fetches the other five MC branches read-only.
3. Runs `pnpm tsx tools/extract-config --mod-ref <modRef>` → writes `src/data/schema/<modVersion>.json`.
4. Runs `crosscheck.ts` (golden TOML + cross-branch hash); **fails the job on drift**.
5. Seeds the overlay: copies the previous version's `overlay/<prev>.json` → `overlay/<modVersion>.json`; runs the
   **overlay-coverage** check and emits a report of unannotated paths (warn, not fail).
6. Opens a **PR** with the new schema + seeded overlay + coverage report.
7. Human reviews the schema diff, fills in new labels/help/media/widgets, and registers the version in
   `lib/versions.ts` (marking it `latest`).
8. Merge → the static build picks up the new version; the version selector lists it latest-first. Old versions stay
   available (their schema+overlay remain bundled).

---

## 8. Testing strategy

- **Extractor unit tests** (Vitest): parse the committed Java fixtures → assert the emitted schema (snapshot); cover
  text-block defaults, `String.format` comment resolution, `List.of`, the enum-driven channel keys, the 138 locales.
- **Cross-check / drift** (CI): schema reconstructs the golden emitted TOML; cross-branch config hash equality.
- **zod conformance** (table-driven): for each of the eight §1.3 rule families, assert accept/reject boundary cases
  (e.g. `utcOffsetHours` −13 rejected/clamped, `proxyPort` 70000 rejected, `mode:"merge"|"top-role"` only, JSON
  without `content`/`embed` rejected, non-hex color rejected, `maxChatHistory` 10 → 20).
- **Serializer round-trip:** `parse(serialize(state)) === state` for all-defaults and a set of hand-crafted states
  (multiple guilds, custom roles, disabled channels via `-1`, multi-line embeds). Golden-file equality for defaults.
- **Share codec round-trip:** `decode(encode(state)) === state`; secrets excluded unless opted in; version preserved.
- **Component tests** (Vitest + Testing Library): each widget renders & updates state; guilds add/remove/duplicate;
  role add/remove with uniqueness; channelOverrides `-1` toggle; locale combobox search.
- **E2E** (Playwright — MCP already connected): load builder → change a few options → preview matches expected →
  export TOML → re-import → state preserved → generate share link → open it in a fresh load → state restored.
- **Pre-commit / CI gates:** `pnpm typecheck`, `pnpm lint`, `pnpm test`, Prettier check (pre-commit runs Prettier
  only; run the rest manually/CI, per UI doc §9).
- **Stretch (Phase 6):** feed builder-emitted TOML through the mod's *own* Java validators in a JVM harness and
  assert no value gets reset — the strongest correctness guarantee, gated on the JVM/MC classpath.

---

## 9. Deployment (self-hosted on Hetzner, modeled on skin-api)

The app is a static SPA, so deployment is the **simplest slice of skin-api's pipeline**: build the Vite bundle in CI
and rsync it to an nginx-served directory on the user's Hetzner box. There is **no** Docker image, compose stack,
Infisical secret sync, database migration, or Cloudflare purge — all of that in skin-api's `deploy.yml` is for the
*server* and is dropped here. We mirror only the `frontend` job.

**Source it mirrors (skin-api, verified on disk):**
- `.gitea/workflows/deploy.yml` → the **`frontend` job** (lines ~162–203): `actions/checkout` → `actions/setup-node@v4`
  (node 22) → `pnpm/action-setup@v4` → `pnpm install --frozen-lockfile --filter <client>...` → `pnpm --filter <client>
  build` → ensure rsync → `rsync -a --delete <pkg>/dist/ /var/www/<app>/`. nginx serves `/var/www/skin-api` at its host.
- `.gitea/workflows/ci.yml` → the `format` / `lint` / `typecheck` / `build` jobs (we keep these; drop the renderer's
  `test` job machinery: Xvfb, Postgres, Redis). Our `test` job is plain `pnpm test` (Vitest), no services.
- `.gitea/actions/setup/action.yml` → copy as a **trimmed** composite: Node 22 + pnpm + `pnpm store` cache + retrying
  `pnpm install --frozen-lockfile`. **Remove the entire "Install GL build and runtime dependencies" step** (headless-gl
  / Mesa / Xvfb) — that is renderer-only; this app has no native deps.

**`.gitea/workflows/deploy.yml` (this repo) — shape:**
```yaml
on:
  pull_request: { types: [closed], branches: [main] }
  workflow_dispatch:
concurrency: { group: deploy, cancel-in-progress: false }
jobs:
  frontend:
    if: >-
      (github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main')
      || github.event.pull_request.merged == true
    runs-on: hetzner
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4 { with: { node-version: "22" } }
      - uses: pnpm/action-setup@v4
      - run: pnpm install --frozen-lockfile          # single package; no --filter needed
        env: { HUSKY: "0" }
      - run: pnpm build                              # vite build → dist/
      - run: <ensure rsync>                          # same apt guard as skin-api
      - run: |
          mkdir -p /var/www/discord-chat-mod-config
          rsync -a --delete dist/ /var/www/discord-chat-mod-config/
```

**nginx vhost** (authored on the Hetzner box / `/opt/infrastructure`, the same place skin-api's lives — it is not in
the skin-api repo): a server block for the app's host, `root /var/www/discord-chat-mod-config;`, an **SPA fallback
`try_files $uri $uri/ /index.html;`** (required for react-router `BrowserRouter` deep links), long-cache headers for
Vite's content-hashed `assets/*`, and `no-cache` on `index.html`. Serve over the box's existing TLS. The `/media/*`
overlay images ship inside `dist` and are served by the same root.

**Vite `base`:** deploy to a **dedicated subdomain at root** (e.g. `discord-config.<domain>`), so `base: "/"` (the
default) and `BrowserRouter` needs no `basename`. *Only* if the user instead mounts it under a path
(`<host>/discord-config/`) do we set `base: "/discord-config/"` **and** `<BrowserRouter basename="/discord-config">`.

**Triggers / safety:** deploy on PR-merge-to-`main` + manual `workflow_dispatch` (same as skin-api), `concurrency:
deploy` so two deploys never race. CI (`ci.yml`) runs on PRs to `main` and gates the merge. No secrets are needed at
build or runtime (static app), which is why the Infisical steps are dropped entirely.

---

## 10. Phased roadmap

**v1 = Phases 0–5** (mod 2.7.0, latest-first, minimal but usable, fully static, deployable).

| Phase | Scope | Milestone (done = …) |
|---|---|---|
| **0 — Scaffold** | pnpm package on **React 19** (§2.4), `.npmrc` registry line, tsconfig (strict + `@/`), Vite 6 + Tailwind v4 + `@createrington/ui` theme, eslint/prettier, `main.tsx`/`App.tsx`, fonts, `index.html`, empty Builder route. React-19 typecheck spike against `@createrington/ui`'s `.d.ts`. **Wire `.gitea` `ci.yml` + `deploy.yml` + trimmed `setup` action (§9).** Copy `sensitive.tsx` + its CSS. | App boots with the gold-on-dark theme; `@createrington/ui` renders under React 19; `typecheck`/`lint` green; CI runs; a static `dist/` rsyncs to the Hetzner box. |
| **1 — Extraction** | `tools/extract-config` (AST parse) → `src/data/schema/2.7.0.json`; golden-TOML cross-check; cross-branch hash check; `widget-defaults.json`. | Committed, verified 2.7.0 base schema; drift guard passes in CI. |
| **2 — Model + zod + flat widgets** | `schema-model.ts` merge; `build-zod.ts`; `config-state.ts`; render non-dynamic sections (general, logs, webhook, proxy, client) with string/number/boolean/enum/locale/list/color widgets; live TOML preview; the eight validation rules. | A user can fill all non-dynamic options and get valid `common`+`client` TOML in the preview. |
| **3 — Dynamic structures** | `guilds-widget` (array), `role-permissions-widget` (map), `channel-overrides-widget` (11 keys + `-1` + duplicateMessages), `json-style-widget` (validated textarea), `template-string-widget`. | The full 2.7.0 config is buildable end-to-end; preview matches mod output. |
| **4 — Import + Share + Review** | TOML import round-trip (clamp/migrate + warnings summary); JSON export/import; `share-codec` sparse-diff hash links (secrets excluded by default); secret inputs via `Sensitive`; **completion-review modal** (`completeness.ts`, required-to-run vs optional, warn-but-allow, §4.7); copy/download. | Round-trip stable; share links restore state; review surfaces missing required fields; **v1 feature-complete & statically deployable.** |
| **5 — Overlay content + polish** | Author `overlay/2.7.0.json` (labels, help, images, showcases, grouping/order, **`requiredToRun` flags**); overlay-coverage check; a11y, responsive (`Sheet` preview on mobile), `usePageMeta`. | Documented, polished, shippable v1; first production deploy to Hetzner. |
| **6+ — Later** | Visual Discord embed editor (swap widget behind `type:"json"`); minecraft chat live preview; **share-link shortener** (§5.3); onboard a real **2.8.0** to exercise the pipeline; live Gradle cross-check harness; JVM "validate against mod's own validators" test; UI i18n. | Each lands independently without breaking v1. |

---

## 11. Open questions / decisions for the user

### 11.1 Resolved this round (locked in)

1. **Hosting** → self-hosted on the user's Hetzner box, static assets built in CI and rsync'd to nginx, via a Gitea
   Actions workflow modeled on skin-api's `frontend` job (§9). Vite `base: "/"` on a dedicated subdomain.
2. **App-only, non-commercial** → no marketing site, no legal/monetization pages; functionality first (landing
   page styling register #2 not needed for v1).
3. **Mod repo access** → none required; CI does a read-only public `git clone` of `denisnumb/discord-chat-mod` at a
   pinned tag/branch (§7.3).
4. **Secrets** → excluded from shares/exports by default *and* masked on-screen via the copied `Sensitive` component +
   its CSS (§4.6, §5.4).
5. **Finishing a config** → completion-review modal, required-to-run vs optional, warn-but-allow (§4.7). This replaces
   the former "block export on zod errors?" question — the answer is **warn, never block**.

### 11.2 Still open

6. **Exact host / subdomain** for the app (e.g. `discord-config.<domain>`) and the `/var/www/<dir>` name — needed to
   finalize the nginx vhost and confirm `base: "/"`. *Default: dedicated subdomain at root.*
7. **Share length tolerance** — are sparse-diff hash links acceptable for v1 (shortener deferred)? Any target chat
   platform that truncates long URLs and would force the shortener (§5.3) earlier?
8. **Extractor toolchain** — Node/TS `tree-sitter-java` (one toolchain, recommended) vs a JVM `JavaParser` tool.
   *Recommended: TS tree-sitter.*
9. **Cross-check fidelity for v1** — committed golden-TOML fixture as the drift guard, or the live Gradle harness
   (real loaders) from day one? *Recommended: golden fixture v1, live harness Phase 6.*
10. **UI localization** — localize the **builder UI** itself, or English-only v1? *Recommended: English-only UI v1;
    the `modLocale` selector still offers all 138 mod-output locales.*
11. **Overlay media hosting** — in-repo under `public/media/<version>/` (recommended, ships in `dist`) vs external CDN.
12. **Package name / scope** — confirm `@createrington/discord-chat-mod-config` for the package (used by the deploy
    `pnpm --filter` if it ever becomes a workspace; single-package today needs no filter).
13. **Embed editor defer** — confirm validated textarea for v1, visual editor Phase 6. *Recommended: yes (already the plan).*
