import { readdirSync } from "node:fs";

/**
 * The mod's data/minecraft_locales/*.json filenames are the valid `modLocale`
 * codes. Returns them sorted for a stable enum.
 */
export function collectLocales(localesDir: string): string[] {
  return readdirSync(localesDir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""))
    .sort();
}
