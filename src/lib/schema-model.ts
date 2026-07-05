import type { BaseSchema, SchemaNode } from "@/lib/schema-types";
import { isLeafType } from "@/lib/schema-types";
import type {
  ConfigFileId,
  ConfigModel,
  MergedNode,
  Overlay,
  OverlayEntry,
  SectionModel,
  WidgetDefaults,
  WidgetKind,
} from "@/lib/model-types";

/**
 * Deterministic three-layer merge (PLAN.md section 2.1):
 * 1. the base schema is authoritative for structure and validation
 *    (type/default/constraints; the overlay cannot change them),
 * 2. widget-defaults fill presentation broadly by node type,
 * 3. the overlay entry for the node's dotted path wins for presentation.
 */

const ITEM_OVERLAY_PREFIXES = {
  guild: "guild.",
  rolePerms: "rolePerms.",
} as const;

function lastSegment(path: string): string {
  const parts = path.split(".");
  return parts[parts.length - 1] ?? path;
}

/** "commandLogMinPermissionLevel" -> "Command log min permission level". */
export function humanizeKey(key: string): string {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function mergeNode(
  node: SchemaNode,
  widgetDefaults: WidgetDefaults,
  overlay: Overlay,
  overlayPrefix: string,
): MergedNode {
  const entry: OverlayEntry = overlay[`${overlayPrefix}${node.path}`] ?? {};
  const defaultWidget: WidgetKind =
    widgetDefaults.byType[node.type]?.widget ?? "string";

  return {
    path: node.path,
    type: node.type,
    section: node.section,
    sourceOrder: node.sourceOrder,
    default: node.default,
    comment: node.comment ?? null,
    enumValues: node.enumValues,
    constraints: node.constraints,
    repeatable: node.repeatable,
    itemSchemaRef: node.itemSchemaRef,
    keyLabel: node.keyLabel,
    widget: entry.widget ?? defaultWidget,
    label: entry.label ?? humanizeKey(lastSegment(node.path)),
    help: entry.help,
    placeholder: entry.placeholder,
    secret: entry.secret ?? false,
    enumLabels: entry.enumLabels,
    tokens: entry.tokens,
    media: entry.media ?? [],
    showcase: entry.showcase,
    group: entry.group,
    order: entry.order ?? node.sourceOrder,
    itemLabel: entry.itemLabel,
    requiredToRun: entry.requiredToRun,
    requiredIf: entry.requiredIf,
  };
}

function buildSections(
  widgetDefaults: WidgetDefaults,
  common: MergedNode[],
  client: MergedNode[],
): SectionModel[] {
  return Object.entries(widgetDefaults.sections)
    .map(([id, def]) => {
      const commonNodes = common.filter((node) => node.section === id);
      const clientNodes = client.filter((node) => node.section === id);
      const file: ConfigFileId = commonNodes.length > 0 ? "common" : "client";
      const nodes = [...commonNodes, ...clientNodes].sort(
        (a, b) => a.order - b.order,
      );
      return { id, title: def.title, order: def.order, file, nodes };
    })
    .sort((a, b) => a.order - b.order);
}

export function buildConfigModel(
  base: BaseSchema,
  widgetDefaults: WidgetDefaults,
  overlay: Overlay,
): ConfigModel {
  const merge = (nodes: SchemaNode[], prefix: string): MergedNode[] =>
    [...nodes]
      .sort((a, b) => a.sourceOrder - b.sourceOrder)
      .map((node) => mergeNode(node, widgetDefaults, overlay, prefix));

  const common = merge(base.files.common.nodes, "");
  const client = merge(base.files.client.nodes, "");
  const guild = merge(
    base.itemSchemas.guild.nodes,
    ITEM_OVERLAY_PREFIXES.guild,
  );
  const rolePerms = merge(
    base.itemSchemas.rolePerms.nodes,
    ITEM_OVERLAY_PREFIXES.rolePerms,
  );

  return {
    version: base.modVersion,
    minecraftVersions: base.minecraftVersions,
    files: {
      common: { fileName: base.files.common.fileName, nodes: common },
      client: { fileName: base.files.client.fileName, nodes: client },
    },
    itemSchemas: { guild, rolePerms },
    sections: buildSections(widgetDefaults, common, client),
  };
}

/** Editable leaf nodes of one config file, in source order. */
export function leafNodes(
  model: ConfigModel,
  file: ConfigFileId,
): MergedNode[] {
  return model.files[file].nodes.filter((node) => isLeafType(node.type));
}

export function nodeByPath(
  nodes: MergedNode[],
  path: string,
): MergedNode | undefined {
  return nodes.find((node) => node.path === path);
}
