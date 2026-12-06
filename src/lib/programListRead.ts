/**
 * The program documents a member's list is built from, read without touching
 * other members' saved workouts.
 *
 * The list used to read the whole `programs` collection on every load and
 * then drop what was not this member's. The collection holds every workout
 * every member has saved, so the cost of one member opening Training grew
 * with the number of members.
 *
 * The library (everything that is not a member's own saved workout) cannot be
 * asked for directly: older library documents carry neither `visibility` nor
 * `isPublic`, and Firestore cannot query for a missing field. So this reads
 * what the fields do reach, plus any documents it has learned they miss, and
 * then PROVES the result is complete by count: the library is every document
 * minus the personal ones, and two cheap count queries give that number. If
 * the counts do not match, it reads the whole collection exactly as before
 * (and learns which documents the field queries missed, for next time). A
 * wrong answer is never returned to save a read.
 */
import type { Firestore, DocumentData } from 'firebase-admin/firestore';

export interface ProgramDoc { id: string; data: () => DocumentData }

/** Library documents no field query reaches (no `visibility`, `isPublic` not true), learned from a full read. */
let unreachable: string[] = [];
const MAX_UNREACHABLE = 300;
/** For tests. */
export function resetProgramListRead() { unreachable = []; }

const isPersonal = (d: ProgramDoc) => d.data()?.visibility === 'personal';

export async function readMemberProgramDocs(db: Firestore, uid: string): Promise<{ docs: ProgramDoc[]; mode: 'lean' | 'full' }> {
  const col = db.collection('programs');
  const [byVisibility, byPublic, mine, total, personal, extra] = await Promise.all([
    col.where('visibility', 'in', ['public', 'coaching']).get(),
    col.where('isPublic', '==', true).get(),
    col.where('ownerId', '==', uid).get(),
    col.count().get(),
    col.where('visibility', '==', 'personal').count().get(),
    unreachable.length ? db.getAll(...unreachable.map((id) => col.doc(id))) : Promise.resolve([]),
  ]);
  const library = new Map<string, ProgramDoc>();
  for (const d of [...byVisibility.docs, ...byPublic.docs]) if (!isPersonal(d)) library.set(d.id, d);
  for (const d of extra) if (d.exists && !isPersonal(d as ProgramDoc)) library.set(d.id, d as ProgramDoc);

  const expected = total.data().count - personal.data().count;
  if (library.size !== expected) {
    const all = await col.get();
    const reached = new Set([...byVisibility.docs, ...byPublic.docs].map((d) => d.id));
    const missed = all.docs.filter((d) => !isPersonal(d) && !reached.has(d.id)).map((d) => d.id);
    unreachable = missed.length <= MAX_UNREACHABLE ? missed : [];
    return { docs: all.docs, mode: 'full' };
  }
  for (const d of mine.docs) if (isPersonal(d)) library.set(d.id, d);
  // Document-id order, as a read of the whole collection returns them.
  return { docs: [...library.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)), mode: 'lean' };
}
