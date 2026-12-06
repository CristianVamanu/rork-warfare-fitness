/**
 * Private media references.
 *
 * Progress photos used to be stored in the public bucket and saved as a plain
 * https link: anyone who obtained the link could open the photo without
 * signing in. When a private bucket is configured they are stored there
 * instead, and the document holds a reference of the form
 *
 *     private-r2:progressPhotos/<uid>/<file>
 *
 * which is not a link at all. To show the photo the app asks the server for a
 * short-lived signed link (/api/uploads/read-urls), and the server only hands
 * one to the owner, their trainer or an admin.
 *
 * Pure functions only: this file is imported by browser and server code.
 */

export const PRIVATE_PREFIX = 'private-r2:';

/** Roots that may live in the private bucket. */
export const PRIVATE_ROOTS = ['progressPhotos'] as const;

const KEY_PATTERN = /^(progressPhotos)\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9._-]{1,400})$/;

export function isPrivateRef(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(PRIVATE_PREFIX);
}

export function toPrivateRef(key: string): string {
  return `${PRIVATE_PREFIX}${key}`;
}

/** The object key a reference points at, or null if it is not a well-formed reference. */
export function privateKeyOf(ref: unknown): string | null {
  if (!isPrivateRef(ref)) return null;
  const key = ref.slice(PRIVATE_PREFIX.length);
  return KEY_PATTERN.test(key) ? key : null;
}

/** The uid that owns a private object key, or null if the key is malformed. */
export function ownerOfPrivateKey(key: string): string | null {
  const m = KEY_PATTERN.exec(key);
  return m ? m[2] : null;
}

/**
 * The object key inside the public bucket that a stored public link points
 * at, when it is a progress photo under `publicBase`. Null for anything else,
 * so a migration never touches a link it does not recognise.
 */
export function publicProgressPhotoKey(url: unknown, publicBase: string): string | null {
  if (typeof url !== 'string' || !publicBase) return null;
  const base = publicBase.replace(/\/$/, '') + '/';
  if (!url.startsWith(base)) return null;
  let key: string;
  try { key = decodeURIComponent(url.slice(base.length).split(/[?#]/)[0]); } catch { return null; }
  return KEY_PATTERN.test(key) ? key : null;
}
