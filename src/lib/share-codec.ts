import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";

import type { ConfigModel, MergedNode } from "@/lib/model-types";
import type {
  ConfigState,
  GuildState,
  LeafValue,
  RolePermsState,
} from "@/lib/config-state";
import {
  defaultConfigState,
  defaultGuildState,
  defaultLeafValue,
} from "@/lib/config-state";
import { leafNodes } from "@/lib/schema-model";

/**
 * Share links without accounts (PLAN.md section 5.2): the state's sparse diff
 * from the version's defaults, deflate-compressed and base64url-encoded into
 * the URL hash (#c=...). Fully static; nothing ever hits a server. The encoded
 * payload string is also the storage unit for the optional short-link service
 * (PLAN.md section 5.3): a shortener would POST the string returned by
 * encodeSharePayload and resolve ids back to it, with no codec changes.
 */

export interface GuildDiff {
  values?: Record<string, LeafValue>;
  roles?: RolePermsState[];
}

export interface ShareDiff {
  common?: Record<string, LeafValue>;
  client?: Record<string, LeafValue>;
  guilds?: GuildDiff[];
}

export interface SharePayload {
  v: string;
  d: ShareDiff;
}

export interface ShareEncodeOptions {
  /** Secrets (discordBotToken, proxyPassword) are excluded unless opted in. */
  includeSecrets?: boolean;
}

export class ShareDecodeError extends Error {}

function valueEquals(a: LeafValue, b: LeafValue): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => item === b[index]);
  }
  return a === b;
}

function cloneValue(value: LeafValue): LeafValue {
  return Array.isArray(value) ? [...value] : value;
}

function leafDiff(
  nodes: MergedNode[],
  values: Record<string, LeafValue>,
  includeSecrets: boolean,
): Record<string, LeafValue> | undefined {
  const diff: Record<string, LeafValue> = {};
  for (const node of nodes) {
    if (node.secret && !includeSecrets) continue;
    const value = values[node.path];
    if (value === undefined) continue;
    if (!valueEquals(value, defaultLeafValue(node))) {
      diff[node.path] = cloneValue(value);
    }
  }
  return Object.keys(diff).length > 0 ? diff : undefined;
}

function guildEquals(a: GuildState, b: GuildState): boolean {
  const paths = new Set([...Object.keys(a.values), ...Object.keys(b.values)]);
  for (const path of paths) {
    const left = a.values[path];
    const right = b.values[path];
    if (left === undefined || right === undefined || !valueEquals(left, right))
      return false;
  }
  return (
    a.roles.length === b.roles.length &&
    a.roles.every((role, index) => {
      const other = b.roles[index];
      return (
        other !== undefined &&
        role.name === other.name &&
        valueEquals(role.allow, other.allow) &&
        valueEquals(role.deny, other.deny)
      );
    })
  );
}

function guildDiffs(
  model: ConfigModel,
  guilds: GuildState[],
): GuildDiff[] | undefined {
  const defaults = defaultConfigState(model).guilds;
  if (
    guilds.length === defaults.length &&
    guilds.every((guild, index) => {
      const other = defaults[index];
      return other !== undefined && guildEquals(guild, other);
    })
  ) {
    return undefined;
  }
  const baseline = defaultGuildState(model);
  const leaves = model.itemSchemas.guild.filter(
    (node) => node.type !== "map<table>",
  );
  return guilds.map((guild) => {
    const diff: GuildDiff = {};
    const values: Record<string, LeafValue> = {};
    for (const node of leaves) {
      const value = guild.values[node.path];
      const base = baseline.values[node.path];
      if (value === undefined || base === undefined) continue;
      if (!valueEquals(value, base)) values[node.path] = cloneValue(value);
    }
    if (Object.keys(values).length > 0) diff.values = values;
    if (guild.roles.length > 0) {
      diff.roles = guild.roles.map((role) => ({
        name: role.name,
        allow: [...role.allow],
        deny: [...role.deny],
      }));
    }
    return diff;
  });
}

export function computeShareDiff(
  model: ConfigModel,
  state: ConfigState,
  options: ShareEncodeOptions = {},
): ShareDiff {
  const includeSecrets = options.includeSecrets === true;
  const diff: ShareDiff = {};
  const common = leafDiff(
    leafNodes(model, "common"),
    state.common,
    includeSecrets,
  );
  const client = leafDiff(
    leafNodes(model, "client"),
    state.client,
    includeSecrets,
  );
  const guilds = guildDiffs(model, state.guilds);
  if (common) diff.common = common;
  if (client) diff.client = client;
  if (guilds) diff.guilds = guilds;
  return diff;
}

