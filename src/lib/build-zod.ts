import { z } from "zod";

import type { ConfigModel, MergedNode } from "@/lib/model-types";
import type {
  ConfigState,
  GuildState,
  RolePermsState,
} from "@/lib/config-state";
import { leafNodes } from "@/lib/schema-model";

/**
 * Turns the merged runtime model into zod schemas mirroring the mod's own Java
 * validation (PLAN.md section 1.3). The mod silently resets values it rejects,
 * so anything these schemas flag would not survive a server restart. Static
 * types for the state live in config-state.ts; these schemas carry the runtime
 * validation for the dynamically-shaped records.
 */

/** Named colors ColorUtils.parseColor resolves before trying hex. */
const MC_COLOR_NAMES = new Set([
  "black",
  "darkblue",
  "darkgreen",
  "darkaqua",
  "darkred",
  "darkpurple",
  "gold",
  "grey",
  "darkgrey",
  "blue",
  "green",
  "aqua",
  "red",
  "lightpurple",
  "yellow",
  "white",
]);

/**
 * Stricter than ColorUtils.parseColor on purpose: Java also accepts oddities
 * like "x123" or "#fff" (parsed as the integer 0xfff, not CSS shorthand), which
 * are almost certainly user mistakes. Everything accepted here is Java-valid.
 */
export function isValidModColor(value: string): boolean {
  if (MC_COLOR_NAMES.has(value.toLowerCase())) return true;
  return /^#[0-9a-fA-F]{6}$/.test(value);
}

function colorSchema(): z.ZodType<string> {
  return z
    .string()
    .refine(
      isValidModColor,
      "Must be a #rrggbb hex color or a Minecraft color name",
    );
}

/**
 * Mirrors DiscordChatStyleConfig.validateJsonValue: blank falls back to the
 * default (valid), otherwise the value must parse as a JSON object containing
 * a "content" or "embed" key.
 */
function jsonStyleSchema(requiredKeys: string[]): z.ZodType<string> {
  const keyList = requiredKeys.map((key) => `"${key}"`).join(" or ");
  return z.string().superRefine((value, ctx) => {
    if (value.trim() === "") return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(value);
    } catch {
      ctx.addIssue({ code: "custom", message: "Must be valid JSON" });
      return;
    }
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      ctx.addIssue({ code: "custom", message: "Must be a JSON object" });
      return;
    }
    if (!requiredKeys.some((key) => key in parsed)) {
      ctx.addIssue({
        code: "custom",
        message: `Must contain a ${keyList} key`,
      });
    }
  });
}

function ciEnumSchema(values: string[]): z.ZodType<string> {
  const lower = values.map((value) => value.toLowerCase());
  return z
    .string()
    .refine(
      (value) => lower.includes(value.toLowerCase()),
      `Must be one of: ${values.join(", ")}`,
    );
}

function enumSchema(node: MergedNode): z.ZodType<string> {
  const values = node.enumValues ?? [];
  if (values.length === 0) return z.string();
  if (node.constraints?.ci) return ciEnumSchema(values);
  return z.enum(values as [string, ...string[]]);
}

function integerSchema(node: MergedNode): z.ZodType<number> {
  let schema = z.number().int("Must be a whole number");
  const { min, max } = node.constraints ?? {};
  if (min !== undefined) schema = schema.min(min, `Must be at least ${min}`);
  if (max !== undefined) schema = schema.max(max, `Must be at most ${max}`);
  return schema;
}

/**
 * Channel-override keys: empty inherits defaultChannelId, the disable sentinel
 * (where the schema captured one; pinnedStatusMessageChannelId has none) turns
 * the category off, anything else must look like a Discord channel ID. Java
 * accepts any string here, but a non-numeric ID can never work at runtime, so
 * the builder flags it.
 */
function channelIdSchema(node: MergedNode): z.ZodType<string> {
  const sentinel = node.constraints?.disableSentinel ?? null;
  const message =
    sentinel !== null
      ? `Must be a numeric channel ID, empty to inherit, or ${sentinel} to disable`
      : "Must be a numeric channel ID or empty to inherit";
  return z
    .string()
    .refine(
      (value) => value === "" || value === sentinel || /^\d+$/.test(value),
      message,
    );
}

