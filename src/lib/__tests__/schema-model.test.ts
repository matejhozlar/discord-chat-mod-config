import { describe, expect, it } from "vitest";

import type { BaseSchema } from "@/lib/schema-types";
import type { Overlay } from "@/lib/model-types";
import {
  buildConfigModel,
  humanizeKey,
  leafNodes,
  nodeByPath,
} from "@/lib/schema-model";
import { overlay, testModel, widgetDefaults } from "./test-model";

const model = testModel();
const common = model.files.common.nodes;

describe("humanizeKey", () => {
  it("splits camelCase into a sentence-case label", () => {
    expect(humanizeKey("commandLogMinPermissionLevel")).toBe(
      "Command log min permission level",
    );
    expect(humanizeKey("guildId")).toBe("Guild id");
  });
});

describe("buildConfigModel", () => {
  it("applies widget defaults by node type", () => {
    expect(
      nodeByPath(common, "webhookModeConfig.webhookServerName")?.widget,
    ).toBe("string");
    expect(
      nodeByPath(common, "webhookModeConfig.enableWebhookMode")?.widget,
    ).toBe("switch");
    expect(nodeByPath(common, "discordProxyConfig.proxyPort")?.widget).toBe(
      "number",
    );
    expect(
      nodeByPath(common, "minecraftChatStyle.minecraftChatLinkColor")?.widget,
    ).toBe("color");
    expect(
      nodeByPath(common, "logsConfig.commandLogIgnoredCommands")?.widget,
    ).toBe("string-list");
  });

  it("lets the overlay override the widget", () => {
    expect(nodeByPath(common, "modLocale")?.widget).toBe("locale");
    expect(nodeByPath(common, "utcOffsetHours")?.widget).toBe("number-slider");
    expect(nodeByPath(common, "discordBotToken")?.widget).toBe("secret");
  });

  it("takes labels and help from the overlay, falling back to humanized keys", () => {
    expect(nodeByPath(common, "discordBotToken")?.label).toBe("Bot token");
    expect(nodeByPath(common, "discordBotToken")?.help).toContain(
      "Developer Portal",
    );
    expect(
      nodeByPath(model.itemSchemas.guild, "channelOverrides.deathsChannelId")
        ?.label,
    ).toBe("Deaths");
    const unannotated = buildConfigModel(
      {
        modVersion: "0.0.0",
        minecraftVersions: [],
        files: {
          common: {
            fileName: "common.toml",
            nodes: [
              {
                path: "someBrandNewOption",
                type: "string",
                section: "general",
                sourceOrder: 0,
                default: "",
              },
            ],
          },
          client: { fileName: "client.toml", nodes: [] },
        },
        itemSchemas: { guild: { nodes: [] }, rolePerms: { nodes: [] } },
      },
      widgetDefaults,
      {},
    );
    expect(
      nodeByPath(unannotated.files.common.nodes, "someBrandNewOption")?.label,
    ).toBe("Some brand new option");
  });

  it("propagates secret flags from the overlay", () => {
    expect(nodeByPath(common, "discordBotToken")?.secret).toBe(true);
    expect(nodeByPath(common, "discordProxyConfig.proxyPassword")?.secret).toBe(
      true,
    );
    expect(nodeByPath(common, "modLocale")?.secret).toBe(false);
  });

  it("resolves guild item overlay entries via the guild. prefix", () => {
    const guildId = nodeByPath(model.itemSchemas.guild, "guildId");
    expect(guildId?.label).toBe("Discord server (guild) ID");
    expect(guildId?.requiredToRun).toBe(true);
  });

  it("never lets the overlay change type, default, or constraints", () => {
    const base: BaseSchema = {
      modVersion: "0.0.0",
      minecraftVersions: [],
      files: {
        common: {
          fileName: "common.toml",
          nodes: [
            {
              path: "foo",
              type: "integer",
              section: "general",
              sourceOrder: 0,
              default: 7,
              constraints: { min: 0, max: 10 },
            },
          ],
        },
        client: { fileName: "client.toml", nodes: [] },
      },
      itemSchemas: { guild: { nodes: [] }, rolePerms: { nodes: [] } },
    };
    const hostileOverlay = {
      foo: {
        label: "Foo",
        type: "boolean",
        default: true,
        constraints: { min: -100 },
      },
    } as unknown as Overlay;
    const merged = buildConfigModel(base, widgetDefaults, hostileOverlay);
    const foo = nodeByPath(merged.files.common.nodes, "foo");
    expect(foo?.type).toBe("integer");
    expect(foo?.default).toBe(7);
    expect(foo?.constraints).toEqual({ min: 0, max: 10 });
    expect(foo?.label).toBe("Foo");
  });

  it("groups nodes into ordered sections", () => {
    expect(model.sections.map((section) => section.id)).toEqual([
      "general",
      "guilds",
      "logs",
      "webhook",
      "proxy",
      "minecraftStyle",
      "discordStyle",
      "client",
    ]);
    const counts = Object.fromEntries(
      model.sections.map((section) => [section.id, section.nodes.length]),
    );
    expect(counts).toEqual({
      general: 5,
      guilds: 1,
      logs: 9,
      webhook: 6,
      proxy: 4,
      minecraftStyle: 19,
      discordStyle: 28,
      client: 2,
    });
    const client = model.sections.find((section) => section.id === "client");
    expect(client?.file).toBe("client");
    const logs = model.sections.find((section) => section.id === "logs");
    expect(logs?.file).toBe("common");
  });

  it("keeps base validation data intact on merged nodes", () => {
    const level = nodeByPath(
      common,
      "logsConfig.serverLogsToDiscordLoggingLevel",
    );
    expect(level?.enumValues).toEqual(["INFO", "WARN", "ERROR"]);
    expect(level?.constraints?.ci).toBe(true);
    expect(nodeByPath(common, "utcOffsetHours")?.constraints).toEqual({
      min: -12,
      max: 14,
    });
  });

  it("exposes editable leaves per file, excluding structural nodes", () => {
    const commonLeaves = leafNodes(model, "common");
    expect(commonLeaves).toHaveLength(71);
    expect(commonLeaves.some((node) => node.path === "guilds")).toBe(false);
    expect(leafNodes(model, "client")).toHaveLength(2);
  });

  it("has an overlay entry with label and help for every editable flat option", () => {
    const phase2Sections = new Set([
      "general",
      "logs",
      "webhook",
      "proxy",
      "minecraftStyle",
      "client",
    ]);
    const editable = [
      ...leafNodes(model, "common"),
      ...leafNodes(model, "client"),
    ].filter(
      (node) =>
        phase2Sections.has(node.section) ||
        (node.section === "discordStyle" && node.type === "string"),
    );
    for (const node of editable) {
      const entry = overlay[node.path];
      expect(entry?.label, node.path).toBeTruthy();
      expect(entry?.help, node.path).toBeTruthy();
    }
  });
});
