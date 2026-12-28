import meta from './meta.json';

const ex = meta.ex as unknown as Record<string, { n: string }>;
/** 3D ids in order of preference: the first that is not already on that day. */
const to = (...ids: string[]) => ids.flatMap((id) => [id, ex[id].n]);

const PRESS = to('kettlebell-floor-press', 'kettlebell-bench-press');
const INCLINE = to('kettlebell-incline-bench-press', 'kettlebell-floor-press');
const ROW = to('kettlebell-row', 'kettlebell-gorilla-row', 'kettlebell-renegade-rows');
const REAR = to('kettlebell-gorilla-row', 'kettlebell-row', 'kettlebell-renegade-rows');
const SIDE_LEGS = to('kettlebell-alternating-curtsy-lunge', 'kettlebell-walking-lunges', 'kettlebell-assisted-bulgarian-split-squat');
const LUNGE = to('kettlebell-walking-lunges', 'kettlebell-alternating-curtsy-lunge', 'kettlebell-assisted-bulgarian-split-squat');
const ONE_LEG = to('kettlebell-assisted-bulgarian-split-squat', 'kettlebell-walking-lunges', 'kettlebell-alternating-curtsy-lunge');
const EXPLODE = to('double-kettlebell-clean-and-press', 'kettlebell-push-press', 'kettlebell-swing');
const HINGE = to('kettlebell-romanian-deadlift', 'kettlebell-sumo-deadlift', 'kettlebell-swing');
const CORE = to('kettlebell-halo', 'kettlebell-windmill', 'kettlebell-renegade-rows', 'kettlebell-turkish-get-up');
const RAISE = to('kettlebell-front-raise', 'kettlebell-halo');
const PULL = to('kettlebell-shrug', 'kettlebell-swing');

/**
 * Kettlebell moves the 3D library does not have. They stay kettlebell moves:
 * somebody on a kettlebell program may own nothing else, so never a dumbbell
 * or a bodyweight version. These come before swaps.json.
 */
export const KETTLEBELL: Record<string, string[]> = {
  'kettlebell fly': PRESS, 'kettlebell low fly': PRESS, 'kettlebell incline tricep extension': PRESS,
  'kettlebell incline fly': INCLINE, 'kettlebell incline twisted fly': INCLINE,
  'kettlebell incline row': ROW, 'kettlebell hammer grip incline bench two arm row': ROW, 'kettlebell pullover': ROW,
  'kettlebell reverse fly': REAR, 'kettlebell lying on floor rear delt raise': REAR, 'kettlebell lying rear delt row': REAR,
  'kettlebell side lunge': SIDE_LEGS, 'kettlebell lateral lunge': SIDE_LEGS, 'kettlebell backward lunge': SIDE_LEGS, 'kettlebell rear lunge': SIDE_LEGS,
  'kettlebell contralateral reverse lunge': SIDE_LEGS, 'kettlebell ipsilateral reverse lunge': SIDE_LEGS,
  'kettlebell forward lunge': LUNGE, 'kettlebell lunge pass through': LUNGE, 'kettlebell single arm overhead lunge': LUNGE, 'kettlebell lunge with twist': LUNGE,
  'kettlebell step up': ONE_LEG, 'kettlebell lateral step up': ONE_LEG, 'kettlebell split squat': ONE_LEG, 'kettlebell single leg split squat': ONE_LEG, 'kettlebell pistol squat': ONE_LEG,
  'kettlebell burpee': to('kettlebell-thruster', 'double-kettlebell-clean-and-press'), 'kettlebell one arm overhead squat': to('kettlebell-thruster', 'kettlebell-goblet-squat'),
  'kettlebell one arm clean and jerk': EXPLODE, 'kettlebell single arm clean and press': EXPLODE,
  'kettlebell snatch': EXPLODE, 'kettlebell one arm snatch': EXPLODE, 'kettlebell double snatch': EXPLODE, 'kettlebell snatch and swing': EXPLODE,
  'kettlebell good morning': HINGE, 'kettlebell one legged deadlift': HINGE, 'kettlebell single leg deadlift': HINGE,
  'kettlebell russian twist': CORE, 'kettlebell leg raise': CORE, 'kettlebell sit up press': CORE,
  'kettlebell side bend': to('kettlebell-windmill', 'prying-goblet-squat', 'kettlebell-renegade-rows'),
  'kettlebell lateral raise': RAISE, 'kettlebell seated lateral raise': RAISE,
  'kettlebell upright row': PULL, 'kettlebell wide upright row': PULL, 'kettlebell sumo high pull': PULL, 'kettlebell sumo deadlift with high pull': PULL,
  'kettlebell sumo squat off stepbox': to('kettlebell-sumo-deadlift', 'kettlebell-goblet-squat'),
};
