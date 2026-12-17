export function parseElmaOnlineLevelId(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function parseElmaOnlineLevelReference(value: string): number | null {
  const reference = value.trim();
  const id = parseElmaOnlineLevelId(reference);
  if (id !== null) return id;

  try {
    const url = new URL(
      reference.startsWith("elma.online/") ? `https://${reference}` : reference,
    );
    if (
      (url.protocol !== "https:" && url.protocol !== "http:") ||
      (url.hostname !== "elma.online" && url.hostname !== "www.elma.online")
    )
      return null;
    const match = /^\/levels\/(\d+)\/?$/.exec(url.pathname);
    return match ? parseElmaOnlineLevelId(match[1]) : null;
  } catch {
    return null;
  }
}

export function getElmaOnlineLevelDownloadUrl(id: number) {
  return `https://api.elma.online/dl/level/${id}`;
}
