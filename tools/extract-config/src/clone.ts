import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const MOD_REPO_URL = "https://github.com/denisnumb/discord-chat-mod";

/**
 * Read-only shallow clone of the PUBLIC mod repo at a tag/branch. No auth, token,
 * or granted access is used or needed (PLAN.md §7.3).
 */
export function shallowCloneMod(modRef: string): string {
  const dir = mkdtempSync(join(tmpdir(), "dcm-config-"));
  execFileSync(
    "git",
    [
      "clone",
      "--depth",
      "1",
      "--branch",
      modRef,
      "--single-branch",
      MOD_REPO_URL,
      dir,
    ],
    { stdio: "inherit" },
  );
  return dir;
}

export function removeClone(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}