export function leafSchema(node: MergedNode): z.ZodType {
  switch (node.type) {
    case "integer":
      return integerSchema(node);
    case "boolean":
      return z.boolean();
    case "enum":
      return enumSchema(node);
    case "list<string>":
      return z.array(z.string());
    case "json":
      return jsonStyleSchema(
        node.constraints?.jsonRequiresKey ?? ["content", "embed"],
      );
    case "color":
      return colorSchema();
    case "channel-id":
      return channelIdSchema(node);
    case "string":
      return z.string();
    default:
      return z.string();
  }
}

function leafRecordSchema(nodes: MergedNode[]): z.ZodObject {
  const shape: Record<string, z.ZodType> = {};
  for (const node of nodes) shape[node.path] = leafSchema(node);
  return z.object(shape);
}

const RESERVED_ROLE_KEYS = new Set(["mode", "allow", "deny"]);

function rolePermsSchema(): z.ZodType<RolePermsState> {
  return z.object({
    name: z
      .string()
      .min(1, "Role name must not be empty")
      .refine(
        (name) => !RESERVED_ROLE_KEYS.has(name),
        "Role name must not be one of: mode, allow, deny",
      ),
    allow: z.array(z.string()),
    deny: z.array(z.string()),
  });
}

function guildSchema(model: ConfigModel): z.ZodObject {
  const leaves = model.itemSchemas.guild.filter(
    (node) => node.type !== "map<table>",
  );
  return z.object({
    values: leafRecordSchema(leaves),
    roles: z.array(rolePermsSchema()).superRefine((roles, ctx) => {
      const seen = new Set<string>();
      roles.forEach((role, index) => {
        if (seen.has(role.name)) {
          ctx.addIssue({
            code: "custom",
            message: `Duplicate role name: ${role.name}`,
            path: [index, "name"],
          });
        }
        seen.add(role.name);
      });
    }),
  });
}

export interface ConfigZodSchemas {
  common: z.ZodObject;
  client: z.ZodObject;
  guild: z.ZodObject;
  rolePerms: z.ZodType<RolePermsState>;
  state: z.ZodObject;
}

export function buildZodSchemas(model: ConfigModel): ConfigZodSchemas {
  const common = leafRecordSchema(leafNodes(model, "common"));
  const client = leafRecordSchema(leafNodes(model, "client"));
  const guild = guildSchema(model);
  const rolePerms = rolePermsSchema();
  const state = z.object({
    version: z.string(),
    common,
    client,
    guilds: z.array(guild),
  });
  return { common, client, guild, rolePerms, state };
}

/** Validation messages for one guild: its leaves by path, role issues by index. */
export interface GuildIssues {
  values: Record<string, string[]>;
  roles: Record<number, string[]>;
}

export interface LeafIssues {
  common: Record<string, string[]>;
  client: Record<string, string[]>;
  guilds: GuildIssues[];
  errorCount: number;
}

function collectIssues(
  schema: z.ZodObject,
  values: Record<string, unknown>,
): Record<string, string[]> {
  const result = schema.safeParse(values);
  if (result.success) return {};
  const issues: Record<string, string[]> = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? "");
    (issues[key] ??= []).push(issue.message);
  }
  return issues;
}

function collectGuildIssues(
  schema: z.ZodObject,
  guild: GuildState,
): GuildIssues {
  const result = schema.safeParse(guild);
  const issues: GuildIssues = { values: {}, roles: {} };
  if (result.success) return issues;
  for (const issue of result.error.issues) {
    const [root, key] = issue.path;
    if (root === "values") {
      const path = String(key ?? "");
      (issues.values[path] ??= []).push(issue.message);
    } else if (root === "roles") {
      const index = Number(key ?? -1);
      (issues.roles[index] ??= []).push(issue.message);
    }
  }
  return issues;
}

function countRecord(record: Record<string | number, string[]>): number {
  return Object.values(record).reduce((sum, list) => sum + list.length, 0);
}

/** Per-field validation messages for the whole state, keyed by path/index. */
export function validateLeaves(
  schemas: ConfigZodSchemas,
  state: ConfigState,
): LeafIssues {
  const common = collectIssues(schemas.common, state.common);
  const client = collectIssues(schemas.client, state.client);
  const guilds = state.guilds.map((guild) =>
    collectGuildIssues(schemas.guild, guild),
  );
  const errorCount =
    countRecord(common) +
    countRecord(client) +
    guilds.reduce(
      (sum, guild) =>
        sum + countRecord(guild.values) + countRecord(guild.roles),
      0,
    );
  return { common, client, guilds, errorCount };
}
