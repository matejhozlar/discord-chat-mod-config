import { describe, expect, it } from "vitest";

import {
  defaultConfigState,
  defaultGuildState,
  type ConfigState,
} from "@/lib/config-state";
import { serializeToml } from "@/lib/toml-serialize";
import { TomlImportError, detectTomlFile, importToml } from "@/lib/toml-parse";
import { parse } from "smol-toml";
import { testModel } from "./test-model";

const model = testModel();

function richState(): ConfigState {
  const state = defaultConfigState(model);
  state.common["discordBotToken"] = "secret-token";
  state.common["modLocale"] = "ru_ru";
  state.common["utcOffsetHours"] = 3;
  state.common["mentionBots"] = false;
  state.common["logsConfig.commandLogIgnoredCommands"] = ["msg", "tell"];
  state.common["logsConfig.serverLogsToDiscordEnabled"] = true;
  state.common["webhookModeConfig.webhookServerName"] = 'The "Best" Server';
  state.common["discordProxyConfig.proxyPort"] = 8080;
  state.common["minecraftChatStyle.minecraftChatLinkColor"] = "#ff0000";
  state.common["discordChatStyle.discordPlayerMessageStyle"] =
    '{\n    "content": "**<{player}>** {message}"\n}';
  state.client["maxChatHistory"] = 250;
  state.client["emojifulCompatibility"] = true;

  const first = defaultGuildState(model);
  first.values["guildId"] = "111111111111111111";
  first.values["defaultChannelId"] = "222222222222222222";
  first.values["channelOverrides.deathsChannelId"] = "-1";
  first.values["channelOverrides.sayChannelId"] = "333333333333333333";
  first.values["slashCommandPermissions.mode"] = "top-role";
  first.values["slashCommandPermissions.allow"] = ["list", "uptime"];
  first.roles = [
    { name: "Admins", allow: ["*"], deny: [] },
    { name: "My Role", allow: ["kick"], deny: ["stop"] },
  ];

  const second = defaultGuildState(model);
  second.values["guildId"] = "444444444444444444";
  second.values["serverLogsChannelId"] = "555555555555555555";

  state.guilds = [first, second];
  return state;
}

describe("importToml round-trip", () => {
  it("round-trips the all-defaults state through both files", () => {
    const state = defaultConfigState(model);
    const files = serializeToml(model, state);

    const common = importToml(model, files.common, state);
    expect(common.file).toBe("common");
    expect(common.state).toEqual(state);
    expect(common.warnings).toEqual([]);
    expect(common.summary.filledDefaults).toBe(0);

    const client = importToml(model, files.client, state);
    expect(client.file).toBe("client");
    expect(client.state).toEqual(state);
    expect(client.warnings).toEqual([]);
  });

  it("round-trips a representative edited state exactly", () => {
    const state = richState();
    const files = serializeToml(model, state);

    let imported = importToml(model, files.common, defaultConfigState(model));
    imported = importToml(model, files.client, imported.state);
    expect(imported.state).toEqual(state);
  });

  it("keeps secrets on TOML import (exclusion applies to shares/exports)", () => {
    const state = richState();
    const files = serializeToml(model, state);
    const imported = importToml(model, files.common, defaultConfigState(model));
    expect(imported.state.common["discordBotToken"]).toBe("secret-token");
  });

  it("is stable: parse(serialize(parse(serialize(state)))) fixpoint", () => {
    const state = richState();
    const once = importToml(
      model,
      serializeToml(model, state).common,
      defaultConfigState(model),
    );
    const twice = importToml(
      model,
      serializeToml(model, once.state).common,
      defaultConfigState(model),
    );
    expect(twice.state.common).toEqual(once.state.common);
    expect(twice.state.guilds).toEqual(once.state.guilds);
  });
});

describe("importToml clamping and coercion", () => {
  it("clamps out-of-range integers with a warning", () => {
    const toml = [
      'discordBotToken = ""',
      "utcOffsetHours = -13",
      "[discordProxyConfig]",
      "proxyPort = 70000",
    ].join("\n");
    const result = importToml(model, toml, defaultConfigState(model));
    expect(result.state.common["utcOffsetHours"]).toBe(-12);
    expect(result.state.common["discordProxyConfig.proxyPort"]).toBe(65535);
    expect(
      result.warnings.filter((warning) => warning.kind === "clamped"),
    ).toHaveLength(2);
  });

  it("raises maxChatHistory to the mod's minimum", () => {
    const result = importToml(
      model,
      "maxChatHistory = 10",
      defaultConfigState(model),
    );
    expect(result.file).toBe("client");
    expect(result.state.client["maxChatHistory"]).toBe(20);
    expect(result.warnings[0]?.kind).toBe("clamped");
  });

  it("normalizes case-insensitive enums like the mod does", () => {
    const toml = [
      "[logsConfig]",
      'serverLogsToDiscordLoggingLevel = "warn"',
    ].join("\n");
    const result = importToml(model, toml, defaultConfigState(model));
    expect(
      result.state.common["logsConfig.serverLogsToDiscordLoggingLevel"],
    ).toBe("WARN");
  });

  it("resets unrecognized enum values to the default with a warning", () => {
    const toml = [
      "[logsConfig]",
      'serverLogsToDiscordLoggingLevel = "LOUD"',
    ].join("\n");
    const result = importToml(model, toml, defaultConfigState(model));
    expect(
      result.state.common["logsConfig.serverLogsToDiscordLoggingLevel"],
    ).toBe("INFO");
    expect(result.warnings.some((warning) => warning.kind === "clamped")).toBe(
      true,
    );
  });

  it("keeps invalid JSON styles for editing but warns", () => {
    const toml = [
      'discordBotToken = ""',
      "[discordChatStyle]",
      'discordPlayerMessageStyle = "{not json"',
    ].join("\n");
    const result = importToml(model, toml, defaultConfigState(model));
    expect(
      result.state.common["discordChatStyle.discordPlayerMessageStyle"],
    ).toBe("{not json");
    expect(result.warnings.some((warning) => warning.kind === "invalid")).toBe(
      true,
    );
  });

  it("converts unquoted numeric IDs to strings losslessly", () => {
    const toml = ["[[guilds]]", "guildId = 123456789012345678"].join("\n");
    const result = importToml(model, toml, defaultConfigState(model));
    expect(result.state.guilds[0]?.values["guildId"]).toBe(
      "123456789012345678",
    );
    expect(result.warnings.some((warning) => warning.kind === "adjusted")).toBe(
      true,
    );
  });
});

