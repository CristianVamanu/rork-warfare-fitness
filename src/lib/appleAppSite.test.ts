import { describe, it, expect } from 'vitest';
import { buildAppleAppSite, appPathFor } from './appleAppSite';

describe('buildAppleAppSite', () => {
  it('needs a real 10-character team id', () => {
    expect(buildAppleAppSite('')).toBeNull();
    expect(buildAppleAppSite(undefined)).toBeNull();
    expect(buildAppleAppSite('short')).toBeNull();
    expect(buildAppleAppSite('ab12cd34ef"; drop')).toBeNull();
  });
  it('names the app, keeps marketing and checkout in the browser, and opens the rest in the app', () => {
    const f = buildAppleAppSite(' ab12cd34ef ')!;
    const d = f.applinks.details[0];
    expect(d.appIDs).toEqual(['AB12CD34EF.com.warfarefitness.app']);
    expect(d.components).toContainEqual({ '/': '/checkout*', exclude: true });
    expect(d.components).toContainEqual({ '/': '/', exclude: true });
    expect(d.components[d.components.length - 1]).toEqual({ '/': '/*' });
    expect(f.webcredentials.apps).toEqual(['AB12CD34EF.com.warfarefitness.app']);
  });
});

describe('appPathFor', () => {
  it('keeps the page, its query and its hash for our own links', () => {
    expect(appPathFor('https://warfarefitness.com/auth/action?mode=resetPassword&oobCode=abc')).toBe('/auth/action?mode=resetPassword&oobCode=abc');
    expect(appPathFor('https://www.warfarefitness.com/community/challenges/x1/')).toBe('/community/challenges/x1');
    expect(appPathFor('https://warfarefitness.com/login')).toBe('/login');
  });
  it('refuses other sites, other schemes and nonsense', () => {
    expect(appPathFor('https://evil.example/auth/action')).toBeNull();
    expect(appPathFor('https://warfarefitness.com.evil.example/login')).toBeNull();
    expect(appPathFor('http://warfarefitness.com/login')).toBeNull();
    expect(appPathFor('javascript:alert(1)')).toBeNull();
    expect(appPathFor('not a url')).toBeNull();
  });
  it('leaves browser-only pages alone', () => {
    for (const p of ['/', '/checkout?plan=x', '/p/CRIS20', '/partners', '/admin', '/api/health', '/privacy', '/trainers/demo', '/trainers']) expect(appPathFor('https://warfarefitness.com' + p)).toBeNull();
  });
  it('does not treat a longer name as a blocked one', () => {
    expect(appPathFor('https://warfarefitness.com/profile')).toBe('/profile');
    expect(appPathFor('https://warfarefitness.com/progress')).toBe('/progress');
    expect(appPathFor('https://warfarefitness.com/training')).toBe('/training');
  });
});
