import { isLeafType } from "@/lib/schema-types";
import type { ConfigModel, MergedNode } from "@/lib/model-types";
import type {
  ConfigState,
  GuildState,
  LeafValue,
  RolePermsState,
} from "@/lib/config-state";
import { defaultLeafValue } from "@/lib/config-state";

/**
 * Comment-faithful, source-ordered serializer: state + model -> the two TOML
 * files exactly as the mod's NightConfig writer emits them (escaped basic
 * strings, comments above each key, guild sub-tables indented). The golden
 * fixture under tools/fixtures/<version>/ pins the byte-level format.
 */

export interface SerializeOptions {
  /**
   * Replace non-empty secret values with a placeholder. The live preview uses
   * this so a screenshot or share of the preview never leaks a token; Copy and
   * Download use the real values.
   */
  maskSecrets?: boolean;
  /**
   * Emit secret fields as empty strings. Exports use this by default so a
   * shared file never carries a token unless the user explicitly opts in.
   */
  blankSecrets?: boolean;
}

export const SECRET_MASK = "••••••••";

function escapeBasic(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t");
}

function emitScalar(value: LeafValue): string {
  if (typeof value === "string") return `"${escapeBasic(value)}"`;
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return String(value);
  return `[${value.map((item) => `"${escapeBasic(item)}"`).join(", ")}]`;
}

function commentLines(comment: string | null, indent: string): string[] {
  if (!comment) return [];
  return comment.split("\n").map((line) => `${indent}#${line}`);
}

function lastSegment(path: string): string {
  const parts = path.split(".");
  return parts[parts.length - 1] ?? path;
}

/** TOML bare key, else a quoted basic-string key (e.g. role names with spaces). */
function tableKey(key: string): string {
  return /^[A-Za-z0-9_-]+$/.test(key) ? key : `"${escapeBasic(key)}"`;
}

function resolveValue(
  node: MergedNode,
  values: Record<string, LeafValue>,
  options: SerializeOptions,
): LeafValue {
  const value = values[node.path] ?? defaultLeafValue(node);
  if (node.secret && typeof value === "string" && value !== "") {
    if (options.blankSecrets === true) return "";
    if (options.maskSecrets === true) return SECRET_MASK;
  }
  return value;
}

function emitLeaf(
  lines: string[],
  node: MergedNode,
  values: Record<string, LeafValue>,
  indent: string,
  options: SerializeOptions,
): void {
  lines.push(...commentLines(node.comment, indent));
  const value = resolveValue(node, values, options);
  lines.push(`${indent}${lastSegment(node.path)} = ${emitScalar(value)}`);
}

function emitRole(
  lines: string[],
  role: RolePermsState,
  rolePermsNodes: MergedNode[],
  options: SerializeOptions,
): void {
  lines.push(`    [guilds.slashCommandPermissions.${tableKey(role.name)}]`);
  const values: Record<string, LeafValue> = {
    allow: role.allow,
    deny: role.deny,
  };
  for (const node of rolePermsNodes) {
    emitLeaf(lines, node, values, "    ", options);
  }
  lines.push("");
}

function emitGuild(
  lines: string[],
  guild: GuildState,
  model: ConfigModel,
  options: SerializeOptions,
): void {
  const nodes = model.itemSchemas.guild;
  const flat = nodes.filter(
    (node) => isLeafType(node.type) && !node.path.includes("."),
  );
  const permissions = nodes.filter(
    (node) =>
      isLeafType(node.type) && node.path.startsWith("slashCommandPermissions."),
  );
  const overrides = nodes.filter(
    (node) =>
      isLeafType(node.type) && node.path.startsWith("channelOverrides."),
  );

  lines.push("[[guilds]]");
  for (const node of flat) emitLeaf(lines, node, guild.values, "", options);
  lines.push("");

  lines.push("  [guilds.slashCommandPermissions]");
  for (const node of permissions) {
    emitLeaf(lines, node, guild.values, "  ", options);
  }
  lines.push("");

  for (const role of guild.roles) {
    emitRole(lines, role, model.itemSchemas.rolePerms, options);
  }

  lines.push("  [guilds.channelOverrides]");
  for (const node of overrides) {
    emitLeaf(lines, node, guild.values, "  ", options);
  }
  lines.push("");
}

/** Ordered [tableName, nodes] groups for the dotted common-file sections. */
function tableGroups(nodes: MergedNode[]): Array<[string, MergedNode[]]> {
  const groups: Array<[string, MergedNode[]]> = [];
  for (const node of nodes) {
    if (!isLeafType(node.type) || !node.path.includes(".")) continue;
    const table = node.path.split(".")[0] ?? node.path;
    const current = groups[groups.length - 1];
    if (current && current[0] === table) {
      current[1].push(node);
    } else {
      groups.push([table, [node]]);
    }
  }
  return groups;
}

export function serializeCommonToml(
  model: ConfigModel,
  state: ConfigState,
  options: SerializeOptions = {},
): string {
  const nodes = model.files.common.nodes;
  const lines: string[] = [];

  for (const node of nodes) {
    if (isLeafType(node.type) && !node.path.includes(".")) {
      emitLeaf(lines, node, state.common, "", options);
    }
  }
  lines.push("");

  for (const guild of state.guilds) {
    emitGuild(lines, guild, model, options);
  }

  for (const [table, group] of tableGroups(nodes)) {
    lines.push(`[${table}]`);
    for (const node of group) emitLeaf(lines, node, state.common, "", options);
    lines.push("");
  }

  return lines.join("\n").replace(/\n+$/, "\n");
}

export function serializeClientToml(
  model: ConfigModel,
  state: ConfigState,
  options: SerializeOptions = {},
): string {
  const lines: string[] = [];
  for (const node of model.files.client.nodes) {
    if (isLeafType(node.type)) {
      emitLeaf(lines, node, state.client, "", options);
    }
  }
  return lines.join("\n") + "\n";
}

export interface SerializedToml {
  common: string;
  client: string;
}

export function serializeToml(
  model: ConfigModel,
  state: ConfigState,
  options: SerializeOptions = {},
): SerializedToml {
  return {
    common: serializeCommonToml(model, state, options),
    client: serializeClientToml(model, state, options),
  };
}
