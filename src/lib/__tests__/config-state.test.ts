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

describe("guild array reducer", () => {
  it("adds a default guild without the ExampleRole", () => {
    const state = defaultConfigState(model);
    const next = reducer(state, { type: "add-guild" });
    expect(next.guilds).toHaveLength(2);
    expect(next.guilds[1]?.roles).toEqual([]);
    expect(next.guilds[1]?.values["slashCommandPermissions.mode"]).toBe(
      "merge",
    );
    expect(state.guilds).toHaveLength(1);
  });

  it("removes a guild by index", () => {
    let state = defaultConfigState(model);
    state = reducer(state, { type: "add-guild" });
    state = reducer(state, {
      type: "set-guild-leaf",
      index: 1,
      path: "guildId",
      value: "222",
    });
    const next = reducer(state, { type: "remove-guild", index: 0 });
    expect(next.guilds).toHaveLength(1);
    expect(next.guilds[0]?.values["guildId"]).toBe("222");
  });

  it("reorders guilds and ignores out-of-range moves", () => {
    let state = defaultConfigState(model);
    state = reducer(state, { type: "add-guild" });
    state = reducer(state, { type: "add-guild" });
    for (const [index, id] of ["a", "b", "c"].entries()) {
      state = reducer(state, {
        type: "set-guild-leaf",
        index,
        path: "guildId",
        value: id,
      });
    }
    const moved = reducer(state, { type: "move-guild", from: 2, to: 0 });
    expect(moved.guilds.map((guild) => guild.values["guildId"])).toEqual([
      "c",
      "a",
      "b",
    ]);
    expect(reducer(state, { type: "move-guild", from: 0, to: 3 })).toBe(state);
    expect(reducer(state, { type: "move-guild", from: 1, to: 1 })).toBe(state);
  });

  it("duplicates a guild as a deep copy", () => {
    let state = defaultConfigState(model);
    state = reducer(state, {
      type: "set-guild-leaf",
      index: 0,
      path: "slashCommandPermissions.allow",
      value: ["tp"],
    });
    state = reducer(state, { type: "duplicate-guild", index: 0 });
    expect(state.guilds).toHaveLength(2);
    expect(state.guilds[1]?.values["slashCommandPermissions.allow"]).toEqual([
      "tp",
    ]);
    expect(state.guilds[1]?.roles).toEqual(state.guilds[0]?.roles);

    const renamed = reducer(state, {
      type: "update-role",
      guildIndex: 1,
      roleIndex: 0,
      role: { name: "Renamed", allow: ["ban"] },
    });
    expect(renamed.guilds[1]?.roles[0]).toEqual({
      name: "Renamed",
      allow: ["ban"],
      deny: [],
    });
    expect(renamed.guilds[0]?.roles[0]?.name).toBe("ExampleRole");
    expect(renamed.guilds[0]?.roles[0]?.allow).toEqual([]);
  });

  it("sets guild leaves immutably and keeps identity on no-op", () => {
    const state = defaultConfigState(model);
    const next = reducer(state, {
      type: "set-guild-leaf",
      index: 0,
      path: "channelOverrides.deathsChannelId",
      value: "-1",
    });
    expect(next.guilds[0]?.values["channelOverrides.deathsChannelId"]).toBe(
      "-1",
    );
    expect(state.guilds[0]?.values["channelOverrides.deathsChannelId"]).toBe(
      "",
    );
    expect(
      reducer(state, {
        type: "set-guild-leaf",
        index: 0,
        path: "guildId",
        value: "",
      }),
    ).toBe(state);
    expect(
      reducer(state, {
        type: "set-guild-leaf",
        index: 5,
        path: "guildId",
        value: "x",
      }),
    ).toBe(state);
  });

  it("adds, updates, and removes roles", () => {
    let state = defaultConfigState(model);
    state = reducer(state, { type: "add-role", guildIndex: 0 });
    expect(state.guilds[0]?.roles).toHaveLength(2);
    expect(state.guilds[0]?.roles[1]).toEqual({
      name: "",
      allow: [],
      deny: [],
    });

    state = reducer(state, {
      type: "update-role",
      guildIndex: 0,
      roleIndex: 1,
      role: { name: "Mods", deny: ["stop"] },
    });
    expect(state.guilds[0]?.roles[1]).toEqual({
      name: "Mods",
      allow: [],
      deny: ["stop"],
    });

    state = reducer(state, {
      type: "remove-role",
      guildIndex: 0,
      roleIndex: 0,
    });
    expect(state.guilds[0]?.roles).toEqual([
      { name: "Mods", allow: [], deny: ["stop"] },
    ]);
  });
});
