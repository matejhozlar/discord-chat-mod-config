import { type Node } from "web-tree-sitter";

import { descendantsOfType } from "./tree-sitter.ts";
import { unquoteStringLiteral } from "./java-value.ts";
import { type ChannelCategoryEntry } from "./parse-channels.ts";
import {
  type Constraints,
  type ItemSchema,
  type JavaValue,
  type NodeType,
  type SchemaNode,
} from "./types.ts";

/**
 * Extract the slash-command permission `mode` enum values from the
 * SlashCommandPermissionsConfig.Mode.isValid switch (case "merge", "top-role").
 */
export function parseModeValues(root: Node): string[] {
  for (const method of descendantsOfType(root, "method_declaration")) {
    if (method.childForFieldName("name")?.text !== "isValid") continue;
    const seen: string[] = [];
    for (const literal of descendantsOfType(method, "string_literal")) {
      const value = unquoteStringLiteral(literal);
      if (!seen.includes(value)) seen.push(value);
    }
    if (seen.length > 0) return seen;
  }
  throw new Error("could not parse SlashCommandPermissions Mode values");
}

/**
 * The [[guilds]] item shape. Its nesting (an array of guild tables, each with a
 * slashCommandPermissions sub-table holding an open role map, and a
 * channelOverrides sub-table with the fixed ChannelCategory keys) is inherent to
 * DiscordGuildsConfig; every leaf default/comment/enum and the channel keys
 * themselves are read from parsed source.
 */
const GUILD_FIELDS: ReadonlyArray<{
  path: string;
  type: NodeType;
  defaultConst: string;
  commentConst: string | null;
}> = [
  {
    path: "guildId",
    type: "string",
    defaultConst: "GUILD_ID_DEFAULT",
    commentConst: "GUILD_ID_COMMENT",
  },
  {
    path: "defaultChannelId",
    type: "string",
    defaultConst: "DEFAULT_CHANNEL_ID_DEFAULT",
    commentConst: "DEFAULT_CHANNEL_ID_COMMENT",
  },
  {
    path: "serverLogsChannelId",
    type: "string",
    defaultConst: "SERVER_LOGS_CHANNEL_ID_DEFAULT",
    commentConst: "SERVER_LOGS_CHANNEL_ID_COMMENT",
  },
  {
    path: "enablePinnedStatusMessage",
    type: "boolean",
    defaultConst: "ENABLE_PINNED_STATUS_MESSAGE_DEFAULT",
    commentConst: "ENABLE_PINNED_STATUS_MESSAGE_COMMENT",
  },
  {
    path: "enableSlashCommands",
    type: "boolean",
    defaultConst: "ENABLE_SLASH_COMMANDS_DEFAULT",
    commentConst: "ENABLE_SLASH_COMMANDS_COMMENT",
  },
  {
    path: "slashCommandPermissions.mode",
    type: "enum",
    defaultConst: "SLASH_COMMAND_PERMISSIONS_MODE_DEFAULT",
    commentConst: "SLASH_COMMAND_PERMISSIONS_MODE_COMMENT",
  },
  {
    path: "slashCommandPermissions.allow",
    type: "list<string>",
    defaultConst: "SLASH_COMMAND_PERMISSIONS_DEFAULT_ALLOW_DEFAULT",
    commentConst: "SLASH_COMMAND_PERMISSIONS_DEFAULT_ALLOW_COMMENT",
  },
  {
    path: "slashCommandPermissions.deny",
    type: "list<string>",
    defaultConst: "SLASH_COMMAND_PERMISSIONS_DEFAULT_DENY_DEFAULT",
    commentConst: "SLASH_COMMAND_PERMISSIONS_DEFAULT_DENY_COMMENT",
  },
];

const ROLE_PERM_FIELDS: ReadonlyArray<{
  path: string;
  defaultConst: string;
  commentConst: string;
}> = [
  {
    path: "allow",
    defaultConst: "SLASH_COMMAND_PERMISSIONS_EXAMPLE_ROLE_ALLOW_DEFAULT",
    commentConst: "SLASH_COMMAND_PERMISSIONS_EXAMPLE_ROLE_ALLOW_COMMENT",
  },
  {
    path: "deny",
    defaultConst: "SLASH_COMMAND_PERMISSIONS_EXAMPLE_ROLE_DENY_DEFAULT",
    commentConst: "SLASH_COMMAND_PERMISSIONS_EXAMPLE_ROLE_DENY_COMMENT",
  },
];

function resolveDefault(
  defaults: Map<string, JavaValue>,
  constName: string,
): JavaValue["value"] {
  const value = defaults.get(constName);
  if (!value) throw new Error(`missing default constant: ${constName}`);
  return value.value;
}

function resolveComment(
  comments: Map<string, string>,
  constName: string | null,
): string | null {
  if (!constName) return null;
  const value = comments.get(constName);
  if (value === undefined)
    throw new Error(`missing comment constant: ${constName}`);
  return value;
}

export interface GuildSchemas {
  guild: ItemSchema;
  rolePerms: ItemSchema;
}

export function buildGuildSchemas(args: {
  guildsRoot: Node;
  channels: ChannelCategoryEntry[];
  defaults: Map<string, JavaValue>;
  comments: Map<string, string>;
}): GuildSchemas {
  const { guildsRoot, channels, defaults, comments } = args;
  const modeValues = parseModeValues(guildsRoot);

  const guildNodes: SchemaNode[] = [];
  let order = 0;

  for (const field of GUILD_FIELDS) {
    const node: SchemaNode = {
      path: field.path,
      type: field.type,
      section: "guilds",
      sourceOrder: order++,
      default: resolveDefault(defaults, field.defaultConst),
      comment: resolveComment(comments, field.commentConst),
    };
    if (field.type === "enum") {
      node.enumValues = modeValues;
      node.constraints = { ci: true };
    }
    guildNodes.push(node);
  }

  guildNodes.push({
    path: "slashCommandPermissions.*",
    type: "map<table>",
    section: "guilds",
    sourceOrder: order++,
    keyLabel: "Role name or ID",
    itemSchemaRef: "#rolePerms",
    comment: null,
  });

  guildNodes.push({
    path: "channelOverrides.duplicateMessages",
    type: "boolean",
    section: "guilds",
    sourceOrder: order++,
    default: resolveDefault(defaults, "DUPLICATE_MESSAGES_DEFAULT"),
    comment: resolveComment(comments, "DUPLICATE_MESSAGES_COMMENT"),
  });

  for (const channel of channels) {
    const comment = resolveComment(comments, channel.commentConst);
    const constraints: Constraints = {
      disableSentinel: comment?.includes('"-1"') ? "-1" : null,
    };
    guildNodes.push({
      path: `channelOverrides.${channel.configName}`,
      type: "channel-id",
      section: "guilds",
      sourceOrder: order++,
      default: resolveDefault(defaults, "OVERRIDE_CHANNEL_ID_DEFAULT"),
      comment,
      constraints,
    });
  }

  const rolePermNodes: SchemaNode[] = ROLE_PERM_FIELDS.map((field, index) => ({
    path: field.path,
    type: "list<string>",
    section: "guilds",
    sourceOrder: index,
    default: resolveDefault(defaults, field.defaultConst),
    comment: resolveComment(comments, field.commentConst),
  }));

  return {
    guild: { nodes: guildNodes },
    rolePerms: { nodes: rolePermNodes },
  };
}
