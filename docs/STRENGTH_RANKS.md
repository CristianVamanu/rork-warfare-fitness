# Warfare Strength Ranks

Every qualifying working set of a ranked lift gets a rating from 1 to 1000 and one of nine ranks.

## Scoring (src/lib/strength/engine.ts)
1. **Estimated 1RM**: Epley, `weight x (1 + reps / 30)`, reps capped at 30. An estimate, not a tested max.
2. **Reps in reserve**: when a set carries `rir`, it is added to the reps, capped at 3. Self-reported RIR gets less accurate further from failure, which is why only the first 3 count. Members can tick 0 to 4+ reps left on any set.
3. **Bodyweight**: allometric scaling, `e1RM / bodyweight^0.67`. Dividing by bodyweight favours light lifters; not scaling favours heavy ones. Limits: one exponent for all lifts and both sexes, and it is less reliable at the extremes of bodyweight.
4. **Bodyweight lifts**: pull-up, chin-up and dip use total load (bodyweight + added) over bodyweight. Push-ups use reps.
5. **Score**: a straight line through two anchors per lift and sex (start of Bronze = 200, start of Apex = 900). Monotonic by construction; `validateConfig` checks it before any publish.

Not ranked: dumbbell and machine lifts (loads are not comparable between machines; dumbbell logging does not say per hand or total).

## Standards are provisional
Version 1 anchors were chosen by Warfare Fitness as a starting point. They are not measured from member data and the app says so on every lift page. Admin → Strength ranks shows sets and lifters per lift, and lets an admin edit, preview, publish and roll back. Each publish is a new version; stored sets keep the version they were rated with, current ratings are re-rated and keep a `previous` record.

## Data (Firestore, server-only: no rules entry, so clients cannot read or write)
`strengthConfig`, `strengthConfigVersions`, `strengthEvents`, `strengthSets`, `strengthRatings`, `strengthProfiles`, `strengthBoards/{lift__filter}/entries`, `strengthFlags`, `strengthStats`, `strengthAudit`. No composite indexes are needed.

## Qualifying sets
Completed, valid weight and reps, and not marked warm-up. Workouts saved with the warm-up toggle carry `warmup` on every set and that flag alone decides. Older workouts have no flag; for those only, a set under 60% of the session's top load is treated as a warm-up. Reps in reserve (0 to 4+) are optional per set.

## History, friends, challenges, team
- History: `GET /api/strength/history` reads the member's `strengthSets`. Records and rank dates are judged on today's standards; the chart can show ratings as recorded (with version markers) or re-rated.
- Friends: mutual, by invite link. `strengthProfiles.friends` and `friendCode`.
- Challenges: `strengthChallenges/{id}` and `/entries/{uid}`; rules in `src/lib/strength/challenges.ts`. `teamOf` makes one private to a trainer's clients.
- Team: `GET /api/strength/team` lists members whose `users.trainerId` is the caller.
- Engine review: `docs/STRENGTH_ENGINE_REVIEW.md`.

## Checks
A result far above the top anchor is stored but held, never becomes the rating, and appears in admin. A jump of more than 250 points over an established rating is kept off leaderboards until an admin clears it.

## Leaderboards
Opt-in. Global, country, sex category and bodyweight band, for each lift and overall. Overall = mean of the best rating in each main lift, needs 3.

## Badges
`scripts/strength-badges/build_badges.py` builds all nine in Blender from code. Sources in `assets/strength-badges/` (.blend, .glb, 1024 px .png); app images in `public/strength/badges/`.

## Where things live (after the clean-up)
- Ranks page: rank, lifts, Log a lift, leaderboards (Friends is a leaderboard tab), settings.
- Lift challenges: Community → Challenges, under "Lift challenges" (`LiftChallenges`). `/strength/challenges` redirects there.
- Strength achievements: the Achievements page, "Strength ranks" section.
- PR wall: a lift page links to the PR wall with the lift filled in; a lift an admin verified there puts a tick on that member's leaderboard row.
- `/strength/friends` only handles an invite link.
