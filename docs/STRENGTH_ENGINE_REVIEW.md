# Strength engine review (standards version 1)

Date: 2026-11-29. Nothing in this review has been published: the live standards are unchanged. The tables are produced by `npx tsx scripts/strength-review.ts` from the live default config.

No member data exists yet, so this review tests the model's behaviour and compares its assumptions with published research. It cannot say whether the anchors match real lifters. That needs logged sets.

## Findings

1. **Monotonic and bounded: pass.** Table A. A heavier lift never scores lower, at any bodyweight from 35 to 200 kg, and rank boundaries never invert.

2. **The 0.67 exponent is a reasonable default but not the best fit for every lift.** 0.67 is the theoretical value (strength follows muscle cross-section). A study of world records in the Journal of Strength and Conditioning Research (2000) recommended 0.57 for bench press and 0.60 for squat, and found the deadlift did not fit a single exponent well. Other authors report that 0.67 biases against lifters at the extremes of bodyweight. Table C shows what a switch would do: nothing at 80 kg, and up to about 6 to 7% in required load at 45 kg and 160 kg, in opposite directions. So the current exponent is slightly easy on very light lifters and slightly hard on very heavy ones in the bench and squat, compared with those studies.

3. **Extreme bodyweights: no breaks, one known bias.** Table B. Required loads change smoothly. But the model treats all bodyweight as if it helped lifting. A 160 kg member reaches Gold in the bench with 118 kg (0.74 x bodyweight). For a heavy member carrying a lot of body fat that is lenient compared with a lean lifter. This is a limit of any bodyweight-only scaling; fixing it needs lean mass or height, which the app does not collect.

4. **Bodyweight lifts are scored on a plain bodyweight ratio.** Table E. Pull-up, chin-up and dip compare total load with bodyweight (exponent 1), unlike the barbell lifts (0.67). That is harsher on heavy lifters: Apex needs +68 kg at 80 kg bodyweight but +136 kg at 160 kg. Push-ups ignore bodyweight entirely. Both were deliberate (the body is the load), but they are inconsistent with the barbell lifts.

5. **Straight-line scoring gives equal-width ranks in strength terms.** Table F. Every rank from Bronze to Titan is the same width (for the bench, about 0.21 x bodyweight). Real lifting populations are bunched at the lower end with a long tail, so most members will sit between Recruit and Gold and the top ranks will be sparse. That is the intended feel ("top ranks genuinely hard"), but Recruit alone covers everything from zero to the Bronze anchor, so beginners may sit in Recruit for a long time. Whether that is a problem can only be judged from real data.

6. **Women's anchors are not a constant share of the men's.** Table G. The share runs from 50% to 67% at the Bronze anchor and 65% to 80% at the Apex anchor, and differs by lift. They were set by judgement per lift. This is the least defensible part of version 1 and the first thing to calibrate once women's sets exist.

7. **Reps in reserve.** Applied the same way to every loaded lift (added to reps, capped at 3) and ignored for push-ups; tests cover this. It relies on self-report, so it can be used to inflate a rating by up to 3 reps' worth (about 10% of estimated max at 5 reps). Worth watching in the data-quality view.

## Proposals (not applied)

| # | Proposal | Why | Risk | Needs |
|---|---|---|---|---|
| 1 | Allow a bodyweight exponent per lift; start with bench 0.57, squat 0.60, keep 0.67 elsewhere | Matches published world-record modelling | Ratings shift up to about 60 points at extreme bodyweights | A small engine change, then a new published version |
| 2 | Recalibrate anchors from member data, lift by lift and sex by sex, once a lift passes the "provisional" sample threshold (1,000 sets) | Replaces judgement with measurement, fixes finding 6 | None before the data exists | Data |
| 3 | Consider a curved (percentile-based) mapping in place of the straight line once data exists | Ranks would mean "stronger than X% of members" | Changes the feel of every rank | Data, and a product decision |
| 4 | Weight reps-in-reserve sets slightly lower, or cap the bonus at 2 | Limits self-report inflation | Under-rates honest users | A decision; no data needed |
| 5 | Leave bodyweight lifts on the plain ratio for now | No published basis found for a better exponent on these | Stays harsh on heavy lifters | Revisit with data |

Recommendation: do not publish a new version yet. Proposal 1 is the only one supported by research today; I would apply it together with the first data-based recalibration, so members see one change of standards, not two.

Sources: allometric modelling of the bench press and squat (J Strength Cond Res, 2000), https://sponet.de/sponet/Record/4004361 ; Vanderburgh on S x M^-2/3 scaling, https://www.asep.org/asep/asep/Vander.html ; scaling of weightlifting and powerlifting performance, https://hrcak.srce.hr/file/43521

# Tables

## A. Monotonicity and bounds
244,800 score evaluations across every lift, both sexes, bodyweights 35 to 200 kg: 0 violations. validateConfig problems: 0.

