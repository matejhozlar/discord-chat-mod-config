import { parse } from "smol-toml";

import type { ConfigFileId, ConfigModel, MergedNode } from "@/lib/model-types";
import type {
  ConfigState,
  GuildState,
  LeafValue,
  RolePermsState,
} from "@/lib/config-state";
import { defaultGuildState, defaultLeafValue } from "@/lib/config-state";
import { leafNodes } from "@/lib/schema-model";
import { isValidModColor } from "@/lib/build-zod";
import { jsonStyleIssues, JSON_STYLE_DEFAULT_KEYS } from "@/lib/json-style";

/**
 * TOML -> state importer (PLAN.md section 6.2). Mirrors the mod's on-load
 * behavior but makes it visible: out-of-range values are clamped with a
 * warning instead of silently reset, the two documented legacy migrations are
 * applied, and unknown or legacy keys are dropped with a warning instead of
 * failing the import. Missing keys fill from defaults so partial configs
 * import cleanly.
 */

export type ImportWarningKind =
  "clamped" | "adjusted" | "migrated" | "invalid" | "unknown";

export interface ImportWarning {
  kind: ImportWarningKind;
  path: string;
  message: string;
}

export interface ImportSummary {
  adjusted: number;
  filledDefaults: number;
  ignoredUnknown: number;
}

export interface TomlImportResult {
  file: ConfigFileId;
  state: ConfigState;
  warnings: ImportWarning[];
  summary: ImportSummary;
}

export class TomlImportError extends Error {}

interface ImportContext {
  warnings: ImportWarning[];
  filledDefaults: number;
}

function warn(
  ctx: ImportContext,
  kind: ImportWarningKind,
  path: string,
  message: string,
): void {
  ctx.warnings.push({ kind, path, message });
}

function lastSegment(path: string): string {
  const parts = path.split(".");
  return parts[parts.length - 1] ?? path;
}

function isTable(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Date)
  );
}

function lookupPath(root: Record<string, unknown>, path: string): unknown {
  let current: unknown = root;
  for (const segment of path.split(".")) {
    if (!isTable(current)) return undefined;
    current = current[segment];
  }
  return current;
}

function describe(value: unknown): string {
  if (Array.isArray(value)) return "array";
  if (value === null) return "null";
  return typeof value;
}

function coerceInteger(
  node: MergedNode,
  raw: number,
  path: string,
  ctx: ImportContext,
): number {
  let value = raw;
  if (!Number.isInteger(value)) {
    value = Math.trunc(value);
    warn(ctx, "adjusted", path, `Truncated ${raw} to the integer ${value}`);
  }
  const { min, max } = node.constraints ?? {};
  if (min !== undefined && value < min) {
    warn(
      ctx,
      "clamped",
      path,
      `Clamped ${value} to ${min} (the mod resets values below ${min})`,
    );
    value = min;
  }
  if (max !== undefined && value > max) {
    warn(
      ctx,
      "clamped",
      path,
      `Clamped ${value} to ${max} (the mod resets values above ${max})`,
    );
    value = max;
  }
  return value;
}

function coerceEnum(
  node: MergedNode,
  raw: string,
  path: string,
  ctx: ImportContext,
): LeafValue {
  const values = node.enumValues ?? [];
  if (values.includes(raw)) return raw;
  const match = values.find(
    (value) => value.toLowerCase() === raw.toLowerCase(),
  );
  if (match !== undefined) {
    if (node.constraints?.ci !== true) {
      warn(ctx, "adjusted", path, `Normalized "${raw}" to "${match}"`);
    }
    return match;
  }
  const fallback = defaultLeafValue(node);
  warn(
    ctx,
    "clamped",
    path,
    `"${raw}" is not one of ${values.join(", ")}; using the default (the mod would reset it)`,
  );
  return fallback;
}

function coerceStringList(
  raw: unknown[],
  path: string,
  ctx: ImportContext,
): string[] {
  const list: string[] = [];
  for (const item of raw) {
    if (typeof item === "string") {
      list.push(item);
    } else if (
      typeof item === "number" ||
      typeof item === "bigint" ||
      typeof item === "boolean"
    ) {
      warn(ctx, "adjusted", path, `Converted list entry ${item} to a string`);
      list.push(String(item));
    } else {
      warn(ctx, "invalid", path, `Dropped a ${describe(item)} list entry`);
    }
  }
  return list;
}

function invalidType(
  node: MergedNode,
  raw: unknown,
  path: string,
  ctx: ImportContext,
): LeafValue {
  warn(
    ctx,
    "invalid",
    path,
    `Expected ${node.type} but found ${describe(raw)}; using the default`,
  );
  return defaultLeafValue(node);
}