describe("importToml migrations and unknown keys", () => {
  it("moves legacy root log options into logsConfig", () => {
    const toml = ['discordBotToken = "t"', "commandLogEnabled = true"].join(
      "\n",
    );
    const result = importToml(model, toml, defaultConfigState(model));
    expect(result.state.common["logsConfig.commandLogEnabled"]).toBe(true);
    expect(result.warnings.some((warning) => warning.kind === "migrated")).toBe(
      true,
    );
  });

  it("migrates the legacy guild slashCommands table", () => {
    const toml = [
      "[[guilds]]",
      'guildId = "1"',
      "[guilds.slashCommands]",
      "enableSlashCommands = false",
    ].join("\n");
    const result = importToml(model, toml, defaultConfigState(model));
    expect(result.state.guilds[0]?.values["enableSlashCommands"]).toBe(false);
    expect(result.warnings.some((warning) => warning.kind === "migrated")).toBe(
      true,
    );
  });

  it("migrates slashCommandAllowedRoles to per-role permissions", () => {
    const toml = [
      "[[guilds]]",
      'guildId = "1"',
      'slashCommandAllowedRoles = ["Admin", "Mod"]',
    ].join("\n");
    const result = importToml(model, toml, defaultConfigState(model));
    expect(result.state.guilds[0]?.roles).toEqual([
      { name: "Admin", allow: ["*"], deny: [] },
      { name: "Mod", allow: ["*"], deny: [] },
    ]);
  });

  it("drops unknown keys everywhere with a warning instead of failing", () => {
    const toml = [
      'discordBotToken = ""',
      "someLegacyOption = 5",
      "[logsConfig]",
      "mystery = true",
      "[[guilds]]",
      'guildId = "1"',
      "notAGuildKey = 1",
      "[guilds.channelOverrides]",
      'oldChannelKey = "9"',
    ].join("\n");
    const result = importToml(model, toml, defaultConfigState(model));
    const unknown = result.warnings.filter(
      (warning) => warning.kind === "unknown",
    );
    expect(unknown.map((warning) => warning.path)).toEqual(
      expect.arrayContaining([
        "someLegacyOption",
        "logsConfig.mystery",
        "guilds[0].notAGuildKey",
        "guilds[0].channelOverrides.oldChannelKey",
      ]),
    );
    expect(result.summary.ignoredUnknown).toBe(unknown.length);
  });

  it("fills missing options from defaults and counts them", () => {
    const result = importToml(
      model,
      'discordBotToken = "abc"',
      defaultConfigState(model),
    );
    expect(result.state.common["modLocale"]).toBe("en_us");
    expect(result.summary.filledDefaults).toBeGreaterThan(0);
    expect(result.state.guilds).toHaveLength(1);
  });

  it("keeps roles from explicit tables over legacy entries", () => {
    const toml = [
      "[[guilds]]",
      'guildId = "1"',
      'slashCommandAllowedRoles = ["Admin"]',
      "[guilds.slashCommandPermissions.Admin]",
      'allow = ["kick"]',
      "deny = []",
    ].join("\n");
    const result = importToml(model, toml, defaultConfigState(model));
    expect(result.state.guilds[0]?.roles).toEqual([
      { name: "Admin", allow: ["kick"], deny: [] },
    ]);
  });
});

describe("file detection and errors", () => {
  it("detects common vs client by content", () => {
    expect(detectTomlFile(model, parse('discordBotToken = ""'))).toBe("common");
    expect(detectTomlFile(model, parse("maxChatHistory = 100"))).toBe("client");
  });

  it("client import leaves the common file untouched", () => {
    const current = richState();
    const result = importToml(model, "maxChatHistory = 30", current);
    expect(result.state.common).toEqual(current.common);
    expect(result.state.guilds).toEqual(current.guilds);
    expect(result.state.client["maxChatHistory"]).toBe(30);
  });

  it("throws a TomlImportError on unrecognized documents", () => {
    expect(() =>
      importToml(model, "foo = 1", defaultConfigState(model)),
    ).toThrow(TomlImportError);
    expect(() =>
      importToml(model, "not [ valid { toml", defaultConfigState(model)),
    ).toThrow(TomlImportError);
  });
});
