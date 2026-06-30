import { createHash } from "node:crypto";

/**
 * Normalize a config Java source for cross-branch comparison. Per PLAN.md §1 the
 * six Minecraft branches differ only in trailing whitespace and redundant/unused
 * import lines, so both are normalized away; any remaining difference is a real
 * config divergence the guard must catch.
 */
export function normalizeConfigSource(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""))
    .filter((line) => !/^\s*import\s+.*;$/.test(line))
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/** Content-hash a config file tree (path -> source) after normalization. */
export function hashConfigTree(files: Map<string, string>): string {
  const hash = createHash("sha256");
  for (const path of [...files.keys()].sort()) {
    hash.update(path);
    hash.update("\0");
    hash.update(normalizeConfigSource(files.get(path) ?? ""));
    hash.update("\0");
  }
  return hash.digest("hex");
}

export interface BranchDriftResult {
  ok: boolean;
  hashes: Record<string, string>;
}

/**
 * Assert every branch's config tree hashes identically. Returns the per-branch
 * hashes; `ok` is false when they diverge (the "one schema per mod version"
 * assumption broke).
 */
export function checkBranchDrift(
  trees: Map<string, Map<string, string>>,
): BranchDriftResult {
  const hashes: Record<string, string> = {};
  for (const [branch, files] of trees) {
    hashes[branch] = hashConfigTree(files);
  }
  const distinct = new Set(Object.values(hashes));
  return { ok: distinct.size <= 1, hashes };
}

export interface GoldenDiff {
  ok: boolean;
  message?: string;
}

/** Compare an emitted artifact to its committed golden; report the first diff. */
export function compareGolden(
  label: string,
  actual: string,
  expected: string,
): GoldenDiff {
  if (actual === expected) return { ok: true };
  const a = actual.split("\n");
  const b = expected.split("\n");
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i += 1) {
    if (a[i] !== b[i]) {
      return {
        ok: false,
        message:
          `${label}: golden drift at line ${i + 1}\n` +
          `  emitted:  ${JSON.stringify(a[i])}\n` +
          `  expected: ${JSON.stringify(b[i])}`,
      };
    }
  }
  return { ok: false, message: `${label}: golden length mismatch` };
}
