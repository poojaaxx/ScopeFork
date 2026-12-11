// Groq rejects nested anyOf-only variants produced by nullable Zod unions.
// Flatten (A OR B) OR null into A OR B OR null without changing constraints.
export function flattenSchemaUnions(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(flattenSchemaUnions);
  if (typeof value !== 'object' || value === null) return value;
  const result: Record<string, unknown> = Object.fromEntries(Object.entries(value).map(([key, child]) => [key, flattenSchemaUnions(child)]));
  if (Array.isArray(result.anyOf)) result.anyOf = result.anyOf.flatMap(variant =>
    typeof variant === 'object' && variant !== null && Object.keys(variant).length === 1 && Array.isArray(variant.anyOf) ? variant.anyOf : [variant]);
  return result;
}
