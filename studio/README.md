# Warfare Studio

Reels as code. Each format is a React template (built with [Remotion](https://www.remotion.dev)); each reel is one entry in `data/reels.json`. Change the data, render, post.

## Templates

| Template | Length | What it is |
| --- | --- | --- |
| `ProgrammeChallenge` | 20 s | Hook, programme cover, the real week plan, the real set screen, the challenge ("Comment IN"), end card |
| `Quiz` | 16 s | Question, three answers, a 3-2-1 countdown asking viewers to comment A, B or C, the reveal, why, source |
| `StudyVersus` | 15 s | A vs B: two bars race to a study's real result, the verdict, the source |

The mannequin comparison reels still come from the separate 3D engine; they are not in here yet.

## Add a reel

Add an entry to `data/reels.json`:

```json
{
  "id": "quiz-protein",
  "template": "Quiz",
  "caption": "Text for the post, hashtags included.",
  "props": {
    "hook": ["Quick quiz.", "Protein.", "Be honest."],
    "question": "…",
    "options": ["…", "…", "…"],
    "answer": 1,
    "why": ["Headline.", "Line two", "Line three"],
    "source": "Author et al. Year · Journal"
  }
}
```

The fields for each template are listed at the top of its file in `src/templates/`.

**Rule:** every number and claim on screen comes from the cited study. Check the paper before adding it.

## Commands

Run these from `studio/`:

```bash
npm install                            # once
npm run studio                         # live preview and editing in the browser
npm run render                         # render every reel
npm run render -- quiz                 # only reels whose id contains "quiz"
npm run render -- versus --still 6     # one PNG per reel at 6 s, for a quick check
```

Videos land in `out/<id>.mp4` (1080×1920, 30 fps, with sound), next to `out/<id>.txt` with the caption. `out/` is not committed.

## Assets

- `public/covers/` programme covers, `public/screens/` real app screens (week plan and set screen per programme)
- `public/audio/bed20.wav` the house sound bed. Pass `"music": "audio/yourtrack.mp3"` in a reel's props to use another track, or `""` for none.
- `public/fonts/`, `public/brand/` type and logo

## Licence

Remotion is free for companies of up to 3 people. Above that it needs a paid company licence: <https://companies.remotion.dev/license>.
