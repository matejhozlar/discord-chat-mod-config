import { readFileSync } from "node:fs";
import { join } from "node:path";

import { type Node } from "web-tree-sitter";

import { parseJava } from "./tree-sitter.ts";
import { parseDefaults } from "./parse-defaults.ts";
import { parseComments } from "./parse-comments.ts";
import { collectLocales } from "./collect-locales.ts";
import { type SchemaInputs } from "./emit-schema.ts";

/**
 * The six Minecraft branches that ship mod 2.7.0. The config is byte-identical
 * across them (see PLAN.md §1), enforced by the cross-branch hash guard.
 */
export const MINECRAFT_BRANCHES = [
  "1.20.1",
  "1.21.1",
  "1.21.8",
  "1.21.9",
  "1.21.10",
  "1.21.11",
] as const;

const CONFIG_CLASSES = [
  "CommonConfig",
  "LogsConfig",
  "WebhookModeConfig",
  "DiscordProxyConfig",
  "MinecraftChatStyleConfig",
  "DiscordChatStyleConfig",
  "ClientConfig",
  "DiscordGuildsConfig",
] as const;

export interface SourceLocator {
  files: Record<string, string>;
  localesDir: string;
  modVersion: string;
  minecraftVersions: string[];
}

function readModVersion(gradleProps: string): string {
  const text = readFileSync(gradleProps, "utf8");
  const match = text.match(/^\s*mod_version\s*=\s*(.+?)\s*$/m);
  if (!match?.[1])
    throw new Error("mod_version not found in gradle.properties");
  return match[1];
}

/** Locator for a real mod checkout / clone (uses the mod's source layout). */
export function realModLocator(modRoot: string): SourceLocator {
  const configDir = join(
    modRoot,
    "common/src/main/java/com/denisnumb/discord_chat_mod/config",
  );
  const files: Record<string, string> = {
    ConfigDefaults: join(configDir, "ConfigDefaults.java"),
    ConfigComments: join(configDir, "ConfigComments.java"),
    ChannelCategory: join(
      modRoot,
      "common/src/main/java/com/denisnumb/discord_chat_mod/discord/model/ChannelCategory.java",
    ),
  };
  for (const name of CONFIG_CLASSES) {
    files[name] = join(configDir, "configs", `${name}.java`);
  }
  return {
    files,
    localesDir: join(modRoot, "data/minecraft_locales"),
    modVersion: readModVersion(join(modRoot, "gradle.properties")),
    minecraftVersions: [...MINECRAFT_BRANCHES],
  };
}

/** Locator for the committed test fixtures (flat layout under __fixtures__). */
export function fixtureLocator(
  fixtureRoot: string,
  modVersion: string,
): SourceLocator {
  const files: Record<string, string> = {
    ConfigDefaults: join(fixtureRoot, "config/ConfigDefaults.java"),
    ConfigComments: join(fixtureRoot, "config/ConfigComments.java"),
    ChannelCategory: join(fixtureRoot, "model/ChannelCategory.java"),
  };
  for (const name of CONFIG_CLASSES) {
    files[name] = join(fixtureRoot, "config/configs", `${name}.java`);
  }
  return {
    files,
    localesDir: join(fixtureRoot, "locales"),
    modVersion,
    minecraftVersions: [...MINECRAFT_BRANCHES],
  };
}

/** Read and parse every source a locator points at into SchemaInputs. */
export async function loadSchemaInputs(
  locator: SourceLocator,
): Promise<SchemaInputs> {
  const parse = async (name: string): Promise<Node> => {
    const path = locator.files[name];
    if (!path) throw new Error(`locator missing file: ${name}`);
    return parseJava(readFileSync(path, "utf8"));
  };

  const defaults = parseDefaults(await parse("ConfigDefaults"));
  const comments = parseComments(await parse("ConfigComments"), defaults);

  const roots: Record<string, Node> = {
    ChannelCategory: await parse("ChannelCategory"),
  };
  for (const name of CONFIG_CLASSES) {
    roots[name] = await parse(name);
  }

  return {
    modVersion: locator.modVersion,
    minecraftVersions: locator.minecraftVersions,
    locales: collectLocales(locator.localesDir),
    defaults,
    comments,
    roots,
  };
}
