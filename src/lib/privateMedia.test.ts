import { describe, it, expect } from 'vitest';
import { isPrivateRef, toPrivateRef, privateKeyOf, ownerOfPrivateKey, publicProgressPhotoKey } from './privateMedia';

describe('private media references', () => {
  const key = 'progressPhotos/uid123/1700000000000_abcdef_photo.jpg';
  it('round-trips a key', () => {
    const ref = toPrivateRef(key);
    expect(isPrivateRef(ref)).toBe(true);
    expect(privateKeyOf(ref)).toBe(key);
    expect(ownerOfPrivateKey(key)).toBe('uid123');
  });
  it('a normal link is not a private reference', () => {
    expect(isPrivateRef('https://pub-x.r2.dev/' + key)).toBe(false);
    expect(privateKeyOf('https://pub-x.r2.dev/' + key)).toBeNull();
    expect(privateKeyOf(undefined)).toBeNull();
  });
  it('rejects keys outside the private roots or with path tricks', () => {
    expect(privateKeyOf('private-r2:community/uid123/a.jpg')).toBeNull();
    expect(privateKeyOf('private-r2:progressPhotos/uid123/../other/a.jpg')).toBeNull();
    expect(privateKeyOf('private-r2:progressPhotos/uid123/sub/a.jpg')).toBeNull();
    expect(privateKeyOf('private-r2:progressPhotos//a.jpg')).toBeNull();
    expect(privateKeyOf('private-r2:backups/full.json')).toBeNull();
    expect(ownerOfPrivateKey('progressPhotos/a/b/c')).toBeNull();
  });
});

describe('recognising an old public progress photo link', () => {
  const base = 'https://pub-x.r2.dev';
  it('finds the key under the configured public address', () => {
    expect(publicProgressPhotoKey(`${base}/progressPhotos/u1/1_ab_p.jpg`, base)).toBe('progressPhotos/u1/1_ab_p.jpg');
    expect(publicProgressPhotoKey(`${base}/progressPhotos/u1/1_ab_p.jpg`, base + '/')).toBe('progressPhotos/u1/1_ab_p.jpg');
  });
  it('leaves everything else alone', () => {
    expect(publicProgressPhotoKey(`https://elsewhere.example/progressPhotos/u1/p.jpg`, base)).toBeNull();
    expect(publicProgressPhotoKey(`${base}/community/u1/p.jpg`, base)).toBeNull();
    expect(publicProgressPhotoKey('private-r2:progressPhotos/u1/p.jpg', base)).toBeNull();
    expect(publicProgressPhotoKey(`${base}/progressPhotos/u1/p.jpg`, '')).toBeNull();
    expect(publicProgressPhotoKey('https://firebasestorage.googleapis.com/v0/b/x/o/progressPhotos%2Fu1%2Fp.jpg', base)).toBeNull();
  });
});
