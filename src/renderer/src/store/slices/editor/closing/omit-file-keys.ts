export function omitFileKeys<T>(
  record: Record<string, T>,
  keysToOmit: ReadonlySet<string>
): Record<string, T> {
  let copy: Record<string, T> | null = null
  for (const id of keysToOmit) {
    if (id in record) {
      copy ??= { ...record }
      delete copy[id]
    }
  }
  return copy ?? record
}
