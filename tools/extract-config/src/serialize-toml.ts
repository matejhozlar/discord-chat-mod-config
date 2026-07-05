import {
  type BaseSchema,
  type DefaultValue,
  type SchemaNode,
} from "./types.ts";

/**
 * Deterministic TOML emitter for the all-defaults config, driven by the schema.
 *
 * This backs the golden-fixture drift guard (PLAN.md §7.2): re-emitting from the
 * extracted schema must equal the committed golden, so any change in extraction
 * surfaces as a reviewable diff. It is builder-derived, NOT captured from the
 * mod's NightConfig writer (there is no JVM here), and is intentionally simple:
 * escaped basic strings, no comment-faithful multi-line formatting. The
 * comment-faithful production serializer is Phase 2 (§6); the live Gradle
 * cross-check that compares against real mod output is Phase 6.
 */

function escapeBasic(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t");
}

function emitScalar(value: DefaultValue): string {
  if (typeof value === "string") return `"${escapeBasic(value)}"`;
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return String(value);
  return `[${value.map((item) => `"${escapeBasic(item)}"`).join(", ")}]`;
}

function commentLines(
  comment: string | null | undefined,
  indent: string,
): string[] {
  if (!comment) return [];
  return comment.split("\n").map((line) => `${indent}#${line}`);
}

function emitLeaf(
  lines: string[],
  node: { key: string; default?: DefaultValue; comment?: string | null },
  indent: string,
): void {
  lines.push(...commentLines(node.comment, indent));
  lines.push(`${indent}${node.key} = ${emitScalar(node.default ?? "")}`);
}

function lastSegment(path: string): string {
  const parts = path.split(".");
  return parts[parts.length - 1] ?? path;
}

function emitSectionTable(
  lines: string[],
  section: string,
  nodes: SchemaNode[],
): void {
  lines.push(`[${section}]`);
  for (const node of nodes) {
    emitLeaf(lines, { key: lastSegment(node.path), ...node }, "");
  }
  lines.push("");
}

function nodeByPath(nodes: SchemaNode[], path: string): SchemaNode | undefined {
  return nodes.find((node) => node.path === path);
}

function emitExampleGuild(lines: string[], schema: BaseSchema): void {
  const guild = schema.itemSchemas.guild.nodes;
  const role = schema.itemSchemas.rolePerms.nodes;
  const flat = [
    "guildId",
    "defaultChannelId",
    "serverLogsChannelId",
    "enablePinnedStatusMessage",
    "enableSlashCommands",
  ];

  lines.push("[[guilds]]");
  for (const key of flat) {
    const node = nodeByPath(guild, key);
    if (node) emitLeaf(lines, { key, ...node }, "");
  }
  lines.push("");

  lines.push("  [guilds.slashCommandPermissions]");
  for (const key of ["mode", "allow", "deny"]) {
    const node = nodeByPath(guild, `slashCommandPermissions.${key}`);
    if (node) emitLeaf(lines, { key, ...node }, "  ");
  }
  lines.push("");

  // The default config seeds one ExampleRole under slashCommandPermissions.
  lines.push("    [guilds.slashCommandPermissions.ExampleRole]");
  for (const node of role) {
    emitLeaf(lines, { key: node.path, ...node }, "    ");
  }
  lines.push("");

  lines.push("  [guilds.channelOverrides]");
  const dup = nodeByPath(guild, "channelOverrides.duplicateMessages");
  if (dup) emitLeaf(lines, { key: "duplicateMessages", ...dup }, "  ");
  for (const node of guild) {
    if (
      node.type === "channel-id" &&
      node.path.startsWith("channelOverrides.")
    ) {
      emitLeaf(lines, { key: lastSegment(node.path), ...node }, "  ");
    }
  }
  lines.push("");
}

export function emitCommonToml(schema: BaseSchema): string {
  const nodes = schema.files.common.nodes;
  const lines: string[] = [];

  for (const node of nodes) {
    if (node.section === "general") {
      emitLeaf(lines, { key: node.path, ...node }, "");
    }
  }
  lines.push("");

  emitExampleGuild(lines, schema);

  const sections: Array<[string, string]> = [
    ["logsConfig", "logs"],
    ["webhookModeConfig", "webhook"],
    ["discordProxyConfig", "proxy"],
    ["minecraftChatStyle", "minecraftStyle"],
    ["discordChatStyle", "discordStyle"],
  ];
  for (const [tableName, section] of sections) {
    emitSectionTable(
      lines,
      tableName,
      nodes.filter((node) => node.section === section),
    );
  }

  return lines.join("\n").replace(/\n+$/, "\n");
}

export function emitClientToml(schema: BaseSchema): string {
  const lines: string[] = [];
  for (const node of schema.files.client.nodes) {
    emitLeaf(lines, { key: node.path, ...node }, "");
  }
  return lines.join("\n") + "\n";
}
