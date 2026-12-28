import { DEMO_FILES, demoStill, findDemo } from './find';
import { Library, type Sex } from './asset';

/** One store of 3D files for the whole app: what one screen fetched, the next one has. */
export const demoLibrary = new Library(DEMO_FILES);

const asked = new Set<string>();

/**
 * Gets the demos of these exercises onto the phone before anyone looks at
 * them, in the order given: a whole workout as it opens, or today's workout
 * while the member is still on Home. Two at a time, and quietly: what fails
 * is simply fetched when it is shown. Members who save data only get the
 * first one.
 */
export async function fetchAhead(exercises: { name: string; videoUrl?: string }[], sex: Sex) {
  if (typeof window === 'undefined') return;
  const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const ids = [...new Set(exercises.map((e) => findDemo(e.name, e.videoUrl)?.id).filter((id): id is string => !!id))].slice(0, saving ? 1 : 16);
  if (!ids.length) return;
  import('@/components/workout/Demo3D').catch(() => {});
  new Image().src = demoLibrary.skin(sex);
  // The pictures first: they are tiny, and stand in until the 3D is there.
  for (const id of ids) new Image().src = demoStill(id);
  const queue = ids.filter((id) => !asked.has(`${id}-${sex}`));
  const next = async (): Promise<void> => {
    const id = queue.shift();
    if (!id) return;
    asked.add(`${id}-${sex}`);
    await demoLibrary.prime(id, sex).catch(() => asked.delete(`${id}-${sex}`));
    return next();
  };
  await Promise.all([next(), next()]);
}
