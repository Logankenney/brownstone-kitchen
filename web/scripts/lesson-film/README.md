# Lesson films (Blender, Piper voice, captions)

Logan 2026-12-18 picked Blender 3D films (free, no people on screen), pilot lesson first: "The first grow"
(`web/src/assets/lessons/first-grow.mp4`, `.vtt` captions, `.jpg` poster).

- `scene.py`: the set, built entirely in code with `bpy` 5.3 (`pip install bpy` on Python 3.13): butcher-block counter,
  tiled wall, a glass jar, the starter (rebuilt each frame with its height, dome and bubbles), rubber band, lid, bowl of
  flour, flour sack, scale. Glass passes shadow rays so the starter is lit.
- `shots.py`: the four shots and what changes in each (height, bubbles, day and night light, camera).
  `python shots.py <a|b|c|d> <out dir> <fps>`; shot a at 12 fps, the time-lapse shots at 8 fps. About 11 s a frame
  at 1280x720, 10 samples, on 4 CPU cores (452 frames, about 80 minutes).
- `lines.json` + `vo.py`: the narration, spoken by Piper with the LibriTTS voice (CC BY 4.0, speaker 92, Logan's pick 2026-12-18), one sentence at
  a time so the captions file is timed to the voice.
- `cards.py`: title and end cards and the day chips (Fraunces and Archivo from `../fonts`).
- `assemble.sh`: joins the cards and shots, adds the voice, and makes a review copy with the captions burned in.

The scripts were run from `/tmp/film`; change the paths at their tops to run them elsewhere.
