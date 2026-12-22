export const MATERIALS_BUCKET = 'marketing-materials';
export const LINK_SECONDS = 60;

/** The file's place inside private storage, also for links saved before the storage became private. */
export function storagePath(saved: string | null | undefined): string | null {
  const value = (saved ?? '').trim();
  if (!value) return null;
  const marker = `/${MATERIALS_BUCKET}/`;
  const at = value.indexOf(marker);
  let path = value;
  if (at >= 0) {
    try { path = decodeURIComponent(value.slice(at + marker.length).split('?')[0]); } catch { return null; }
  }
  return /^https?:/i.test(path) || path.includes('..') || path.startsWith('/') ? null : path;
}

/** Administrators may open any material; other signed-in people only one that is switched on. */
export function mayOpen(signedIn: boolean, admin: boolean, material: { is_active: boolean | null } | null): boolean {
  if (!signedIn || !material) return false;
  return admin || material.is_active === true;
}