function coerceLeaf(
  node: MergedNode,
  raw: unknown,
  ctx: ImportContext,
  pathPrefix = "",
): LeafValue {
  const path = `${pathPrefix}${node.path}`;
  if (raw === undefined) {
    ctx.filledDefaults += 1;
    return defaultLeafValue(node);
  }

  switch (node.type) {
    case "integer": {
      if (typeof raw === "bigint") raw = Number(raw);
      if (typeof raw !== "number") return invalidType(node, raw, path, ctx);
      return coerceInteger(node, raw, path, ctx);
    }
    case "boolean":
      if (typeof raw !== "boolean") return invalidType(node, raw, path, ctx);
      return raw;
    case "list<string>":
      if (!Array.isArray(raw)) return invalidType(node, raw, path, ctx);
      return coerceStringList(raw, path, ctx);
    case "enum":
      if (typeof raw !== "string") return invalidType(node, raw, path, ctx);
      return coerceEnum(node, raw, path, ctx);
    case "json": {
      if (typeof raw !== "string") return invalidType(node, raw, path, ctx);
      const issues = jsonStyleIssues(
        raw,
        node.constraints?.jsonRequiresKey ?? JSON_STYLE_DEFAULT_KEYS,
      );
      for (const issue of issues) {
        warn(
          ctx,
          "invalid",
          path,
          `${issue} (kept for editing; the mod would fall back to the default)`,
        );
      }
      return raw;
    }
    case "color":
      if (typeof raw !== "string") return invalidType(node, raw, path, ctx);
      if (!isValidModColor(raw)) {
        warn(
          ctx,
          "invalid",
          path,
          `"${raw}" is not a #rrggbb color (kept for editing; the mod would reset it)`,
        );
      }
      return raw;
    case "channel-id":
    case "string": {
      if (typeof raw === "string") return raw;
      if (
        typeof raw === "number" ||
        typeof raw === "bigint" ||
        typeof raw === "boolean"
      ) {
        warn(ctx, "adjusted", path, `Converted ${raw} to the string "${raw}"`);
        return String(raw);
      }
      return invalidType(node, raw, path, ctx);
    }
    default:
      return invalidType(node, raw, path, ctx);
  }
}

const ROLE_RESERVED_KEYS = new Set(["mode", "allow", "deny"]);

function importRoles(
  raw: unknown,
  guildLabel: string,
  ctx: ImportContext,
): RolePermsState[] {
  if (raw === undefined) return [];
  if (!isTable(raw)) {
    warn(
      ctx,
      "invalid",
      `${guildLabel}slashCommandPermissions`,
      `Expected a table but found ${describe(raw)}`,
    );
    return [];
  }
  const roles: RolePermsState[] = [];
  for (const [name, entry] of Object.entries(raw)) {
    if (ROLE_RESERVED_KEYS.has(name)) continue;
    const path = `${guildLabel}slashCommandPermissions.${name}`;
    if (!isTable(entry)) {
      warn(ctx, "unknown", path, `Ignored unknown key "${name}"`);
      continue;
    }
    const role: RolePermsState = { name, allow: [], deny: [] };
    for (const [key, value] of Object.entries(entry)) {
      if (key !== "allow" && key !== "deny") {
        warn(ctx, "unknown", `${path}.${key}`, `Ignored unknown key "${key}"`);
        continue;
      }
      role[key] = Array.isArray(value)
        ? coerceStringList(value, `${path}.${key}`, ctx)
        : (warn(
            ctx,
            "invalid",
            `${path}.${key}`,
            `Expected a list but found ${describe(value)}`,
          ),
          []);
    }
    roles.push(role);
  }
  return roles;
}