export interface ShareApplyResult {
  state: ConfigState;
  /** Diff entries that no longer match the schema (dropped, link kept working). */
  warnings: string[];
}

function valueMatchesType(node: MergedNode, value: LeafValue): boolean {
  switch (node.type) {
    case "integer":
      return typeof value === "number";
    case "boolean":
      return typeof value === "boolean";
    case "list<string>":
      return (
        Array.isArray(value) && value.every((item) => typeof item === "string")
      );
    default:
      return typeof value === "string";
  }
}

function applyLeafDiff(
  nodes: MergedNode[],
  target: Record<string, LeafValue>,
  diff: Record<string, LeafValue> | undefined,
  warnings: string[],
  label: string,
): void {
  if (diff === undefined) return;
  const byPath = new Map(nodes.map((node) => [node.path, node]));
  for (const [path, value] of Object.entries(diff)) {
    const node = byPath.get(path);
    if (node === undefined || !valueMatchesType(node, value)) {
      warnings.push(`Dropped ${label}${path}: not part of this config version`);
      continue;
    }
    target[path] = cloneValue(value);
  }
}

function sanitizeRoles(
  roles: RolePermsState[] | undefined,
  warnings: string[],
  label: string,
): RolePermsState[] {
  if (roles === undefined) return [];
  const result: RolePermsState[] = [];
  for (const role of roles) {
    if (
      typeof role?.name === "string" &&
      Array.isArray(role.allow) &&
      Array.isArray(role.deny) &&
      [...role.allow, ...role.deny].every((item) => typeof item === "string")
    ) {
      result.push({
        name: role.name,
        allow: [...role.allow],
        deny: [...role.deny],
      });
    } else {
      warnings.push(`Dropped a malformed role entry in ${label}`);
    }
  }
  return result;
}

/** Rebuild a full state from a share diff on top of the version's defaults. */
export function applyShareDiff(
  model: ConfigModel,
  diff: ShareDiff,
  warnings: string[] = [],
): ShareApplyResult {
  const state = defaultConfigState(model);
  applyLeafDiff(
    leafNodes(model, "common"),
    state.common,
    diff.common,
    warnings,
    "",
  );
  applyLeafDiff(
    leafNodes(model, "client"),
    state.client,
    diff.client,
    warnings,
    "",
  );
  if (diff.guilds !== undefined) {
    const leaves = model.itemSchemas.guild.filter(
      (node) => node.type !== "map<table>",
    );
    state.guilds = diff.guilds.map((guildDiff, index) => {
      const guild = defaultGuildState(model);
      applyLeafDiff(
        leaves,
        guild.values,
        guildDiff.values,
        warnings,
        `guilds[${index}].`,
      );
      guild.roles = sanitizeRoles(
        guildDiff.roles,
        warnings,
        `guilds[${index}]`,
      );
      return guild;
    });
  }
  return { state, warnings };
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new ShareDecodeError("Share link payload is not valid base64url");
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function encodeSharePayload(payload: SharePayload): string {
  const json = JSON.stringify(payload);
  return toBase64Url(deflateSync(strToU8(json), { level: 9 }));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function decodeSharePayload(encoded: string): SharePayload {
  let json: string;
  try {
    json = strFromU8(inflateSync(fromBase64Url(encoded)));
  } catch (error) {
    if (error instanceof ShareDecodeError) throw error;
    throw new ShareDecodeError("Share link payload could not be decompressed");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new ShareDecodeError("Share link payload is not valid JSON");
  }
  if (
    !isRecord(parsed) ||
    typeof parsed["v"] !== "string" ||
    !isRecord(parsed["d"])
  ) {
    throw new ShareDecodeError("Share link payload has an unexpected shape");
  }
  return { v: parsed["v"], d: parsed["d"] as ShareDiff };
}

export function encodeShareState(
  model: ConfigModel,
  state: ConfigState,
  options: ShareEncodeOptions = {},
): string {
  return encodeSharePayload({
    v: model.version,
    d: computeShareDiff(model, state, options),
  });
}

const SHARE_HASH_PREFIX = "#c=";

export function buildShareUrl(
  origin: string,
  encoded: string,
  version: string,
): string {
  return `${origin}/v/${version}${SHARE_HASH_PREFIX}${encoded}`;
}

/** The encoded payload from a location hash, or null when none is present. */
export function sharePayloadFromHash(hash: string): string | null {
  if (!hash.startsWith(SHARE_HASH_PREFIX)) return null;
  const encoded = hash.slice(SHARE_HASH_PREFIX.length);
  return encoded === "" ? null : encoded;
}
