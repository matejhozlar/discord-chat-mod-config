import { describe, expect, it } from "vitest";

import { defaultConfigState, defaultGuildState } from "@/lib/config-state";
import { createConfigReducer } from "@/lib/use-config-store";
import { testModel } from "./test-model";

const model = testModel();
const reducer = createConfigReducer(model);

describe("defaultConfigState", () => {
  it("initializes every leaf from the schema defaults", () => {
    const state = defaultConfigState(model);
    expect(state.version).toBe("2.7.0");
    expect(Object.keys(state.common)).toHaveLength(71);
    expect(Object.keys(state.client)).toHaveLength(2);
    expect(state.common["discordBotToken"]).toBe("");
    expect(state.common["utcOffsetHours"]).toBe(0);
    expect(state.common["mentionBots"]).toBe(true);
    expect(state.common["logsConfig.commandLogIgnoredCommands"]).toEqual([]);
    expect(state.client["maxChatHistory"]).toBe(500);
  });

  it("seeds one guild with the ExampleRole, matching the mod's default file", () => {
    const state = defaultConfigState(model);
    expect(state.guilds).toHaveLength(1);
    expect(state.guilds[0]?.roles).toEqual([
      { name: "ExampleRole", allow: [], deny: [] },
    ]);
    expect(state.guilds[0]?.values["guildId"]).toBe("");
    expect(state.guilds[0]?.values["slashCommandPermissions.mode"]).toBe(
      "merge",
    );
    expect(state.guilds[0]?.values["channelOverrides.duplicateMessages"]).toBe(
      false,
    );
  });

  it("clones array defaults so states never share references", () => {
    const first = defaultConfigState(model);
    (first.common["logsConfig.commandLogIgnoredCommands"] as string[]).push(
      "mutated",
    );
    const second = defaultConfigState(model);
    expect(second.common["logsConfig.commandLogIgnoredCommands"]).toEqual([]);
  });

  it("omits the ExampleRole for newly added guilds", () => {
    expect(defaultGuildState(model).roles).toEqual([]);
  });
});

describe("config reducer", () => {
  it("sets leaf values immutably", () => {
    const state = defaultConfigState(model);
    const next = reducer(state, {
      type: "set-leaf",
      file: "common",
      path: "utcOffsetHours",
      value: 5,
    });
    expect(next.common["utcOffsetHours"]).toBe(5);
    expect(state.common["utcOffsetHours"]).toBe(0);
    expect(next.client).toBe(state.client);
  });

  it("returns the same reference when the value is unchanged", () => {
    const state = defaultConfigState(model);
    const next = reducer(state, {
      type: "set-leaf",
      file: "common",
      path: "utcOffsetHours",
      value: 0,
    });
    expect(next).toBe(state);
  });

  it("resets only the requested section", () => {
    let state = defaultConfigState(model);
    state = reducer(state, {
      type: "set-leaf",
      file: "common",
      path: "logsConfig.commandLogEnabled",
      value: true,
    });
    state = reducer(state, {
      type: "set-leaf",
      file: "common",
      path: "utcOffsetHours",
      value: 5,
    });
    const next = reducer(state, { type: "reset-section", sectionId: "logs" });
    expect(next.common["logsConfig.commandLogEnabled"]).toBe(false);
    expect(next.common["utcOffsetHours"]).toBe(5);
  });

  it("resets everything on reset-all", () => {
    let state = defaultConfigState(model);
    state = reducer(state, {
      type: "set-leaf",
      file: "client",
      path: "maxChatHistory",
      value: 42,
    });
    const next = reducer(state, { type: "reset-all" });
    expect(next.client["maxChatHistory"]).toBe(500);
  });
});
