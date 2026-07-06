import { useMemo, useReducer } from "react";

import type { ConfigFileId, ConfigModel } from "@/lib/model-types";
import {
  type ConfigState,
  type GuildState,
  type LeafValue,
  type RolePermsState,
  cloneGuildState,
  defaultConfigState,
  defaultGuildState,
} from "@/lib/config-state";

export type ConfigAction =
  | { type: "set-leaf"; file: ConfigFileId; path: string; value: LeafValue }
  | { type: "reset-section"; sectionId: string }
  | { type: "reset-all" }
  | { type: "replace"; state: ConfigState }
  | { type: "add-guild" }
  | { type: "duplicate-guild"; index: number }
  | { type: "remove-guild"; index: number }
  | { type: "move-guild"; from: number; to: number }
  | { type: "set-guild-leaf"; index: number; path: string; value: LeafValue }
  | { type: "add-role"; guildIndex: number }
  | {
      type: "update-role";
      guildIndex: number;
      roleIndex: number;
      role: Partial<RolePermsState>;
    }
  | { type: "remove-role"; guildIndex: number; roleIndex: number };

function withGuild(
  state: ConfigState,
  index: number,
  update: (guild: GuildState) => GuildState,
): ConfigState {
  const guild = state.guilds[index];
  if (!guild) return state;
  const updated = update(guild);
  if (updated === guild) return state;
  const guilds = [...state.guilds];
  guilds[index] = updated;
  return { ...state, guilds };
}

export function createConfigReducer(
  model: ConfigModel,
): (state: ConfigState, action: ConfigAction) => ConfigState {
  return (state, action) => {
    switch (action.type) {
      case "set-leaf": {
        const file = action.file;
        if (state[file][action.path] === action.value) return state;
        return {
          ...state,
          [file]: { ...state[file], [action.path]: action.value },
        };
      }
      case "reset-section": {
        const section = model.sections.find((s) => s.id === action.sectionId);
        if (!section) return state;
        const defaults = defaultConfigState(model);
        const next: ConfigState = { ...state };
        if (section.nodes.some((node) => node.type === "array<table>")) {
          next.guilds = [defaultGuildState(model, { withExampleRole: true })];
        }
        const file = section.file;
        const values = { ...state[file] };
        for (const node of section.nodes) {
          const defaultValue = defaults[file][node.path];
          if (defaultValue !== undefined) values[node.path] = defaultValue;
        }
        next[file] = values;
        return next;
      }
      case "reset-all":
        return defaultConfigState(model);
      case "replace":
        // Phase 4 import lands here (TOML/JSON/share-link rehydration).
        return action.state;
      case "add-guild":
        return {
          ...state,
          guilds: [...state.guilds, defaultGuildState(model)],
        };
      case "duplicate-guild": {
        const guild = state.guilds[action.index];
        if (!guild) return state;
        const guilds = [...state.guilds];
        guilds.splice(action.index + 1, 0, cloneGuildState(guild));
        return { ...state, guilds };
      }
      case "remove-guild":
        return {
          ...state,
          guilds: state.guilds.filter((_, index) => index !== action.index),
        };
      case "move-guild": {
        const { from, to } = action;
        if (
          from === to ||
          from < 0 ||
          to < 0 ||
          from >= state.guilds.length ||
          to >= state.guilds.length
        ) {
          return state;
        }
        const guilds = [...state.guilds];
        const [moved] = guilds.splice(from, 1);
        if (!moved) return state;
        guilds.splice(to, 0, moved);
        return { ...state, guilds };
      }
      case "set-guild-leaf":
        return withGuild(state, action.index, (guild) =>
          guild.values[action.path] === action.value
            ? guild
            : {
                ...guild,
                values: { ...guild.values, [action.path]: action.value },
              },
        );
      case "add-role":
        return withGuild(state, action.guildIndex, (guild) => ({
          ...guild,
          roles: [...guild.roles, { name: "", allow: [], deny: [] }],
        }));
      case "update-role":
        return withGuild(state, action.guildIndex, (guild) => {
          const role = guild.roles[action.roleIndex];
          if (!role) return guild;
          const roles = [...guild.roles];
          roles[action.roleIndex] = { ...role, ...action.role };
          return { ...guild, roles };
        });
      case "remove-role":
        return withGuild(state, action.guildIndex, (guild) => ({
          ...guild,
          roles: guild.roles.filter((_, index) => index !== action.roleIndex),
        }));
      default:
        return state;
    }
  };
}

export interface ConfigStoreActions {
  setLeaf: (file: ConfigFileId, path: string, value: LeafValue) => void;
  resetSection: (sectionId: string) => void;
  resetAll: () => void;
  replace: (state: ConfigState) => void;
  addGuild: () => void;
  duplicateGuild: (index: number) => void;
  removeGuild: (index: number) => void;
  moveGuild: (from: number, to: number) => void;
  setGuildLeaf: (index: number, path: string, value: LeafValue) => void;
  addRole: (guildIndex: number) => void;
  updateRole: (
    guildIndex: number,
    roleIndex: number,
    role: Partial<RolePermsState>,
  ) => void;
  removeRole: (guildIndex: number, roleIndex: number) => void;
}

export interface ConfigStore {
  state: ConfigState;
  actions: ConfigStoreActions;
}

export function useConfigStore(
  model: ConfigModel,
  initialState?: ConfigState,
): ConfigStore {
  const reducer = useMemo(() => createConfigReducer(model), [model]);
  const [state, dispatch] = useReducer(
    reducer,
    model,
    (m) => initialState ?? defaultConfigState(m),
  );

  const actions = useMemo<ConfigStoreActions>(
    () => ({
      setLeaf: (file, path, value): void =>
        dispatch({ type: "set-leaf", file, path, value }),
      resetSection: (sectionId): void =>
        dispatch({ type: "reset-section", sectionId }),
      resetAll: (): void => dispatch({ type: "reset-all" }),
      replace: (state): void => dispatch({ type: "replace", state }),
      addGuild: (): void => dispatch({ type: "add-guild" }),
      duplicateGuild: (index): void =>
        dispatch({ type: "duplicate-guild", index }),
      removeGuild: (index): void => dispatch({ type: "remove-guild", index }),
      moveGuild: (from, to): void => dispatch({ type: "move-guild", from, to }),
      setGuildLeaf: (index, path, value): void =>
        dispatch({ type: "set-guild-leaf", index, path, value }),
      addRole: (guildIndex): void => dispatch({ type: "add-role", guildIndex }),
      updateRole: (guildIndex, roleIndex, role): void =>
        dispatch({ type: "update-role", guildIndex, roleIndex, role }),
      removeRole: (guildIndex, roleIndex): void =>
        dispatch({ type: "remove-role", guildIndex, roleIndex }),
    }),
    [],
  );

  return { state, actions };
}