/** DiscordGuildsConfig.migrateSlashCommandsConfig, applied on import. */
function migrateGuild(
  table: Record<string, unknown>,
  guildLabel: string,
  ctx: ImportContext,
): { table: Record<string, unknown>; legacyRoles: RolePermsState[] } {
  const migrated = { ...table };
  const legacyRoles: RolePermsState[] = [];

  const slashCommands = migrated["slashCommands"];
  if (slashCommands !== undefined) {
    if (isTable(slashCommands) && "enableSlashCommands" in slashCommands) {
      if (!("enableSlashCommands" in migrated)) {
        migrated["enableSlashCommands"] = slashCommands["enableSlashCommands"];
      }
      warn(
        ctx,
        "migrated",
        `${guildLabel}slashCommands`,
        "Moved legacy slashCommands.enableSlashCommands to enableSlashCommands",
      );
    } else {
      warn(
        ctx,
        "unknown",
        `${guildLabel}slashCommands`,
        'Ignored unrecognized legacy "slashCommands" table',
      );
    }
    delete migrated["slashCommands"];
  }

  const allowedRoles = migrated["slashCommandAllowedRoles"];
  if (allowedRoles !== undefined) {
    if (Array.isArray(allowedRoles)) {
      for (const role of coerceStringList(
        allowedRoles,
        `${guildLabel}slashCommandAllowedRoles`,
        ctx,
      )) {
        legacyRoles.push({ name: role, allow: ["*"], deny: [] });
      }
      warn(
        ctx,
        "migrated",
        `${guildLabel}slashCommandAllowedRoles`,
        'Converted legacy slashCommandAllowedRoles to per-role permissions with allow = ["*"]',
      );
    } else {
      warn(
        ctx,
        "unknown",
        `${guildLabel}slashCommandAllowedRoles`,
        'Ignored unrecognized legacy "slashCommandAllowedRoles" value',
      );
    }
    delete migrated["slashCommandAllowedRoles"];
  }

  return { table: migrated, legacyRoles };
}

function importGuild(
  model: ConfigModel,
  raw: Record<string, unknown>,
  index: number,
  ctx: ImportContext,
): GuildState {
  const guildLabel = `guilds[${index}].`;
  const { table, legacyRoles } = migrateGuild(raw, guildLabel, ctx);
  const leaves = model.itemSchemas.guild.filter(
    (node) => node.type !== "map<table>",
  );

  const values: Record<string, LeafValue> = {};
  for (const node of leaves) {
    values[node.path] = coerceLeaf(
      node,
      lookupPath(table, node.path),
      ctx,
      guildLabel,
    );
  }

  const roles = importRoles(table["slashCommandPermissions"], guildLabel, ctx);
  for (const legacy of legacyRoles) {
    if (roles.some((role) => role.name === legacy.name)) {
      warn(
        ctx,
        "adjusted",
        `${guildLabel}slashCommandPermissions.${legacy.name}`,
        `Kept the explicit role table for "${legacy.name}" over the legacy allowed-roles entry`,
      );
    } else {
      roles.push(legacy);
    }
  }

  const knownRoots = new Set([
    ...leaves.map((node) => node.path.split(".")[0] ?? node.path),
    "slashCommandPermissions",
    "channelOverrides",
  ]);
  for (const key of Object.keys(table)) {
    if (!knownRoots.has(key)) {
      warn(
        ctx,
        "unknown",
        `${guildLabel}${key}`,
        `Ignored unknown key "${key}"`,
      );
    }
  }
  const overrides = table["channelOverrides"];
  if (isTable(overrides)) {
    const knownOverrides = new Set(
      leaves
        .filter((node) => node.path.startsWith("channelOverrides."))
        .map((node) => lastSegment(node.path)),
    );
    for (const key of Object.keys(overrides)) {
      if (!knownOverrides.has(key)) {
        warn(
          ctx,
          "unknown",
          `${guildLabel}channelOverrides.${key}`,
          `Ignored unknown key "${key}"`,
        );
      }
    }
  }

  return { values, roles };
}

function importGuilds(
  model: ConfigModel,
  raw: unknown,
  ctx: ImportContext,
): GuildState[] {
  if (raw === undefined) {
    // The mod seeds one example guild when a config has none.
    ctx.filledDefaults += 1;
    return [defaultGuildState(model, { withExampleRole: true })];
  }
  if (!Array.isArray(raw)) {
    warn(
      ctx,
      "invalid",
      "guilds",
      `Expected an array of tables but found ${describe(raw)}`,
    );
    return [defaultGuildState(model, { withExampleRole: true })];
  }
  const guilds: GuildState[] = [];
  raw.forEach((entry, index) => {
    if (isTable(entry)) {
      guilds.push(importGuild(model, entry, index, ctx));
    } else {
      warn(
        ctx,
        "invalid",
        `guilds[${index}]`,
        `Expected a table but found ${describe(entry)}`,
      );
    }
  });
  return guilds;
}

