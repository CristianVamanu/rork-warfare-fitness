/**
 * Saves a member's lasting swaps on their own account (users/{uid}.programSwaps).
 * One swap is one nested key, so two devices never overwrite each other's.
 */
import { deleteField, doc, FieldPath, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import { exerciseKey } from './exerciseName';
import type { ProgramSwap, SwapMap } from './programSwaps';

const clean = (s: ProgramSwap): ProgramSwap => ({ from: s.from.slice(0, 120), name: s.name.slice(0, 120), ...(s.videoUrl ? { videoUrl: s.videoUrl } : {}) });

export async function saveProgramSwap(uid: string, programId: string, swap: ProgramSwap): Promise<void> {
  await updateDoc(doc(db, 'users', uid), new FieldPath('programSwaps', programId, exerciseKey(swap.from)), clean(swap));
}
/** The program's own exercise comes back everywhere. */
export async function removeProgramSwap(uid: string, programId: string, from: string): Promise<void> {
  await updateDoc(doc(db, 'users', uid), new FieldPath('programSwaps', programId, exerciseKey(from)), deleteField());
}
/** The set chosen on the onboarding cards. */
export async function saveProgramSwaps(uid: string, programId: string, swaps: SwapMap): Promise<void> {
  await updateDoc(doc(db, 'users', uid), new FieldPath('programSwaps', programId), Object.fromEntries(Object.entries(swaps).map(([k, v]) => [k, clean(v)])));
}
