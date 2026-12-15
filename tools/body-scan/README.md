# Body scan: how the muscle map is made

The 3D figures on Progress → Analytics are drawn by
`src/components/progress/BodyScan3D.tsx` from the files in
`public/progress/body-<figure>*`. This folder holds the scripts that produced
those files, and the three paintings they were made from, so the map can be
rebuilt or changed without starting again.

## What is in a figure

| File | Contents |
|---|---|
| `body-<figure>.bin` | The simplified mesh: positions, normals, texture coordinates, triangles |
| `body-<figure>-base.webp`, `-nrm.webp` | Skin and cloth colour, and fine surface detail, from the original scan |
| `body-<figure>-muscle.webp` | The muscle map's shading on the model's own surface (red = light and dark, green = colour strength, blue = is-a-muscle) |
| `body-<figure>-muscle-ids.png` | The region number of every point of the surface (red = number × 16) |
| `body-<figure>-muscle.json` | The bake's report: how much surface each region has, and how much was left unlabelled (must be 0) |

Region numbers, names and colours live in one place: `src/lib/muscleMap.ts`.
`src/lib/muscleMap.test.ts` checks that table and the baked files against
each other.

## Steps

1. `ext.py`: reads the simplified model (positions, normals, texture coordinates, textures).
2. `assign.py`: a first label per vertex from body position alone (the fallback).
3. `art.py`, `art_side.py`: turn the paintings into brightness, strength and a label per pixel, for the front, back and side views.
4. `bake.py <male|female> <out>`: writes the three `-muscle` files.
   For every point of the surface it uses a painting only where that view
   really sees the point, weighted by how squarely it faces it; the rest is
   filled from the surface itself. Which points are muscle at all is decided
   by anatomy (bare skin of torso, arms and legs; the glutes on the back of
   the shorts), not by where the paint landed, so no gap can be left.

The scripts expect the working layout they were written in (`model/`, `ai/`
beside them) and Python with NumPy and OpenCV. The original 77 MB and 80 MB
scans are not in the repository.

## The paintings

`paintings/` holds the three AI-painted pictures (front and back of each
figure, and both from the side). Their bright colours are labels the scripts
read to tell the muscles apart; they are never shown in the app.
