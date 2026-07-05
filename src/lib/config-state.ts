import type { DefaultValue, NodeType } from "@/lib/schema-types";
import type { ConfigModel, MergedNode } from "@/lib/model-types";
import { leafNodes } from "@/lib/schema-model";

/**
 * Builder state: flat, dotted-path-keyed leaf values per config file plus the
 * dynamic guild list. Guilds are carried in state (and serialized) from Phase 2
 * so the preview matches the mod's emitted file; their editing UI is Phase 3.
 */

export type LeafValue = string | number | boolean | string[];

export interface RolePermsState {
  name: string;
  allow: string[];
  deny: string[];
}

export interface GuildState {
  values: Record<string, LeafValue>;
  roles: RolePermsState[];
}

export interface ConfigState {
  version: string;
  common: Record<string, LeafValue>;
  client: Record<string, LeafValue>;
  guilds: GuildState[];
}

const ZERO_BY_TYPE: Partial<Record<NodeType, LeafValue>> = {
  string: "",
  integer: 0,
  boolean: false,
  enum: "",
  json: "",
  color: "",
  "channel-id": "",
};

function cloneValue(value: DefaultValue): LeafValue {
  return Array.isArray(value) ? [...value] : value;
}

export function defaultLeafValue(node: MergedNode): LeafValue {
  if (node.default !== undefined) return cloneValue(node.default);
  if (node.type === "list<string>") return [];
  return ZERO_BY_TYPE[node.type] ?? "";
}

function defaultLeafRecord(nodes: MergedNode[]): Record<string, LeafValue> {
  const record: Record<string, LeafValue> = {};
  for (const node of nodes) record[node.path] = defaultLeafValue(node);
  return record;
}

export interface DefaultGuildOptions {
  /** The mod's default config seeds one ExampleRole; "Add server" does not. */
  withExampleRole?: boolean;
}

export function defaultGuildState(
  model: ConfigModel,
  options: DefaultGuildOptions = {},
): GuildState {
  const leaves = model.itemSchemas.guild.filter(
    (node) => node.type !== "map<table>",
  );
  return {
    values: defaultLeafRecord(leaves),
    roles: options.withExampleRole
      ? [{ name: "ExampleRole", allow: [], deny: [] }]
      : [],
  };
}

export function defaultConfigState(model: ConfigModel): ConfigState {
  return {
    version: model.version,
    common: defaultLeafRecord(leafNodes(model, "common")),
    client: defaultLeafRecord(leafNodes(model, "client")),
    guilds: [defaultGuildState(model, { withExampleRole: true })],
  };
}

/** Deep copy for duplicate-guild: list values and role arrays must not be shared. */
export function cloneGuildState(guild: GuildState): GuildState {
  return {
    values: Object.fromEntries(
      Object.entries(guild.values).map(([path, value]) => [
        path,
        cloneValue(value),
      ]),
    ),
    roles: guild.roles.map((role) => ({
      name: role.name,
      allow: [...role.allow],
      deny: [...role.deny],
    })),
  };
}
