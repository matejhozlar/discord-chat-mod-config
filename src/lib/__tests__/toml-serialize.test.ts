import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { defaultConfigState, defaultGuildState } from "@/lib/config-state";
import {
  SECRET_MASK,
  serializeClientToml,
  serializeCommonToml,
  serializeToml,
} from "@/lib/toml-serialize";
import { testModel } from "./test-model";

const model = testModel();

function fixture(name: string): string {
  const path = fileURLToPath(
    new URL(`../../../tools/fixtures/2.7.0/${name}`, import.meta.url),
  );
  return readFileSync(path, "utf8").replace(/\r\n/g, "\n");
}

describe("serializeToml", () => {
  it("emits the golden common TOML for the all-defaults state", () => {
    const state = defaultConfigState(model);
    expect(serializeCommonToml(model, state)).toBe(
      fixture("discord_chat_mod-common.toml"),
    );
  });

  it("emits the golden client TOML for the all-defaults state", () => {
    const state = defaultConfigState(model);
    expect(serializeClientToml(model, state)).toBe(
      fixture("discord_chat_mod-client.toml"),
    );
  });

  it("reflects edited values in place", () => {
    const state = defaultConfigState(model);
    state.common["discordProxyConfig.proxyPort"] = 8080;
    state.common["logsConfig.commandLogIgnoredCommands"] = ["msg", "tell"];
    state.client["maxChatHistory"] = 250;
    const { common, client } = serializeToml(model, state);
    expect(common).toContain("proxyPort = 8080");
    expect(common).toContain('commandLogIgnoredCommands = ["msg", "tell"]');
    expect(client).toContain("maxChatHistory = 250");
  });

  it("escapes strings like the mod's writer", () => {
    const state = defaultConfigState(model);
    state.common["webhookModeConfig.webhookServerName"] = 'A "quoted"\nname';
    const common = serializeCommonToml(model, state);
    expect(common).toContain('webhookServerName = "A \\"quoted\\"\\nname"');
    expect(common).toContain(
      'discordPinnedStatusMessagePlayerListDelimiter = "\\n"',
    );
  });

  it("masks non-empty secrets only when asked", () => {
    const state = defaultConfigState(model);
    state.common["discordBotToken"] = "real-token";
    const masked = serializeCommonToml(model, state, { maskSecrets: true });
    expect(masked).toContain(`discordBotToken = "${SECRET_MASK}"`);
    expect(masked).not.toContain("real-token");
    expect(masked).toContain('proxyPassword = ""');
    const unmasked = serializeCommonToml(model, state);
    expect(unmasked).toContain('discordBotToken = "real-token"');
  });

  it("quotes role table keys that are not bare TOML keys", () => {
    const state = defaultConfigState(model);
    const guild = defaultGuildState(model);
    guild.roles = [
      { name: "Admins", allow: ["*"], deny: [] },
      { name: "My Role", allow: [], deny: ["ban"] },
    ];
    state.guilds = [guild];
    const common = serializeCommonToml(model, state);
    expect(common).toContain("    [guilds.slashCommandPermissions.Admins]");
    expect(common).toContain('    [guilds.slashCommandPermissions."My Role"]');
    expect(common).toContain('    allow = ["*"]');
    expect(common).toContain('    deny = ["ban"]');
  });

  it("serializes multiple guilds and none at all", () => {
    const state = defaultConfigState(model);
    state.guilds = [defaultGuildState(model), defaultGuildState(model)];
    const two = serializeCommonToml(model, state);
    expect(two.match(/^\[\[guilds\]\]$/gm)).toHaveLength(2);

    state.guilds = [];
    const none = serializeCommonToml(model, state);
    expect(none).not.toContain("[[guilds]]");
    expect(none).toContain("[logsConfig]");
  });
});
