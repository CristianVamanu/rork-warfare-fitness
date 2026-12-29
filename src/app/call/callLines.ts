/**
 * What he says on /call. Every line sits in /public/call/voice.mp3:
 * a = where it starts, d = how long it lasts, c = captions with the second
 * each one appears. Seconds throughout.
 */
interface Line { a: number; d: number; c: [at: number, words: string][] }

export const LINES = {
  h1: { a: 0.0, d: 2.112, c: [[0, "Hello?"], [0.88, "Hello?"], [1.26, "Can you hear me?"]] },
  h2: { a: 2.412, d: 2.326, c: [[0, "It's you."], [0.98, "One year from now."]] },
  h3: { a: 5.038, d: 1.788, c: [[0, "I don't have much time,"], [1.06, "so listen."]] },
  h4: { a: 7.126, d: 5.029, c: [[0, "I remember this exact moment."], [1.8, "You, on your phone,"], [3.24, "telling yourself you'll start on Monday."]] },
  h5: { a: 12.454, d: 1.952, c: [[0, "You've said that a lot of"], [1.24, "Mondays."]] },
  h6: { a: 14.706, d: 2.772, c: [[0, "Wait."], [0.52, "I'm losing you."], [1.62, "Don't hang up."], [2.42, "Don't..."]] },
  r1: { a: 17.778, d: 1.432, c: [[0, "You still there?"], [0.92, "Good."]] },
  r2: { a: 19.51, d: 3.735, c: [[0, "Look at that clock."], [1.06, "You stayed."], [2.1, "Most people hang up on themselves."]] },
  r3: { a: 23.545, d: 2.837, c: [[0, "So tell me the truth."], [1.22, "What stopped you last time?"]] },
  nag: { a: 26.682, d: 3.089, c: [[0, "Come on."], [0.58, "Say something."], [1.28, "I haven't got all night."]] },
  at: { a: 30.071, d: 4.757, c: [[0, "No time."], [1.04, "Yeah, I said that too."], [2.78, "Then I looked at how long"], [3.62, "I spend on this phone."]] },
  ap: { a: 35.129, d: 9.25, c: [[0, "No plan."], [0.72, "Same."], [1.6, "I'd walk in,"], [2.36, "do some curls,"], [3.3, "and go home."], [4.3, "Then I got told what to"], [5.22, "do, every single day."], [7.0, "That was it."], [8.08, "That was the whole thing."]] },
  aq: { a: 44.679, d: 4.552, c: [[0, "At least you're honest."], [1.22, "I quit too."], [2.14, "I just started again,"], [2.98, "one more time than I quit."]] },
  b1: { a: 49.531, d: 1.817, c: [[0, "I'm sending you something."], [1.18, "Fill it in."]] },
  b2: { a: 51.648, d: 1.983, c: [[0, "And don't make me call you"], [1.36, "again."]] },
  dec: { a: 53.931, d: 2.323, c: [[0, "Really?"], [0.46, "You just declined yourself."], [1.72, "Pick up."]] },
  hung: { a: 56.554, d: 2.122, c: [[0, "Don't do that again."], [1.34, "Listen to me."]] },
  gf: { a: 58.976, d: 2.446, c: [[0, "Good."], [0.52, "The stairs get easier."], [1.72, "You'll see."]] },
  gm: { a: 61.722, d: 2.274, c: [[0, "Good."], [0.68, "You're going to need new shirts."]] },
  gg: { a: 64.296, d: 3.263, c: [[0, "Good."], [0.8, "You'll stop running out of breath"], [2.04, "tying your shoes."]] },
  ph: { a: 67.859, d: 2.216, c: [[0, "At home."], [1.0, "No excuses, then."]] },
  pg: { a: 70.374, d: 3.065, c: [[0, "The gym."], [1.1, "Nobody's looking at you in there."], [2.4, "Trust me."]] },
  ln: { a: 73.74, d: 2.484, c: [[0, "That's fine."], [1.22, "Nobody starts fit."]] },
  ly: { a: 76.524, d: 2.146, c: [[0, "Good."], [0.58, "Then we skip the easy part."]] },
  end: { a: 78.969, d: 3.017, c: [[0, "There it is."], [0.78, "Day one."], [1.56, "This is where you start."]] },
  not: { a: 82.286, d: 3.225, c: [[0, "Not today."], [1.36, "Yeah."], [1.86, "That's what I said,"], [2.56, "too."]] },
  dec2: { a: 85.811, d: 3.169, c: [[0, "Again?"], [0.76, "Fine."], [1.28, "Don't talk."], [2.08, "Just fill this in."]] },
  hung2: { a: 89.28, d: 2.695, c: [[0, "Twice."], [0.64, "Alright."], [1.42, "You know where I am."]] },
} satisfies Record<string, Line>;

export type LineKey = keyof typeof LINES;
