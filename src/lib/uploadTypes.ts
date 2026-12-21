/**
 * Which files members may upload, and how big.
 *
 * "Any image/* or video/*" was the old test. A declared type is only a label
 * the browser sends, so it let through things like image/x-icon or video
 * formats nothing in the app plays, and a file name ending in .html as long as
 * the label said image/png. Now the type must be one the app actually shows,
 * and the file name's extension must agree with it. Photos are capped far
 * below video: a real phone photo is a few MB.
 */
const TYPES: Record<string, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp'],
  'image/heic': ['heic'],
  'image/heif': ['heif', 'heic'],
  'image/gif': ['gif'],
  'video/mp4': ['mp4', 'm4v'],
  'video/quicktime': ['mov', 'qt'],
  'video/webm': ['webm'],
};
export const IMAGE_MAX_BYTES = 15 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 200 * 1024 * 1024;

export function uploadTypeAllowed(contentType: string, filename: string): boolean {
  const ct = contentType.toLowerCase().split(';')[0].trim();
  const exts = TYPES[ct];
  if (!exts) return false;
  const m = /\.([a-z0-9]{1,8})$/i.exec(filename.trim());
  // A name with no extension (some phone pickers send "image") is judged on its type alone.
  return !m || exts.includes(m[1].toLowerCase());
}

export function maxBytesForType(contentType: string): number {
  return contentType.toLowerCase().startsWith('video/') ? VIDEO_MAX_BYTES : IMAGE_MAX_BYTES;
}
