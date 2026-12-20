export function reorder<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex < 0 || fromIndex >= list.length) {
    return [...list];
  }

  const clampedToIndex = Math.min(Math.max(toIndex, 0), list.length - 1);

  const result = [...list];
  const [moved] = result.splice(fromIndex, 1);
  result.splice(clampedToIndex, 0, moved);
  return result;
}
