import type { ConfigModel, MergedNode } from "@/lib/model-types";
import type { ConfigState, GuildState, LeafValue } from "@/lib/config-state";
import type { LeafIssues } from "@/lib/build-zod";
import { leafNodes } from "@/lib/schema-model";

/**
 * Completion review findings (PLAN.md section 4.7), driven by the overlay's
 * requiredToRun/requiredIf flags plus the structural guild rules. Warn-but-
 * allow: findings inform the review modal; nothing here ever blocks export,
 * because the mod clamps or resets bad values on load anyway.
 */

export type FindingLevel = "required" | "conditional" | "suggestion";

export interface CompletenessFinding {
  level: FindingLevel;
  /** Section anchor the review modal scrolls to. */
  sectionId: string;
  path: string;
  guildIndex?: number;
  label: string;
  message: string;
}

/** "Not filled in" per node type: blank string, zero integer, empty list. */
function isMissing(value: LeafValue | undefined): boolean {
  if (value === undefined) return true;
  if (typeof value === "string") return value === "";
  if (typeof value === "number") return value === 0;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

interface RequiredIfCondition {
  path: string;
  negated: boolean;
  value: string | boolean;
}

/** Parses the overlay's tiny requiredIf grammar: `<path> != ''` / `<path> = true`. */
function parseRequiredIf(expression: string): RequiredIfCondition | null {
  const match = /^\s*([\w.]+)\s*(!=|=)\s*(.+?)\s*$/.exec(expression);
  if (!match || !match[1] || !match[2] || !match[3]) return null;
  const raw = match[3];
  let value: string | boolean;
  if (raw === "true" || raw === "false") value = raw === "true";
  else value = raw.replace(/^['"]|['"]$/g, "");
  return { path: match[1], negated: match[2] === "!=", value };
}

function resolvePath(
  path: string,
  state: ConfigState,
  guild?: GuildState,
): LeafValue | undefined {
  return guild?.values[path] ?? state.common[path] ?? state.client[path];
}

function requiredIfHolds(
  node: MergedNode,
  state: ConfigState,
  guild?: GuildState,
): boolean {
  if (node.requiredIf === undefined) return true;
  const condition = parseRequiredIf(node.requiredIf);
  if (condition === null) return false;
  const actual = resolvePath(condition.path, state, guild);
  const equal = actual === condition.value;
  return condition.negated ? !equal : equal;
}

function guildSectionId(model: ConfigModel): string {
  return (
    model.sections.find((section) =>
      section.nodes.some((node) => node.type === "array<table>"),
    )?.id ?? "guilds"
  );
}

/** True when some category override points at a real channel (not "" / "-1"). */
function hasChannelOverride(guild: GuildState): boolean {
  return Object.entries(guild.values).some(
    ([path, value]) =>
      path.startsWith("channelOverrides.") &&
      path.endsWith("ChannelId") &&
      typeof value === "string" &&
      value !== "" &&
      value !== "-1",
  );
}

function evaluateCommonFlags(
  model: ConfigModel,
  state: ConfigState,
  findings: CompletenessFinding[],
): void {
  for (const file of ["common", "client"] as const) {
    for (const node of leafNodes(model, file)) {
      if (node.requiredToRun === undefined) continue;
      if (!isMissing(state[file][node.path])) continue;
      if (node.requiredToRun === true) {
        findings.push({
          level: "required",
          sectionId: node.section,
          path: node.path,
          label: node.label,
          message: `${node.label} is empty; the mod cannot run without it`,
        });
      } else if (requiredIfHolds(node, state)) {
        findings.push({
          level: "conditional",
          sectionId: node.section,
          path: node.path,
          label: node.label,
          message: `${node.label} is empty but the feature that needs it is enabled`,
        });
      }
    }
  }
}

function evaluateGuilds(
  model: ConfigModel,
  state: ConfigState,
  findings: CompletenessFinding[],
): void {
  const sectionId = guildSectionId(model);
  if (state.guilds.length === 0) {
    findings.push({
      level: "required",
      sectionId,
      path: "guilds",
      label: "Discord servers",
      message: "No Discord servers configured; there is nothing to bridge",
    });
    return;
  }

  const guildLeaves = model.itemSchemas.guild.filter(
    (node) => node.type !== "map<table>",
  );
  state.guilds.forEach((guild, index) => {
    const name = `Server ${index + 1}`;
    for (const node of guildLeaves) {
      if (node.requiredToRun === undefined) continue;
      if (!isMissing(guild.values[node.path])) continue;
      if (node.requiredToRun === true) {
        if (node.path === "defaultChannelId" && hasChannelOverride(guild)) {
          continue;
        }
        findings.push({
          level: "required",
          sectionId,
          path: node.path,
          guildIndex: index,
          label: `${name}: ${node.label}`,
          message:
            node.path === "defaultChannelId"
              ? `${name} has no default channel and no channel override; messages have nowhere to post`
              : `${name}: ${node.label} is empty; the mod cannot run without it`,
        });
      } else if (requiredIfHolds(node, state, guild)) {
        findings.push({
          level: "conditional",
          sectionId,
          path: node.path,
          guildIndex: index,
          label: `${name}: ${node.label}`,
          message: `${name}: ${node.label} is empty but the feature that needs it is enabled`,
        });
      }
    }
  });
}

function evaluateSuggestions(
  model: ConfigModel,
  state: ConfigState,
  issues: LeafIssues,
  findings: CompletenessFinding[],
): void {
  if (state.common["webhookModeConfig.enableWebhookMode"] === true) {
    findings.push({
      level: "suggestion",
      sectionId: "webhook",
      path: "webhookModeConfig.enableWebhookMode",
      label: "Webhook mode",
      message:
        "Webhook mode is enabled; the defaults work, but review the server name and avatar URLs",
    });
  }

  const commonNodes = new Map(
    leafNodes(model, "common").map((node) => [node.path, node]),
  );
  const clientNodes = new Map(
    leafNodes(model, "client").map((node) => [node.path, node]),
  );
  for (const [file, nodes] of [
    ["common", commonNodes],
    ["client", clientNodes],
  ] as const) {
    for (const [path, messages] of Object.entries(issues[file])) {
      const node = nodes.get(path);
      for (const message of messages) {
        findings.push({
          level: "suggestion",
          sectionId: node?.section ?? file,
          path,
          label: node?.label ?? path,
          message: `${node?.label ?? path}: ${message} (the mod will reset or clamp this on load)`,
        });
      }
    }
  }

  const sectionId = guildSectionId(model);
  const guildNodes = new Map(
    model.itemSchemas.guild.map((node) => [node.path, node]),
  );
  issues.guilds.forEach((guildIssues, index) => {
    const name = `Server ${index + 1}`;
    for (const [path, messages] of Object.entries(guildIssues.values)) {
      const node = guildNodes.get(path);
      for (const message of messages) {
        findings.push({
          level: "suggestion",
          sectionId,
          path,
          guildIndex: index,
          label: `${name}: ${node?.label ?? path}`,
          message: `${name}: ${node?.label ?? path}: ${message} (the mod will reset or clamp this on load)`,
        });
      }
    }
    for (const messages of Object.values(guildIssues.roles)) {
      for (const message of messages) {
        findings.push({
          level: "suggestion",
          sectionId,
          path: "slashCommandPermissions",
          guildIndex: index,
          label: `${name}: role permissions`,
          message: `${name}: ${message}`,
        });
      }
    }
  });
}

export function evaluateCompleteness(
  model: ConfigModel,
  state: ConfigState,
  issues: LeafIssues,
): CompletenessFinding[] {
  const required: CompletenessFinding[] = [];
  const rest: CompletenessFinding[] = [];
  evaluateCommonFlags(model, state, required);
  evaluateGuilds(model, state, required);
  evaluateSuggestions(model, state, issues, rest);
  const order: Record<FindingLevel, number> = {
    required: 0,
    conditional: 1,
    suggestion: 2,
  };
  return [...required, ...rest].sort((a, b) => order[a.level] - order[b.level]);
}
