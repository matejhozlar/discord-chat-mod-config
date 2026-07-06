import { describe, expect, it } from "vitest";

import {
  defaultConfigState,
  defaultGuildState,
  type ConfigState,
} from "@/lib/config-state";
import { buildZodSchemas, validateLeaves } from "@/lib/build-zod";
import {
  evaluateCompleteness,
  type CompletenessFinding,
} from "@/lib/completeness";
import { testModel } from "./test-model";

const model = testModel();
const schemas = buildZodSchemas(model);

function evaluate(state: ConfigState): CompletenessFinding[] {
  return evaluateCompleteness(model, state, validateLeaves(schemas, state));
}

function readyState(): ConfigState {
  const state = defaultConfigState(model);
  state.common["discordBotToken"] = "token";
  const guild = state.guilds[0]!;
  guild.values["guildId"] = "111";
  guild.values["defaultChannelId"] = "222";
  return state;
}

describe("required-to-run findings", () => {
  it("flags the empty bot token, guild id, and default channel by default", () => {
    const findings = evaluate(defaultConfigState(model));
    const required = findings.filter((f) => f.level === "required");
    expect(required.map((f) => f.path)).toEqual(
      expect.arrayContaining([
        "discordBotToken",
        "guildId",
        "defaultChannelId",
      ]),
    );
    expect(required[0]?.path).toBe("discordBotToken");
  });

  it("reports nothing required once token, guild, and channel are set", () => {
    const findings = evaluate(readyState());
    expect(findings.filter((f) => f.level === "required")).toEqual([]);
  });

  it("flags zero guilds as required", () => {
    const state = readyState();
    state.guilds = [];
    const findings = evaluate(state);
    expect(
      findings.some((f) => f.level === "required" && f.path === "guilds"),
    ).toBe(true);
  });

  it("accepts a channel override in place of the default channel", () => {
    const state = readyState();
    const guild = state.guilds[0]!;
    guild.values["defaultChannelId"] = "";
    guild.values["channelOverrides.deathsChannelId"] = "333";
    expect(evaluate(state).filter((f) => f.level === "required")).toEqual([]);
  });

  it("does not count a disabled category as a channel override", () => {
    const state = readyState();
    const guild = state.guilds[0]!;
    guild.values["defaultChannelId"] = "";
    guild.values["channelOverrides.deathsChannelId"] = "-1";
    expect(
      evaluate(state).some(
        (f) => f.level === "required" && f.path === "defaultChannelId",
      ),
    ).toBe(true);
  });

  it("flags every guild missing its id", () => {
    const state = readyState();
    state.guilds.push(defaultGuildState(model));
    const findings = evaluate(state);
    expect(
      findings.filter((f) => f.level === "required" && f.path === "guildId"),
    ).toHaveLength(1);
    expect(findings.find((f) => f.path === "guildId")?.guildIndex).toBe(1);
  });
});

describe("conditional findings", () => {
  it("wants a server logs channel when log forwarding is on", () => {
    const state = readyState();
    state.common["logsConfig.serverLogsToDiscordEnabled"] = true;
    const findings = evaluate(state);
    expect(
      findings.some(
        (f) => f.level === "conditional" && f.path === "serverLogsChannelId",
      ),
    ).toBe(true);

    state.guilds[0]!.values["serverLogsChannelId"] = "444";
    expect(evaluate(state).some((f) => f.path === "serverLogsChannelId")).toBe(
      false,
    );
  });

  it("wants proxy port and password once a proxy hostname is set", () => {
    const state = readyState();
    state.common["discordProxyConfig.proxyHostname"] = "proxy.local";
    state.common["discordProxyConfig.proxyPort"] = 0;
    const findings = evaluate(state);
    const conditional = findings.filter((f) => f.level === "conditional");
    expect(conditional.map((f) => f.path)).toEqual(
      expect.arrayContaining([
        "discordProxyConfig.proxyPort",
        "discordProxyConfig.proxyPassword",
      ]),
    );
  });

  it("stays quiet while the proxy feature is off", () => {
    const findings = evaluate(readyState());
    expect(findings.filter((f) => f.level === "conditional")).toEqual([]);
  });
});

describe("suggestions", () => {
  it("nudges a review of webhook settings when webhook mode is on", () => {
    const state = readyState();
    state.common["webhookModeConfig.enableWebhookMode"] = true;
    expect(
      evaluate(state).some(
        (f) =>
          f.level === "suggestion" &&
          f.path === "webhookModeConfig.enableWebhookMode",
      ),
    ).toBe(true);
  });

  it("surfaces zod issues as suggestions (mod will clamp or reset)", () => {
    const state = readyState();
    state.common["minecraftChatStyle.minecraftChatLinkColor"] = "not-a-color";
    state.common["discordChatStyle.discordPlayerMessageStyle"] = "{broken";
    const findings = evaluate(state);
    const suggestions = findings.filter((f) => f.level === "suggestion");
    expect(
      suggestions.some(
        (f) => f.path === "minecraftChatStyle.minecraftChatLinkColor",
      ),
    ).toBe(true);
    expect(
      suggestions.some(
        (f) => f.path === "discordChatStyle.discordPlayerMessageStyle",
      ),
    ).toBe(true);
  });

  it("orders findings required first, then conditional, then suggestions", () => {
    const state = defaultConfigState(model);
    state.common["logsConfig.serverLogsToDiscordEnabled"] = true;
    state.common["webhookModeConfig.enableWebhookMode"] = true;
    const findings = evaluate(state);
    const levels = findings.map((f) => f.level);
    const firstConditional = levels.indexOf("conditional");
    const firstSuggestion = levels.indexOf("suggestion");
    expect(levels[0]).toBe("required");
    expect(firstConditional).toBeGreaterThan(levels.lastIndexOf("required"));
    expect(firstSuggestion).toBeGreaterThan(levels.lastIndexOf("conditional"));
  });
});
