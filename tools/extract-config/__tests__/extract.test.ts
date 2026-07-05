import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { beforeAll, describe, expect, it } from "vitest";

import { fixtureLocator, loadSchemaInputs } from "../src/load-sources.ts";
import { buildSchema } from "../src/emit-schema.ts";
import { type BaseSchema, type SchemaNode } from "../src/types.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const FIXTURE_ROOT = join(REPO_ROOT, "tools/extract-config/__fixtures__/2.7.0");

let schema: BaseSchema;

const common = (path: string): SchemaNode | undefined =>
  schema.files.common.nodes.find((n) => n.path === path);
const guild = (path: string): SchemaNode | undefined =>
  schema.itemSchemas.guild.nodes.find((n) => n.path === path);

beforeAll(async () => {
  const inputs = await loadSchemaInputs(fixtureLocator(FIXTURE_ROOT, "2.7.0"));
  schema = buildSchema(inputs);
});

describe("base schema shape", () => {
  it("emits the expected file/section node counts", () => {
    expect(schema.modVersion).toBe("2.7.0");
    expect(schema.minecraftVersions).toHaveLength(6);
    expect(schema.files.common.nodes).toHaveLength(72);
    expect(schema.files.client.nodes).toHaveLength(2);

    const bySection: Record<string, number> = {};
    for (const node of schema.files.common.nodes) {
      bySection[node.section] = (bySection[node.section] ?? 0) + 1;
    }
    expect(bySection).toEqual({
      general: 5,
      guilds: 1,
      logs: 9,
      webhook: 6,
      proxy: 4,
      minecraftStyle: 19,
      discordStyle: 28,
    });
  });

  it("assigns a contiguous common sourceOrder in emit order", () => {
    schema.files.common.nodes.forEach((node, index) => {
      expect(node.sourceOrder).toBe(index);
    });
    expect(common("guilds")?.sourceOrder).toBe(5);
  });

  it("splits discordStyle into 21 json and 7 plain-string fields", () => {
    const ds = schema.files.common.nodes.filter(
      (n) => n.section === "discordStyle",
    );
    expect(ds.filter((n) => n.type === "json")).toHaveLength(21);
    expect(ds.filter((n) => n.type === "string")).toHaveLength(7);
  });

  it("leaves the Java-uncommented fields with a null comment", () => {
    expect(common("discordProxyConfig.proxyPassword")?.comment).toBeNull();
    expect(
      common("minecraftChatStyle.minecraftPlayerDeathNameStyle")?.comment,
    ).toBeNull();
    expect(
      common("discordChatStyle.discordPlayerDeathNameStyle")?.comment,
    ).toBeNull();
  });
});

describe("validation constraints (mirrored from Java)", () => {
  it("captures numeric clamps", () => {
    expect(common("utcOffsetHours")?.constraints).toEqual({
      min: -12,
      max: 14,
    });
    expect(
      common("logsConfig.commandLogMinPermissionLevel")?.constraints,
    ).toEqual({ min: 0, max: 4 });
    expect(common("discordProxyConfig.proxyPort")?.constraints).toEqual({
      min: 0,
      max: 65535,
    });
    expect(
      schema.files.client.nodes.find((n) => n.path === "maxChatHistory")
        ?.constraints,
    ).toEqual({
      min: 20,
    });
  });

  it("captures the case-insensitive logging-level enum", () => {
    const node = common("logsConfig.serverLogsToDiscordLoggingLevel");
    expect(node?.type).toBe("enum");
    expect(node?.enumValues).toEqual(["INFO", "WARN", "ERROR"]);
    expect(node?.constraints).toEqual({ ci: true });
  });

  it("types color and json fields and the json content/embed rule", () => {
    expect(common("minecraftChatStyle.minecraftChatLinkColor")?.type).toBe(
      "color",
    );
    const json = common("discordChatStyle.discordPlayerJoinedStyle");
    expect(json?.type).toBe("json");
    expect(json?.constraints?.jsonRequiresKey).toEqual(["content", "embed"]);
    expect(String(json?.default)).toMatch(/^\{/);
  });

  it("turns modLocale into an enum sourced from the locales dir", () => {
    const node = common("modLocale");
    expect(node?.type).toBe("enum");
    expect(node?.enumValues).toContain("en_us");
  });

  it("resolves the setComment String.format suffix", () => {
    expect(common("utcOffsetHours")?.comment).toContain("Range: -12 ~ 14");
  });
});

describe("dynamic structures", () => {
  it("models the guild array node", () => {
    const node = common("guilds");
    expect(node?.type).toBe("array<table>");
    expect(node?.repeatable).toBe(true);
    expect(node?.itemSchemaRef).toBe("#guild");
  });

  it("builds the guild item schema with the open role map", () => {
    expect(schema.itemSchemas.guild.nodes).toHaveLength(21);
    const mode = guild("slashCommandPermissions.mode");
    expect(mode?.type).toBe("enum");
    expect(mode?.enumValues).toEqual(["merge", "top-role"]);
    const roleMap = guild("slashCommandPermissions.*");
    expect(roleMap?.type).toBe("map<table>");
    expect(roleMap?.itemSchemaRef).toBe("#rolePerms");
  });

  it("emits the 11 channel-override keys with disable sentinels", () => {
    const channels = schema.itemSchemas.guild.nodes.filter(
      (n) => n.type === "channel-id",
    );
    expect(channels).toHaveLength(11);
    expect(
      guild("channelOverrides.pinnedStatusMessageChannelId")?.constraints,
    ).toEqual({
      disableSentinel: null,
    });
    expect(guild("channelOverrides.deathsChannelId")?.constraints).toEqual({
      disableSentinel: "-1",
    });
  });

  it("builds the rolePerms item schema", () => {
    expect(schema.itemSchemas.rolePerms.nodes.map((n) => n.path)).toEqual([
      "allow",
      "deny",
    ]);
  });
});

describe("committed schema artifact", () => {
  const committed = JSON.parse(
    readFileSync(join(REPO_ROOT, "src/data/schema/2.7.0.json"), "utf8"),
  ) as BaseSchema;

  it("ships the full 139-locale enum, including the built-in en_us", () => {
    const enumValues = committed.files.common.nodes.find(
      (n) => n.path === "modLocale",
    )?.enumValues;
    expect(enumValues).toHaveLength(139);
    expect(enumValues).toContain("en_us");
  });

  it("matches the extractor output (modulo the locales dir)", () => {
    // The fixture uses a mini locales dir; everything else must be identical, so
    // a stale committed schema or an extractor change fails this guard.
    const stripLocales = (s: BaseSchema): BaseSchema => {
      const clone = structuredClone(s);
      const node = clone.files.common.nodes.find((n) => n.path === "modLocale");
      if (node) node.enumValues = ["<locales>"];
      return clone;
    };
    expect(stripLocales(schema)).toEqual(stripLocales(committed));
  });
});
