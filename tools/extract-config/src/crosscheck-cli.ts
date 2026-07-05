import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { compareGolden, checkBranchDrift } from "./crosscheck.ts";
import { emitClientToml, emitCommonToml } from "./serialize-toml.ts";
import { MINECRAFT_BRANCHES } from "./load-sources.ts";
import { type BaseSchema } from "./types.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

const MOD_BASE = "common/src/main/java/com/denisnumb/discord_chat_mod";
const CONFIG_RELPATHS = [
  `${MOD_BASE}/config/ConfigDefaults.java`,
  `${MOD_BASE}/config/ConfigComments.java`,
  `${MOD_BASE}/config/ConfigManager.java`,
  `${MOD_BASE}/config/configs/CommonConfig.java`,
  `${MOD_BASE}/config/configs/LogsConfig.java`,
  `${MOD_BASE}/config/configs/WebhookModeConfig.java`,
  `${MOD_BASE}/config/configs/DiscordProxyConfig.java`,
  `${MOD_BASE}/config/configs/MinecraftChatStyleConfig.java`,
  `${MOD_BASE}/config/configs/DiscordChatStyleConfig.java`,
  `${MOD_BASE}/config/configs/DiscordGuildsConfig.java`,
  `${MOD_BASE}/config/configs/ClientConfig.java`,
  `${MOD_BASE}/discord/model/ChannelCategory.java`,
];

function gitShow(modDir: string, ref: string, relpath: string): string {
  for (const candidate of [ref, `origin/${ref}`]) {
    try {
      return execFileSync(
        "git",
        ["-C", modDir, "show", `${candidate}:${relpath}`],
        {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        },
      );
    } catch {
      // try the next ref form
    }
  }
  throw new Error(`cannot read ${relpath} at ${ref} (or origin/${ref})`);
}

function checkGolden(version: string): boolean {
  const schema = JSON.parse(
    readFileSync(join(REPO_ROOT, "src/data/schema", `${version}.json`), "utf8"),
  ) as BaseSchema;
  const fixturesDir = join(REPO_ROOT, "tools/fixtures", version);
  const checks = [
    compareGolden(
      "common",
      emitCommonToml(schema),
      readFileSync(join(fixturesDir, schema.files.common.fileName), "utf8"),
    ),
    compareGolden(
      "client",
      emitClientToml(schema),
      readFileSync(join(fixturesDir, schema.files.client.fileName), "utf8"),
    ),
  ];
  let ok = true;
  for (const check of checks) {
    if (!check.ok) {
      ok = false;
      process.stderr.write(`${check.message}\n`);
    }
  }
  if (ok)
    process.stdout.write("golden TOML: OK (matches committed fixtures)\n");
  return ok;
}

function checkBranches(modDir: string): boolean {
  const trees = new Map<string, Map<string, string>>();
  for (const branch of MINECRAFT_BRANCHES) {
    const files = new Map<string, string>();
    for (const relpath of CONFIG_RELPATHS) {
      files.set(relpath, gitShow(modDir, branch, relpath));
    }
    trees.set(branch, files);
  }
  const { ok, hashes } = checkBranchDrift(trees);
  for (const [branch, hash] of Object.entries(hashes)) {
    process.stdout.write(`  ${branch}: ${hash.slice(0, 16)}\n`);
  }
  if (ok) {
    process.stdout.write(
      "cross-branch config: OK (identical across all branches)\n",
    );
  } else {
    process.stderr.write(
      "cross-branch DRIFT: branches no longer share one config\n",
    );
  }
  return ok;
}

function main(): void {
  const argv = process.argv.slice(2);
  let version = "2.7.0";
  let modDir: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--version") version = argv[++i] ?? version;
    else if (argv[i] === "--mod-dir") modDir = argv[++i];
    else throw new Error(`unknown argument: ${argv[i]}`);
  }

  let ok = checkGolden(version);
  if (modDir) ok = checkBranches(modDir) && ok;
  else process.stdout.write("cross-branch check skipped (no --mod-dir)\n");

  if (!ok) process.exitCode = 1;
}

main();
