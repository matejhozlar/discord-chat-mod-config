/**
 * Shared vocabulary for the auto-generated base schema JSON
 * (src/data/schema/<version>.json). The extractor under tools/extract-config
 * re-exports these types so the generator and the app type the same contract.
 */

/**
 * The small closed vocabulary the widget map and zod builder both key off.
 */
export type NodeType =
  | "string"
  | "integer"
  | "boolean"
  | "list<string>"
  | "enum"
  | "json"
  | "color"
  | "channel-id"
  | "array<table>"
  | "map<table>";

export type DefaultValue = string | number | boolean | string[];

export interface Constraints {
  min?: number;
  max?: number;
  ci?: boolean;
  jsonRequiresKey?: string[];
  disableSentinel?: string | null;
}

export interface SchemaNode {
  path: string;
  type: NodeType;
  section: string;
  sourceOrder: number;
  default?: DefaultValue;
  comment?: string | null;
  enumValues?: string[];
  constraints?: Constraints;
  repeatable?: boolean;
  itemSchemaRef?: string;
  keyLabel?: string;
}

export interface FileSchema {
  fileName: string;
  nodes: SchemaNode[];
}

export interface ItemSchema {
  nodes: SchemaNode[];
}

export interface BaseSchema {
  modVersion: string;
  minecraftVersions: string[];
  files: {
    common: FileSchema;
    client: FileSchema;
  };
  itemSchemas: {
    guild: ItemSchema;
    rolePerms: ItemSchema;
  };
}

/** Structural nodes hold sub-tables; every other node is an editable leaf. */
export function isLeafType(type: NodeType): boolean {
  return type !== "array<table>" && type !== "map<table>";
}
