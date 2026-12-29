/**
 * The file iPhone reads to decide which links to this site open the app
 * (served at /.well-known/apple-app-site-association; next.config.js rewrites
 * that path to api/ios/app-site-association).
 *
 * It only takes effect for an app build that carries the matching
 * "Associated Domains" entitlement (the iOS workflow's option), so serving it
 * changes nothing for builds without it.
 *
 * Which links: the app's own screens and the account links sent by email
 * (password reset, email confirmation). Not the marketing pages, checkout or
 * partner links: those belong in the browser, and the store rules keep
 * website checkout out of the app.
 */
export const IOS_BUNDLE_ID = 'com.warfarefitness.app';
const TEAM_RE = /^[A-Z0-9]{10}$/;

/** Paths that stay in the browser even when the app is installed. */
export const BROWSER_ONLY = ['/', '/checkout*', '/p/*', '/partner*', '/partners*', '/trainers*', '/admin*', '/api/*', '/privacy', '/terms', '/b2b-terms',
  '/delete-account', '/install', '/download', '/start*', '/see*', '/ig*', '/call', '/free-plan*', '/programs*', '/standards*', '/subscription-required', '/_next/*'];

export function buildAppleAppSite(teamId: string | null | undefined, bundleId = IOS_BUNDLE_ID) {
  const team = (teamId ?? '').trim().toUpperCase();
  if (!TEAM_RE.test(team)) return null;
  const appID = `${team}.${bundleId}`;
  return {
    applinks: {
      details: [{
        appIDs: [appID],
        components: [
          ...BROWSER_ONLY.map((p) => ({ '/': p, exclude: true })),
          { '/': '/*' },
        ],
      }],
    },
    // Lets the phone offer the saved Warfare Fitness password inside the app.
    webcredentials: { apps: [appID] },
  };
}

/** Whether a link that opened the app should be shown inside it: our own site, and not a browser-only page. */
export function appPathFor(url: string, hosts = ['warfarefitness.com', 'www.warfarefitness.com']): string | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || !hosts.includes(u.hostname)) return null;
  const path = u.pathname.replace(/\/+$/, '') || '/';
  // The same matching Apple applies to the file above: "/x/*" is anything under /x/, "/x*" anything starting with /x.
  const blocked = BROWSER_ONLY.some((p) => (p.endsWith('/*') ? path.startsWith(p.slice(0, -1)) : p.endsWith('*') ? path.startsWith(p.slice(0, -1)) : path === p));
  if (blocked) return null;
  return `${path}${u.search}${u.hash}`;
}
