import { describe, expect, it } from "vitest";

import {
  buildZodSchemas,
  isValidModColor,
  validateLeaves,
} from "@/lib/build-zod";
import {
  type ConfigState,
  type LeafValue,
  defaultConfigState,
  defaultGuildState,
} from "@/lib/config-state";
import { testModel } from "./test-model";

const model = testModel();
const schemas = buildZodSchemas(model);
const defaults = defaultConfigState(model);

function commonAccepts(path: string, value: LeafValue): boolean {
  const result = schemas.common.safeParse({
    ...defaults.common,
    [path]: value,
  });
  if (result.success) return true;
  return !result.error.issues.some((issue) => issue.path[0] === path);
}

function clientAccepts(path: string, value: LeafValue): boolean {
  const result = schemas.client.safeParse({
    ...defaults.client,
    [path]: value,
  });
  if (result.success) return true;
  return !result.error.issues.some((issue) => issue.path[0] === path);
}

function guildAccepts(path: string, value: LeafValue): boolean {
  const guild = defaultGuildState(model);
  guild.values[path] = value;
  return schemas.guild.safeParse(guild).success;
}

describe("buildZodSchemas", () => {
  it("accepts the all-defaults state", () => {
    expect(schemas.state.safeParse(defaults).success).toBe(true);
  });

  describe("rule 1: utcOffsetHours clamps to -12..14", () => {
    it.each([-12, 0, 14])("accepts %d", (value) => {
      expect(commonAccepts("utcOffsetHours", value)).toBe(true);
    });
    it.each([-13, 15, 0.5])("rejects %d", (value) => {
      expect(commonAccepts("utcOffsetHours", value)).toBe(false);
    });
  });

  describe("rule 2: commandLogMinPermissionLevel clamps to 0..4", () => {
    const path = "logsConfig.commandLogMinPermissionLevel";
    it.each([0, 2, 4])("accepts %d", (value) => {
      expect(commonAccepts(path, value)).toBe(true);
    });
    it.each([-1, 5])("rejects %d", (value) => {
      expect(commonAccepts(path, value)).toBe(false);
    });
  });

  describe("rule 3: serverLogsToDiscordLoggingLevel is a case-insensitive enum", () => {
    const path = "logsConfig.serverLogsToDiscordLoggingLevel";
    it.each(["INFO", "info", "Warn", "ERROR"])("accepts %s", (value) => {
      expect(commonAccepts(path, value)).toBe(true);
    });
    it.each(["DEBUG", "TRACE", ""])("rejects %s", (value) => {
      expect(commonAccepts(path, value)).toBe(false);
    });
  });

  describe("rule 4: proxyPort clamps to 0..65535", () => {
    const path = "discordProxyConfig.proxyPort";
    it.each([0, 1234, 65535])("accepts %d", (value) => {
      expect(commonAccepts(path, value)).toBe(true);
    });
    it.each([-1, 65536, 70000])("rejects %d", (value) => {
      expect(commonAccepts(path, value)).toBe(false);
    });
  });

  describe("rule 5: maxChatHistory has a minimum of 20", () => {
    it.each([20, 500, 10000])("accepts %d", (value) => {
      expect(clientAccepts("maxChatHistory", value)).toBe(true);
    });
    it.each([19, 10, 0])("rejects %d", (value) => {
      expect(clientAccepts("maxChatHistory", value)).toBe(false);
    });
  });

  describe("rule 6: slashCommandPermissions.mode is a case-insensitive enum", () => {
    const path = "slashCommandPermissions.mode";
    it.each(["merge", "MERGE", "top-role", "TOP-ROLE"])(
      "accepts %s",
      (value) => {
        expect(guildAccepts(path, value)).toBe(true);
      },
    );
    it.each(["both", "toprole", ""])("rejects %s", (value) => {
      expect(guildAccepts(path, value)).toBe(false);
    });
  });

  describe("rule 7: discordChatStyle JSON must hold a content or embed key", () => {
    const path = "discordChatStyle.discordPlayerMessageStyle";
    it.each([
      "",
      "   ",
      '{"content": "hi"}',
      '{"embed": {"title": "t"}}',
      '{\n  "content": "multi\\nline"\n}',
    ])("accepts %j", (value) => {
      expect(commonAccepts(path, value)).toBe(true);
    });
    it.each(["not json", '{"content": ', '{"foo": 1}', "[1, 2]", '"content"'])(
      "rejects %j",
      (value) => {
        expect(commonAccepts(path, value)).toBe(false);
      },
    );
  });

  describe("rule 8: minecraftChatLinkColor must be a parseable color", () => {
    const path = "minecraftChatStyle.minecraftChatLinkColor";
    it.each(["#00b7ff", "#FFAA00", "red", "DarkPurple", "grey"])(
      "accepts %s",
      (value) => {
        expect(commonAccepts(path, value)).toBe(true);
      },
    );
    it.each(["00b7ff", "#fff", "#00b7fg", "notacolor", ""])(
      "rejects %s",
      (value) => {
        expect(commonAccepts(path, value)).toBe(false);
      },
    );
  });

  it("rejects the 138-locale enum only on unknown codes", () => {
    expect(commonAccepts("modLocale", "en_us")).toBe(true);
    expect(commonAccepts("modLocale", "ru_ru")).toBe(true);
    expect(commonAccepts("modLocale", "xx_yy")).toBe(false);
  });

  it("rejects reserved and duplicate role names", () => {
    const base = defaultGuildState(model);
    const withRoles = (roles: ConfigState["guilds"][number]["roles"]) => ({
      ...base,
      roles,
    });
    expect(
      schemas.guild.safeParse(
        withRoles([{ name: "Admins", allow: ["*"], deny: [] }]),
      ).success,
    ).toBe(true);
    expect(
      schemas.guild.safeParse(
        withRoles([{ name: "mode", allow: [], deny: [] }]),
      ).success,
    ).toBe(false);
    expect(
      schemas.guild.safeParse(withRoles([{ name: "", allow: [], deny: [] }]))
        .success,
    ).toBe(false);
    expect(
      schemas.guild.safeParse(
        withRoles([
          { name: "Admins", allow: [], deny: [] },
          { name: "Admins", allow: [], deny: [] },
        ]),
      ).success,
    ).toBe(false);
  });
});

