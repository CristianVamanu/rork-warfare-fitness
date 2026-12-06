import { describe, it, expect } from 'vitest';
import { deviceHasStoreApp, androidStoreUrl, PLAY_STORE_URL } from './storeLinks';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0 Safari/537.36';
const PLAY = androidStoreUrl();
const APPLE = 'https://apps.apple.com/app/id1';

describe('which single install prompt the web dashboard shows', () => {
  it('an iPhone has a store app only once the iOS listing exists', () => {
    expect(deviceHasStoreApp(IPHONE, PLAY, '')).toBe(false);   // add-to-home-screen strip
    expect(deviceHasStoreApp(IPHONE, PLAY, APPLE)).toBe(true); // store card
  });
  it('an Android phone has one whenever the Play listing exists', () => {
    expect(deviceHasStoreApp(ANDROID, PLAY, '')).toBe(true);
    expect(deviceHasStoreApp(ANDROID, '', APPLE)).toBe(false);
  });
  it('a computer counts if either listing exists', () => {
    expect(deviceHasStoreApp(MAC, PLAY, '')).toBe(true);
    expect(deviceHasStoreApp(MAC, '', '')).toBe(false);
  });
  it('the Play listing defaults to the live app', () => {
    expect(androidStoreUrl('')).toBe(PLAY_STORE_URL);
    expect(androidStoreUrl(' https://x.example/y ')).toBe('https://x.example/y');
  });
});
