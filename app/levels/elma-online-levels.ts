export function parseElmaOnlineLevelId(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function getElmaOnlineLevelDownloadUrl(id: number) {
  return `https://api.elma.online/dl/level/${id}`;
}
