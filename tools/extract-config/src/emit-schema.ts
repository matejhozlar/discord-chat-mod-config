import { type Node } from "web-tree-sitter";

import { type ClassDescriptor, parseConfigClass } from "./parse-configs.ts";
import { parseChannelCategories } from "./parse-channels.ts";
import { buildGuildSchemas } from "./parse-guilds.ts";
import { type BaseSchema, type JavaValue, type SchemaNode } from "./types.ts";

export interface SchemaInputs {
  modVersion: string;
  minecraftVersions: string[];
  locales: string[];
  defaults: Map<string, JavaValue>;
  comments: Map<string, string>;
  roots: Record<string, Node>;
}

const COMMON_CLASSES: ClassDescriptor[] = [
  {
    className: "LogsConfig",
    loadMethod: "loadLogsConfig",
    pathPrefix: "logsConfig.",
    section: "logs",
  },
  {
    className: "WebhookModeConfig",
    loadMethod: "loadWebhookModeConfig",
    pathPrefix: "webhookModeConfig.",
    section: "webhook",
  },
  {
    className: "DiscordProxyConfig",
    loadMethod: "loadDiscordProxyConfig",
    pathPrefix: "discordProxyConfig.",
    section: "proxy",
  },
  {
    className: "MinecraftChatStyleConfig",
    loadMethod: "loadMinecraftChatStyleConfig",
    pathPrefix: "minecraftChatStyle.",
    section: "minecraftStyle",
  },
  {
    className: "DiscordChatStyleConfig",
    loadMethod: "loadDiscordChatStyleConfig",
    pathPrefix: "discordChatStyle.",
    section: "discordStyle",
  },
];

function requireRoot(roots: Record<string, Node>, name: string): Node {
  const root = roots[name];
  if (!root) throw new Error(`missing parsed source: ${name}`);
  return root;
}

/** Assemble the base schema from parsed sources. */
export function buildSchema(inputs: SchemaInputs): BaseSchema {
  const { defaults, comments, roots, locales } = inputs;
  const symbols = new Map<string, JavaValue>([
    ...defaults,
    ...[...comments].map(
      ([k, v]) => [k, { kind: "string", value: v }] as const,
    ),
  ]);

  const commonRoot = parseConfigClass(
    requireRoot(roots, "CommonConfig"),
    {
      className: "CommonConfig",
      loadMethod: "loadCommonConfig",
      pathPrefix: "",
      section: "general",
    },
    defaults,
    symbols,
  );

  // modLocale has no Java-side validation; its valid set is the locales dir.
  const modLocale = commonRoot.find((n) => n.path === "modLocale");
  if (modLocale) {
    modLocale.type = "enum";
    modLocale.enumValues = locales;
  }

  const guildsNode: SchemaNode = {
    path: "guilds",
    type: "array<table>",
    section: "guilds",
    sourceOrder: 0,
    repeatable: true,
    itemSchemaRef: "#guild",
    comment: null,
  };

  const commonSections = COMMON_CLASSES.map((descriptor) =>
    parseConfigClass(
      requireRoot(roots, descriptor.className),
      descriptor,
      defaults,
      symbols,
    ),
  );

  const commonNodes: SchemaNode[] = [
    ...commonRoot,
    guildsNode,
    ...commonSections.flat(),
  ];
  commonNodes.forEach((node, index) => {
    node.sourceOrder = index;
  });

  const clientNodes = parseConfigClass(
    requireRoot(roots, "ClientConfig"),
    {
      className: "ClientConfig",
      loadMethod: "loadClientConfig",
      pathPrefix: "",
      section: "client",
    },
    defaults,
    symbols,
  );
  clientNodes.forEach((node, index) => {
    node.sourceOrder = index;
  });

  const channels = parseChannelCategories(
    requireRoot(roots, "ChannelCategory"),
  );
  const guildSchemas = buildGuildSchemas({
    guildsRoot: requireRoot(roots, "DiscordGuildsConfig"),
    channels,
    defaults,
    comments,
  });

  return {
    modVersion: inputs.modVersion,
    minecraftVersions: inputs.minecraftVersions,
    files: {
      common: {
        fileName: "discord_chat_mod-common.toml",
        nodes: commonNodes,
      },
      client: {
        fileName: "discord_chat_mod-client.toml",
        nodes: clientNodes,
      },
    },
    itemSchemas: {
      guild: guildSchemas.guild,
      rolePerms: guildSchemas.rolePerms,
    },
  };
}
