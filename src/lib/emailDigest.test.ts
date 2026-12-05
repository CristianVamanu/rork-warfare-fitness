import { describe, it, expect } from 'vitest';
import { errorDigestEmailHtml } from './email';

describe('errorDigestEmailHtml', () => {
  const html = errorDigestEmailHtml({ brand: 'Warfare Fitness', appUrl: 'https://warfarefitness.com/', totalHits: 5,
    errors: [{ message: 'Store purchase: <img src=x onerror=alert(1)> failed', count: 4, lastUrl: '/onboarding?x="><script>' }, { message: 'Second', count: 1, lastUrl: null }] });
  it('escapes what the browser reported, in the message and the page address', () => {
    expect(html).not.toContain('<img src=x'); expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
  it('states the counts and links to the admin panel', () => {
    expect(html).toContain('2 unresolved errors in the last 24h');
    expect(html).toContain('5 total occurrences');
    expect(html).toContain('4×');
    expect(html).toContain('href="https://warfarefitness.com/admin"');
  });
  it('uses the shared light layout', () => {
    expect(html).toContain('background-color:#FFF9EE');
    expect(html).not.toContain('#0a0a0a');
  });
  it('reads correctly for a single error', () => {
    const one = errorDigestEmailHtml({ brand: 'Warfare Fitness', appUrl: 'https://warfarefitness.com', totalHits: 1, errors: [{ message: 'Only', count: 1 }] });
    expect(one).toContain('1 unresolved error in the last 24h'); expect(one).toContain('1 total occurrence.');
  });
});
