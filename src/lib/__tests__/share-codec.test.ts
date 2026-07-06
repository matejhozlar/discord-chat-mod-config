import { describe, expect, it } from "vitest";

import {
  defaultConfigState,
  defaultGuildState,
  type ConfigState,
} from "@/lib/config-state";
import {
  ShareDecodeError,
  applyShareDiff,
  buildShareUrl,
  decodeSharePayload,
  encodeSharePayload,
  encodeShareState,
  sharePayloadFromHash,
} from "@/lib/share-codec";
import { testModel } from "./test-model";

const model = testModel();

function decodeToState(encoded: string): {
  state: ConfigState;
  warnings: string[];
  version: string;
} {
  const payload = decodeSharePayload(encoded);
  const applied = applyShareDiff(model, payload.d);
  return { ...applied, version: payload.v };
}

function sharedState(): ConfigState {
  const state = defaultConfigState(model);
  state.common["modLocale"] = "de_de";
  state.common["utcOffsetHours"] = -5;
  state.common["logsConfig.commandLogIgnoredCommands"] = ["msg"];
  state.client["maxChatHistory"] = 100;
  const guild = defaultGuildState(model);
  guild.values["guildId"] = "123456789012345678";
  guild.values["channelOverrides.deathsChannelId"] = "-1";
  guild.roles = [{ name: "Mods", allow: ["kick"], deny: ["stop"] }];
  state.guilds = [guild, defaultGuildState(model)];
  return state;
}

describe("share codec round-trip", () => {
  it("encodes the default state as an empty diff and restores it", () => {
    const defaults = defaultConfigState(model);
    const encoded = encodeShareState(model, defaults);
    const payload = decodeSharePayload(encoded);
    expect(payload.d).toEqual({});
    expect(decodeToState(encoded).state).toEqual(defaults);
    expect(encoded.length).toBeLessThan(60);
  });

  it("round-trips an edited state exactly", () => {
    const state = sharedState();
    const encoded = encodeShareState(model, state);
    const decoded = decodeToState(encoded);
    expect(decoded.state).toEqual(state);
    expect(decoded.warnings).toEqual([]);
  });

  it("round-trips zero guilds (distinct from default guilds)", () => {
    const state = defaultConfigState(model);
    state.guilds = [];
    const decoded = decodeToState(encodeShareState(model, state));
    expect(decoded.state.guilds).toEqual([]);
  });

  it("emits URL-safe payloads", () => {
    const encoded = encodeShareState(model, sharedState());
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("embeds the config version", () => {
    const encoded = encodeShareState(model, sharedState());
    expect(decodeSharePayload(encoded).v).toBe(model.version);
    expect(buildShareUrl("https://example.com", encoded, model.version)).toBe(
      `https://example.com/v/${model.version}#c=${encoded}`,
    );
  });
});

describe("secret exclusion", () => {
  function secretState(): ConfigState {
    const state = defaultConfigState(model);
    state.common["discordBotToken"] = "super-secret-token";
    state.common["discordProxyConfig.proxyPassword"] = "hunter2";
    state.common["modLocale"] = "fr_fr";
    return state;
  }

  it("leaves secrets out of the payload by default", () => {
    const encoded = encodeShareState(model, secretState());
    const payload = decodeSharePayload(encoded);
    expect(payload.d.common?.["discordBotToken"]).toBeUndefined();
    expect(
      payload.d.common?.["discordProxyConfig.proxyPassword"],
    ).toBeUndefined();
    expect(payload.d.common?.["modLocale"]).toBe("fr_fr");
    const decoded = decodeToState(encoded);
    expect(decoded.state.common["discordBotToken"]).toBe("");
    expect(decoded.state.common["discordProxyConfig.proxyPassword"]).toBe("");
  });

  it("includes secrets only on explicit opt-in", () => {
    const encoded = encodeShareState(model, secretState(), {
      includeSecrets: true,
    });
    const decoded = decodeToState(encoded);
    expect(decoded.state.common["discordBotToken"]).toBe("super-secret-token");
    expect(decoded.state.common["discordProxyConfig.proxyPassword"]).toBe(
      "hunter2",
    );
  });
});

describe("robustness across schema changes", () => {
  it("drops unknown diff paths with a warning instead of failing", () => {
    const encoded = encodeSharePayload({
      v: model.version,
      d: {
        common: { removedOption: "x", modLocale: "de_de" },
        guilds: [{ values: { alsoRemoved: "y" } }],
      },
    });
    const payload = decodeSharePayload(encoded);
    const applied = applyShareDiff(model, payload.d);
    expect(applied.state.common["modLocale"]).toBe("de_de");
    expect(applied.state.common["removedOption"]).toBeUndefined();
    expect(applied.warnings).toHaveLength(2);
  });

  it("drops type-mismatched diff values", () => {
    const applied = applyShareDiff(model, {
      common: { utcOffsetHours: "not a number" },
    });
    expect(applied.state.common["utcOffsetHours"]).toBe(0);
    expect(applied.warnings).toHaveLength(1);
  });

  it("rejects malformed payloads with a ShareDecodeError", () => {
    expect(() => decodeSharePayload("!!!not-base64url!!!")).toThrow(
      ShareDecodeError,
    );
    expect(() => decodeSharePayload("AAAA")).toThrow(ShareDecodeError);
  });
});

describe("hash helpers", () => {
  it("extracts the payload from a location hash", () => {
    expect(sharePayloadFromHash("#c=abc123")).toBe("abc123");
    expect(sharePayloadFromHash("#c=")).toBeNull();
    expect(sharePayloadFromHash("#other=1")).toBeNull();
    expect(sharePayloadFromHash("")).toBeNull();
  });
});