describe("isValidModColor", () => {
  it("accepts named Minecraft colors case-insensitively", () => {
    expect(isValidModColor("lightpurple")).toBe(true);
    expect(isValidModColor("White")).toBe(true);
  });
  it("rejects hex without the leading #", () => {
    expect(isValidModColor("00b7ff")).toBe(false);
  });
});

describe("validateLeaves", () => {
  it("reports zero errors for defaults", () => {
    expect(validateLeaves(schemas, defaults).errorCount).toBe(0);
  });

  it("keys issues by dotted path", () => {
    const state: ConfigState = {
      ...defaults,
      common: { ...defaults.common, utcOffsetHours: 99 },
      client: { ...defaults.client, maxChatHistory: 5 },
    };
    const issues = validateLeaves(schemas, state);
    expect(issues.common["utcOffsetHours"]).toEqual(["Must be at most 14"]);
    expect(issues.client["maxChatHistory"]).toEqual(["Must be at least 20"]);
    expect(issues.errorCount).toBe(2);
  });
});

describe("channel-id sentinel rules", () => {
  it.each([
    ["channelOverrides.deathsChannelId", ""],
    ["channelOverrides.deathsChannelId", "-1"],
    ["channelOverrides.deathsChannelId", "123456789012345678"],
    ["channelOverrides.pinnedStatusMessageChannelId", ""],
    ["channelOverrides.pinnedStatusMessageChannelId", "42"],
  ])("accepts %s = %j", (path, value) => {
    expect(guildAccepts(path, value)).toBe(true);
  });

  it.each([
    ["channelOverrides.deathsChannelId", "-2"],
    ["channelOverrides.deathsChannelId", "general"],
    ["channelOverrides.deathsChannelId", "12ab"],
    ["channelOverrides.pinnedStatusMessageChannelId", "-1"],
  ])("rejects %s = %j", (path, value) => {
    expect(guildAccepts(path, value)).toBe(false);
  });
});

describe("validateLeaves guild issues", () => {
  it("keys guild leaf and role issues by index", () => {
    const guild = defaultGuildState(model, { withExampleRole: true });
    guild.values["channelOverrides.deathsChannelId"] = "not-a-channel";
    guild.roles.push({ name: "ExampleRole", allow: [], deny: [] });
    guild.roles.push({ name: "", allow: [], deny: [] });
    const state: ConfigState = { ...defaults, guilds: [guild] };

    const issues = validateLeaves(schemas, state);
    expect(issues.guilds).toHaveLength(1);
    expect(
      issues.guilds[0]?.values["channelOverrides.deathsChannelId"],
    ).toEqual([
      "Must be a numeric channel ID, empty to inherit, or -1 to disable",
    ]);
    expect(issues.guilds[0]?.roles[1]).toEqual([
      "Duplicate role name: ExampleRole",
    ]);
    expect(issues.guilds[0]?.roles[2]).toEqual(["Role name must not be empty"]);
    expect(issues.errorCount).toBe(3);
  });

  it("reports no guild issues for defaults", () => {
    expect(validateLeaves(schemas, defaults).guilds).toEqual([
      { values: {}, roles: {} },
    ]);
  });
});
