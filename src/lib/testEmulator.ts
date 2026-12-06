/**
 * The one switch that points the app at the local Firebase emulators, for the
 * browser test suites in e2e/.
 *
 * The suites must never touch production data. They used to get that by
 * rewriting two source files before every run and restoring them after,
 * which could not be committed or run in CI. This is the same wiring, kept
 * in the code and off unless ALL of these hold:
 *
 *   - this is NOT a production build (`next build` sets NODE_ENV to
 *     "production", so the live site can never take this path, whatever its
 *     environment says); and
 *   - the browser side was started with NEXT_PUBLIC_WF_EMU=1; and/or
 *   - the server side has FIRESTORE_EMULATOR_HOST set (the variable the
 *     Firebase Admin SDK itself reads to find an emulator).
 *
 * e2e/run.sh starts the emulators and a development server with exactly
 * these set. Nothing else sets them.
 */
export const TEST_PROJECT_ID = 'demo-warfare';
export const FIRESTORE_EMULATOR = { host: '127.0.0.1', port: 8080 } as const;
export const AUTH_EMULATOR_URL = 'http://127.0.0.1:9099';

type Env = Record<string, string | undefined>;

const decideClient = (env: Env): boolean => env.NODE_ENV !== 'production' && env.NEXT_PUBLIC_WF_EMU === '1';
const decideAdmin = (env: Env): boolean => env.NODE_ENV !== 'production' && !!env.FIRESTORE_EMULATOR_HOST;

/**
 * Browser and server-rendered client code: use the emulators?
 *
 * The two variables are written out in full on purpose. In browser code the
 * bundler replaces `process.env.NEXT_PUBLIC_...` only where it appears
 * literally; read through a `process.env` object it is always undefined
 * there, and the browser would silently talk to the real project's address.
 * (`env` is for tests.)
 */
export const clientUsesEmulators = (env?: Env): boolean =>
  decideClient(env ?? { NODE_ENV: process.env.NODE_ENV, NEXT_PUBLIC_WF_EMU: process.env.NEXT_PUBLIC_WF_EMU });

/** Server (Admin SDK) code: use the emulator without real service-account credentials? (`env` is for tests.) */
export const adminUsesEmulator = (env?: Env): boolean =>
  decideAdmin(env ?? { NODE_ENV: process.env.NODE_ENV, FIRESTORE_EMULATOR_HOST: process.env.FIRESTORE_EMULATOR_HOST });
