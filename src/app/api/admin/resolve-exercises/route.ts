/**
 * POST: for exercise names the rule matcher could not place, asks the AI to
 * pick the same movement from the exercise library's own names. Admin only.
 * The library names its exercises its own way ("Lever Seated Hip Abduction"
 * for the hip abduction machine), so a program written in everyday gym names
 * would otherwise import with no videos. Every pick is checked against the
 * library before it is returned; nothing is written anywhere.
 */
import { NextRequest, NextResponse } from 'next/server';
import OpenAI from 'openai';
import { chat, textModels } from '@/lib/aiChat';
import { getSecret } from '@/lib/secrets';
import { getAdminApp, getAdminDb } from '@/lib/firebase-admin';
import { verifyAdmin } from '@/lib/verifyAdmin';
import { parseLooseJson } from '@/lib/aiJson';
import { validPicks, type LibEntry } from '@/lib/exerciseResolve';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SYSTEM = `You match gym exercise names to a fixed exercise library. For each requested name, pick the ONE library name that is the same movement with the same equipment. In this library "Lever" means a machine and "Sled" means a plate-loaded leg press or hack squat machine.
Rules:
- Copy the library name exactly as written.
- Same movement and same equipment only. A barbell lift is not a dumbbell lift. A curl is not a raise.
- If the library has no such exercise, answer null. A wrong video is worse than none.
Return ONLY JSON: {"requested name": "library name" | null, ...} with every requested name as a key.`;

export async function POST(req: NextRequest) {
  const check = await verifyAdmin(req);
  if ('error' in check) return NextResponse.json({ error: check.error }, { status: check.status });
  const body = (await req.json().catch(() => null)) as { names?: unknown } | null;
  const names = Array.isArray(body?.names)
    ? Array.from(new Set(body.names.filter((n): n is string => typeof n === 'string' && !!n.trim()).map((n) => n.trim().slice(0, 120)))).slice(0, 150)
    : [];
  if (names.length === 0) return NextResponse.json({ matches: {} });

  const app = getAdminApp();
  if (!app) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });
  const apiKey = await getSecret('OPENAI_API_KEY');
  if (!apiKey) return NextResponse.json({ error: 'OpenAI not configured' }, { status: 500 });

  try {
    const snap = await getAdminDb(app).collection('exerciseLibrary').limit(2000).get();
    const library: LibEntry[] = snap.docs
      .map((d) => ({ name: String(d.data().name ?? ''), videoUrl: String(d.data().videoUrl ?? '') }))
      .filter((l) => l.name && l.videoUrl);
    const openai = new OpenAI({ apiKey, timeout: 90_000, maxRetries: 1 });
    const res = await chat(openai, textModels(), {
      max_tokens: 6000,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: `Library names:\n${library.map((l) => l.name).join('\n')}\n\nRequested names:\n${names.join('\n')}` },
      ],
    }, 'resolve-exercises');
    const picks = parseLooseJson(res.choices[0]?.message?.content ?? '{}');
    return NextResponse.json({ matches: validPicks(names, picks, library) });
  } catch (err) {
    console.error('[resolve-exercises]', err);
    return NextResponse.json({ error: 'Could not match the exercises' }, { status: 500 });
  }
}
