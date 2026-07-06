/**
 * Mirrors DiscordChatStyleConfig.validateJsonValue: blank falls back to the
 * mod's default (valid), otherwise the value must parse as a JSON object
 * containing one of the required keys ("content" or "embed"). Shared by the
 * zod builder and the json-style widget so both report identical issues.
 */
export function jsonStyleIssues(
  value: string,
  requiredKeys: string[],
): string[] {
  if (value.trim() === "") return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return ["Must be valid JSON"];
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return ["Must be a JSON object"];
  }
  if (!requiredKeys.some((key) => key in parsed)) {
    const keyList = requiredKeys.map((key) => `"${key}"`).join(" or ");
    return [`Must contain a ${keyList} key`];
  }
  return [];
}

export const JSON_STYLE_DEFAULT_KEYS = ["content", "embed"];
