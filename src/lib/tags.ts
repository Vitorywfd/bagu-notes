export function normalizeTags(input: string | string[] | undefined | null): string[] {
  if (!input) return [];
  const rawList = Array.isArray(input)
    ? input
    : input.split(/[\s,，;；/]+/);

  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of rawList) {
    const cleaned = String(item).trim().replace(/^#+/, "").trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
    if (result.length >= 12) break;
  }

  return result;
}

export function formatTagsInput(tags?: string[]): string {
  return normalizeTags(tags).join(", ");
}