## B. Load needed for Gold (400) and Apex (900), bench press, men, by bodyweight
| Bodyweight | Gold kg | Gold x BW | Apex kg | Apex x BW |
| --- | --- | --- | --- | --- |
| 45 kg | 51 | 1.12 | 109 | 2.42 |
| 55 kg | 58 | 1.05 | 124 | 2.26 |
| 65 kg | 65 | 0.99 | 139 | 2.14 |
| 80 kg | 74 | 0.93 | 160 | 2.00 |
| 95 kg | 83 | 0.88 | 180 | 1.89 |
| 110 kg | 92 | 0.84 | 198 | 1.80 |
| 130 kg | 103 | 0.79 | 222 | 1.70 |
| 160 kg | 118 | 0.74 | 255 | 1.59 |

## C. Exponent sensitivity: Apex load (kg), men, exponent 0.67 (current) against the per-lift values in the literature
| Bodyweight | Bench 0.67 | Bench 0.57 | Change | Squat 0.67 | Squat 0.60 | Change |
| --- | --- | --- | --- | --- | --- | --- |
| 45 kg | 109 | 115 | 5.9% | 150 | 156 | 4.1% |
| 55 kg | 124 | 129 | 3.8% | 171 | 176 | 2.7% |
| 65 kg | 139 | 142 | 2.1% | 191 | 194 | 1.5% |
| 80 kg | 160 | 160 | -0.0% | 220 | 220 | 0.0% |
| 95 kg | 180 | 176 | -1.7% | 247 | 244 | -1.2% |
| 110 kg | 198 | 192 | -3.1% | 272 | 266 | -2.2% |
| 130 kg | 222 | 211 | -4.7% | 305 | 294 | -3.3% |
| 160 kg | 255 | 238 | -6.7% | 350 | 333 | -4.7% |

## D. Same set, different exponent: score for a 1.5 x bodyweight bench single, men
| Bodyweight | Score at 0.67 | Score at 0.57 | Score at 1.0 (plain bodyweight ratio) |
| --- | --- | --- | --- |
| 45 kg | 546 | 513 | 667 |
| 55 kg | 585 | 563 | 667 |
| 65 kg | 620 | 607 | 667 |
| 80 kg | 667 | 667 | 667 |
| 95 kg | 708 | 720 | 667 |
| 110 kg | 744 | 769 | 667 |
| 130 kg | 788 | 829 | 667 |
| 160 kg | 847 | 910 | 667 |

## E. Bodyweight lifts: added load for Gold and Apex, pull-up, men (scored as total load over bodyweight)
| Bodyweight | Gold added kg | Apex added kg | Apex total kg |
| --- | --- | --- | --- |
| 45 kg | 12 | 38 | 83 |
| 55 kg | 15 | 47 | 102 |
| 65 kg | 18 | 55 | 120 |
| 80 kg | 22 | 68 | 148 |
| 95 kg | 26 | 81 | 176 |
| 110 kg | 30 | 94 | 204 |
| 130 kg | 35 | 111 | 241 |
| 160 kg | 43 | 136 | 296 |

## F. Rank widths for the reference lifter (estimated max as a multiple of bodyweight), men
| Rank | Bench | Squat | Deadlift | Overhead press | Row |
| --- | --- | --- | --- | --- | --- |
| Recruit | 0.00 to 0.50 | 0.00 to 0.75 | 0.00 to 1.00 | 0.00 to 0.35 | 0.00 to 0.50 |
| Bronze | 0.50 to 0.71 | 0.75 to 1.04 | 1.00 to 1.32 | 0.35 to 0.49 | 0.50 to 0.69 |
| Silver | 0.71 to 0.93 | 1.04 to 1.32 | 1.32 to 1.64 | 0.49 to 0.62 | 0.69 to 0.87 |
| Gold | 0.93 to 1.14 | 1.32 to 1.61 | 1.64 to 1.96 | 0.62 to 0.76 | 0.87 to 1.06 |
| Platinum | 1.14 to 1.36 | 1.61 to 1.89 | 1.96 to 2.29 | 0.76 to 0.89 | 1.06 to 1.24 |
| Diamond | 1.36 to 1.57 | 1.89 to 2.18 | 2.29 to 2.61 | 0.89 to 1.03 | 1.24 to 1.43 |
| Elite | 1.57 to 1.79 | 2.18 to 2.46 | 2.61 to 2.93 | 1.03 to 1.16 | 1.43 to 1.61 |
| Titan | 1.79 to 2.00 | 2.46 to 2.75 | 2.93 to 3.25 | 1.16 to 1.30 | 1.61 to 1.80 |
| Apex | 2.00+ | 2.75+ | 3.25+ | 1.30+ | 1.80+ |

## G. Women's anchors as a share of the men's (same multiple-of-bodyweight scale)
| Lift | Bronze anchor | Apex anchor |
| --- | --- | --- |
| Bench Press | 50% | 65% |
| Squat | 67% | 76% |
| Deadlift | 60% | 80% |
| Overhead Press | 57% | 65% |
| Barbell Row | 60% | 67% |
