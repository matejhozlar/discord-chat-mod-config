import type { Constraints, DefaultValue, NodeType } from "@/lib/schema-types";

/**
 * Widget kinds the option renderer dispatches on. Base widgets come from
 * widget-defaults.json keyed by node type; the overlay may override per path
 * (e.g. a plain enum upgraded to the searchable locale combobox).
 */
export type WidgetKind =
  | "string"
  | "secret"
  | "number"
  | "number-slider"
  | "switch"
  | "select"
  | "locale"
  | "string-list"
  | "json-style"
  | "template-string"
  | "color"
  | "channel-id"
  | "guilds"
  | "role-permissions"
  | "discord-embed";

/**
 * One sparse, hand-authored overlay entry keyed by dotted path
 * (src/data/overlay/<version>.json). Presentation only: the overlay may never
 * change a node's type, default, or constraints; the merge ignores such keys.
 * Item-schema paths are prefixed ("guild.", "rolePerms.").
 */
export interface OverlayEntry {
  label?: string;
  help?: string;
  widget?: WidgetKind;
  placeholder?: string;
  secret?: boolean;
  enumLabels?: Record<string, string>;
  tokens?: string[];
  media?: string[];
  showcase?: string;
  group?: string;
  order?: number;
  itemLabel?: string;
  requiredToRun?: true | "conditional";
  requiredIf?: string;
}

export type Overlay = Record<string, OverlayEntry>;

/** Shape of the shared, version-agnostic widget-defaults.json. */
export interface WidgetDefaults {
  byType: Record<string, { widget: WidgetKind }>;
  sections: Record<string, { title: string; order: number }>;
}

/** A base-schema node with widget defaults and overlay presentation merged in. */
export interface MergedNode {
  path: string;
  type: NodeType;
  section: string;
  sourceOrder: number;
  default?: DefaultValue;
  comment: string | null;
  enumValues?: string[];
  constraints?: Constraints;
  repeatable?: boolean;
  itemSchemaRef?: string;
  keyLabel?: string;
  widget: WidgetKind;
  label: string;
  help?: string;
  placeholder?: string;
  secret: boolean;
  enumLabels?: Record<string, string>;
  tokens?: string[];
  media: string[];
  showcase?: string;
  group?: string;
  order: number;
  itemLabel?: string;
  requiredToRun?: true | "conditional";
  requiredIf?: string;
}

export type ConfigFileId = "common" | "client";

export interface SectionModel {
  id: string;
  title: string;
  order: number;
  file: ConfigFileId;
  nodes: MergedNode[];
}

/** The normalized in-memory model the UI renders from. */
export interface ConfigModel {
  version: string;
  minecraftVersions: string[];
  files: {
    common: { fileName: string; nodes: MergedNode[] };
    client: { fileName: string; nodes: MergedNode[] };
  };
  itemSchemas: {
    guild: MergedNode[];
    rolePerms: MergedNode[];
  };
  sections: SectionModel[];
}
