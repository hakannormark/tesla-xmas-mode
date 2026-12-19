export function sidewalkTags(tags: Record<string, string | undefined>) {
  const both = tags['sidewalk:both'] ?? tags.sidewalk;
  function side(key: string) {
    const value = tags['sidewalk:' + key] ?? both;
    if (!value) return undefined;
    return value === 'yes' || value === 'both' || value === key;
  }
  return { left: side('left'), right: side('right') };
}
