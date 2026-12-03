import React from 'react';
import { Composition } from 'remotion';
import { ProgrammeChallenge, PROGRAMME_FRAMES } from './templates/ProgrammeChallenge';
import { Quiz, QUIZ_FRAMES } from './templates/Quiz';
import { StudyVersus, VERSUS_FRAMES } from './templates/StudyVersus';
import { LegPump, LEGPUMP_FRAMES } from './templates/LegPump';
import { LegPumpPro, LEGPUMP_PRO_FRAMES } from './templates/LegPumpPro';
import { ExplainerWalk, ExplainerSleep, ExplainerGrip, WALK_FRAMES, SLEEP_FRAMES, GRIP_FRAMES } from './templates/Explainers3';
import { RigTest } from './templates/RigTest';
import reels from '../data/reels.json';

const size = { fps: 30, width: 1080, height: 1920 };
const first = (t: string) => (reels as { template: string; props: Record<string, unknown> }[]).find((r) => r.template === t)?.props ?? {};

// One composition per template. The props here are only the preview in the
// studio; the render script passes each reel's own props from data/reels.json.
export const Root: React.FC = () => (
  <>
    <Composition id="ProgrammeChallenge" component={ProgrammeChallenge as React.FC<Record<string, unknown>>} durationInFrames={PROGRAMME_FRAMES} {...size} defaultProps={first('ProgrammeChallenge')} />
    <Composition id="Quiz" component={Quiz as React.FC<Record<string, unknown>>} durationInFrames={QUIZ_FRAMES} {...size} defaultProps={first('Quiz')} />
    <Composition id="StudyVersus" component={StudyVersus as React.FC<Record<string, unknown>>} durationInFrames={VERSUS_FRAMES} {...size} defaultProps={first('StudyVersus')} />
    <Composition id="LegPump" component={LegPump} durationInFrames={LEGPUMP_FRAMES} {...size} />
    <Composition id="LegPumpPro" component={LegPumpPro} durationInFrames={LEGPUMP_PRO_FRAMES} {...size} />
    <Composition id="ExplainerWalk" component={ExplainerWalk} durationInFrames={WALK_FRAMES} {...size} />
    <Composition id="ExplainerSleep" component={ExplainerSleep} durationInFrames={SLEEP_FRAMES} {...size} />
    <Composition id="ExplainerGrip" component={ExplainerGrip} durationInFrames={GRIP_FRAMES} {...size} />
    <Composition id="RigTest" component={RigTest} durationInFrames={30} fps={30} width={2400} height={1500} />
  </>
);
