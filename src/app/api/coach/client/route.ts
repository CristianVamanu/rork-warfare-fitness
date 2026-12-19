export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * What a coach does for one client. Trainers only for members assigned to
 * them; the admin for any member. The member is told about each change.
 *
 * GET  : the programs that can be assigned (name and length only).
 * POST : { clientId, action }
 *   action 'program'   { programId }: move the client onto a program
 *   action 'nutrition' { calories, protein, carbs, fat, coachNotes? }
 *   action 'goal'      { title, category?, description?, targetValue?, unit?, targetDate? }
 */
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { strengthAuth } from '@/lib/strength/apiAuth';
import { cleanGoal, cleanNutrition, enrolUpdates, isStaffRole, mayCoach } from '@/lib/coachActions';
import { tell } from '@/lib/coachServer';
import { getTotalTrainingDays } from '@/lib/programs';
import { isCoachingProgram } from '@/lib/coachingPrograms';
import { isPersonalProgram } from '@/lib/programMatch';
import type { Program } from '@/types';

// A program a member built for themselves is theirs alone: a coach never sees it in the list and cannot hand it to someone else.
const memberBuilt = (p: FirebaseFirestore.DocumentData | undefined) => isPersonalProgram(p);

export async function GET(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const me = (await a.db.collection('users').doc(a.uid).get()).data();
  if (!isStaffRole(me?.role)) return NextResponse.json({ error: 'Trainers only' }, { status: 403 });
  const snap = await a.db.collection('programs').limit(300).get();
  const programs = snap.docs.filter((d) => !memberBuilt(d.data())).map((d) => { const p = d.data(); return { id: d.id, name: String(p.name || 'Untitled').slice(0, 80), weeks: Number(p.weeks) || 0, daysPerWeek: Number(p.daysPerWeek) || 0, ongoing: p.ongoing === true, oneToOne: isCoachingProgram(p), level: String(p.level || '') }; })
    .sort((x, y) => Number(y.oneToOne) - Number(x.oneToOne) || x.name.localeCompare(y.name));
  return NextResponse.json({ programs });
}

export async function POST(req: NextRequest) {
  const a = await strengthAuth(req);
  if ('res' in a) return a.res;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const clientId = typeof body.clientId === 'string' ? body.clientId : '';
  if (!clientId) return NextResponse.json({ error: 'clientId required' }, { status: 400 });
  const me = (await a.db.collection('users').doc(a.uid).get()).data();
  const clientRef = a.db.collection('users').doc(clientId);
  const client = (await clientRef.get()).data();
  if (!mayCoach(me?.role, a.uid, client)) return NextResponse.json({ error: 'This member is not one of your clients.' }, { status: 403 });

  if (body.action === 'program') {
    const programId = typeof body.programId === 'string' ? body.programId : '';
    const snap = programId ? await a.db.collection('programs').doc(programId).get() : null;
    if (!snap?.exists || memberBuilt(snap.data())) return NextResponse.json({ error: 'Program not found' }, { status: 404 });
    if (client!.activeProgram?.programId === programId) return NextResponse.json({ error: 'They are already on this program.' }, { status: 409 });
    const program = { ...(snap.data() as Program), id: programId };
    const updates = enrolUpdates(client!.activeProgram, (client!.programProgress ?? {}) as Record<string, object>, { id: programId, name: String(program.name || 'Program') },
      getTotalTrainingDays(program), FieldValue.serverTimestamp(), FieldValue.delete(), new Date().toISOString());
    await clientRef.update(updates);
    await tell(a.db, clientId, { title: 'Your coach set your program', body: `You are now on "${String(program.name)}". Open Training to start.`, type: 'manual', actionUrl: '/training', actionLabel: 'Open training' });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'nutrition') {
    const n = cleanNutrition(body);
    if (typeof n === 'string') return NextResponse.json({ error: n }, { status: 400 });
    await clientRef.update({
      assignedNutritionPlan: { ...n, meals: [], assignedAt: FieldValue.serverTimestamp(), assignedBy: a.uid },
      'goals.calories': n.calories, 'goals.protein': n.protein, 'goals.carbs': n.carbs, 'goals.fat': n.fat,
    });
    await tell(a.db, clientId, { title: 'Your nutrition plan is ready', body: `${n.calories} kcal a day · ${n.protein}g protein · ${n.carbs}g carbs · ${n.fat}g fat.`, type: 'nutrition_plan', actionUrl: '/nutrition', actionLabel: 'Open nutrition' });
    return NextResponse.json({ ok: true });
  }

  if (body.action === 'goal') {
    const g = cleanGoal(body);
    if (typeof g === 'string') return NextResponse.json({ error: g }, { status: 400 });
    await a.db.collection('goals').add({ userId: clientId, ...g, status: 'active', createdBy: a.uid, createdAt: FieldValue.serverTimestamp() });
    await tell(a.db, clientId, { title: 'Your coach set you a goal', body: g.title, type: 'goal_assigned', actionUrl: '/goals', actionLabel: 'See goal' });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
