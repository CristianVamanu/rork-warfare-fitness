import { describe, it, expect } from 'vitest';
import { uploadTypeAllowed, maxBytesForType, IMAGE_MAX_BYTES, VIDEO_MAX_BYTES } from './uploadTypes';

describe('uploadTypeAllowed', () => {
  it('accepts the photo and video formats the app shows', () => {
    for (const [t, n] of [['image/jpeg', 'a.jpg'], ['image/png', 'b.PNG'], ['image/heic', 'c.heic'], ['video/mp4', 'd.mp4'], ['video/quicktime', 'e.MOV'], ['video/webm', 'f.webm']])
      expect(uploadTypeAllowed(t, n)).toBe(true);
  });
  it('accepts a name with no extension on its type alone', () => {
    expect(uploadTypeAllowed('image/jpeg', 'image')).toBe(true);
  });
  it('refuses types the app never shows', () => {
    for (const t of ['image/svg+xml', 'image/x-icon', 'image/tiff', 'video/x-msvideo', 'text/html', 'application/pdf'])
      expect(uploadTypeAllowed(t, 'x')).toBe(false);
  });
  it('refuses an extension that disagrees with the declared type', () => {
    expect(uploadTypeAllowed('image/png', 'evil.html')).toBe(false);
    expect(uploadTypeAllowed('image/jpeg', 'shell.php')).toBe(false);
    expect(uploadTypeAllowed('video/mp4', 'clip.svg')).toBe(false);
  });
});

describe('maxBytesForType', () => {
  it('caps photos far below video', () => {
    expect(maxBytesForType('image/jpeg')).toBe(IMAGE_MAX_BYTES);
    expect(maxBytesForType('video/mp4')).toBe(VIDEO_MAX_BYTES);
    expect(IMAGE_MAX_BYTES).toBeLessThan(VIDEO_MAX_BYTES);
  });
});