function importCommon(
  model: ConfigModel,
  parsed: Record<string, unknown>,
  ctx: ImportContext,
): { common: Record<string, LeafValue>; guilds: GuildState[] } {
  const leaves = leafNodes(model, "common");
  const rootLeaves = leaves.filter((node) => !node.path.includes("."));
  const tableLeaves = leaves.filter((node) => node.path.includes("."));
  const rootKeys = new Set(rootLeaves.map((node) => node.path));
  const tables = new Set(
    tableLeaves.map((node) => node.path.split(".")[0] ?? node.path),
  );

  // LogsConfig.migrateOrElse: pre-2.6.4 configs keep log options at the root.
  const migratedValues = new Map<string, unknown>();
  const logsLeafByKey = new Map(
    tableLeaves
      .filter((node) => node.path.startsWith("logsConfig."))
      .map((node) => [lastSegment(node.path), node.path]),
  );
  for (const [key, value] of Object.entries(parsed)) {
    if (rootKeys.has(key) || key === "guilds" || tables.has(key)) continue;
    const target = logsLeafByKey.get(key);
    if (target !== undefined && lookupPath(parsed, target) === undefined) {
      migratedValues.set(target, value);
      warn(
        ctx,
        "migrated",
        key,
        `Moved legacy root key "${key}" into logsConfig (pre-2.6.4 layout)`,
      );
    } else {
      warn(ctx, "unknown", key, `Ignored unknown key "${key}"`);
    }
  }

  for (const tableName of tables) {
    const table = parsed[tableName];
    if (table === undefined) continue;
    if (!isTable(table)) {
      warn(
        ctx,
        "invalid",
        tableName,
        `Expected a table but found ${describe(table)}`,
      );
      continue;
    }
    const knownKeys = new Set(
      tableLeaves
        .filter((node) => node.path.startsWith(`${tableName}.`))
        .map((node) => lastSegment(node.path)),
    );
    for (const key of Object.keys(table)) {
      if (!knownKeys.has(key)) {
        warn(
          ctx,
          "unknown",
          `${tableName}.${key}`,
          `Ignored unknown key "${key}"`,
        );
      }
    }
  }

  const common: Record<string, LeafValue> = {};
  for (const node of leaves) {
    const raw = lookupPath(parsed, node.path) ?? migratedValues.get(node.path);
    common[node.path] = coerceLeaf(node, raw, ctx);
  }

  return { common, guilds: importGuilds(model, parsed["guilds"], ctx) };
}

function importClient(
  model: ConfigModel,
  parsed: Record<string, unknown>,
  ctx: ImportContext,
): Record<string, LeafValue> {
  const leaves = leafNodes(model, "client");
  const known = new Set(leaves.map((node) => node.path));
  for (const key of Object.keys(parsed)) {
    if (!known.has(key)) {
      warn(ctx, "unknown", key, `Ignored unknown key "${key}"`);
    }
  }
  const client: Record<string, LeafValue> = {};
  for (const node of leaves) {
    client[node.path] = coerceLeaf(node, parsed[node.path], ctx);
  }
  return client;
}

/** Which of the two config files a parsed TOML document looks like. */
export function detectTomlFile(
  model: ConfigModel,
  parsed: Record<string, unknown>,
): ConfigFileId {
  const clientKeys = leafNodes(model, "client").map((node) => node.path);
  const commonLeaves = leafNodes(model, "common");
  const commonKeys = new Set<string>([
    ...commonLeaves.map((node) => node.path.split(".")[0] ?? node.path),
    "guilds",
  ]);
  let clientScore = 0;
  let commonScore = 0;
  for (const key of Object.keys(parsed)) {
    if (clientKeys.includes(key)) clientScore += 1;
    if (commonKeys.has(key)) commonScore += 1;
  }
  if (clientScore === 0 && commonScore === 0) {
    throw new TomlImportError(
      "No Discord Chat Mod options recognized in this TOML",
    );
  }
  return clientScore > commonScore ? "client" : "common";
}

/**
 * Parse one pasted or uploaded TOML file and fold it into the current builder
 * state. Only the file it is detected as (common or client) is replaced; the
 * other file's values are kept.
 */
export function importToml(
  model: ConfigModel,
  text: string,
  current: ConfigState,
): TomlImportResult {
  let parsed: Record<string, unknown>;
  try {
    parsed = parse(text, { integersAsBigInt: true });
  } catch (error) {
    throw new TomlImportError(
      error instanceof Error ? error.message : "Could not parse TOML",
    );
  }

  const ctx: ImportContext = { warnings: [], filledDefaults: 0 };
  const file = detectTomlFile(model, parsed);

  let state: ConfigState;
  if (file === "common") {
    const { common, guilds } = importCommon(model, parsed, ctx);
    state = { ...current, common, guilds };
  } else {
    state = { ...current, client: importClient(model, parsed, ctx) };
  }

  const ignoredUnknown = ctx.warnings.filter(
    (warning) => warning.kind === "unknown",
  ).length;
  return {
    file,
    state,
    warnings: ctx.warnings,
    summary: {
      adjusted: ctx.warnings.length - ignoredUnknown,
      filledDefaults: ctx.filledDefaults,
      ignoredUnknown,
    },
  };
}
