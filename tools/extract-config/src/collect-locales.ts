import { readdirSync } from "node:fs";

/**
 * The mod's data/minecraft_locales/*.json filenames are the valid `modLocale`
 * codes. "en_us" ships built into Minecraft rather than as a locale file (the
 * mod only downloads a locale when modLocale != "en_us"), so it is added
 * explicitly; it is also the config default. Returns a sorted, deduplicated
 * enum.
 */
export function collectLocales(localesDir: string): string[] {
  const fromFiles = readdirSync(localesDir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(/\.json$/, ""));
  return [...new Set([...fromFiles, "en_us"])].sort();
}
