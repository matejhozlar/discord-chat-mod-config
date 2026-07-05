import { useMemo, useReducer } from "react";

import type { ConfigFileId, ConfigModel } from "@/lib/model-types";
import {
  type ConfigState,
  type LeafValue,
  defaultConfigState,
  defaultGuildState,
} from "@/lib/config-state";

export type ConfigAction =
  | { type: "set-leaf"; file: ConfigFileId; path: string; value: LeafValue }
  | { type: "reset-section"; sectionId: string }
  | { type: "reset-all" }
  | { type: "replace"; state: ConfigState };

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
}

export interface ConfigStore {
  state: ConfigState;
  actions: ConfigStoreActions;
}

export function useConfigStore(model: ConfigModel): ConfigStore {
  const reducer = useMemo(() => createConfigReducer(model), [model]);
  const [state, dispatch] = useReducer(reducer, model, defaultConfigState);

  const actions = useMemo<ConfigStoreActions>(
    () => ({
      setLeaf: (file, path, value): void =>
        dispatch({ type: "set-leaf", file, path, value }),
      resetSection: (sectionId): void =>
        dispatch({ type: "reset-section", sectionId }),
      resetAll: (): void => dispatch({ type: "reset-all" }),
      replace: (state): void => dispatch({ type: "replace", state }),
    }),
    [],
  );

  return { state, actions };
}
