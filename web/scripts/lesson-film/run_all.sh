#!/bin/bash
# Render every lesson film in order: narration, cards, frames, assembly, then copy out.
cd /tmp/film/scripts; PY=/tmp/blend/venv/bin/python; OUT=/mnt/project-files/brownstone-site/bakers-education/films
for l in "$@"; do
  [ -f /tmp/film/out/$l/$l.mp4 ] && continue
  $PY film.py vo $l && $PY film.py cards $l || { echo "FAIL vo $l"; continue; }
  for s in 0 1 2 3; do $PY film.py render $l $s 2>&1 | grep -E "^$l|Error|Traceback" ; done
  $PY film.py assemble $l && cp /tmp/film/out/$l/$l.mp4 /tmp/film/out/$l/$l-captioned.mp4 /tmp/film/out/$l/$l.vtt /tmp/film/out/$l/$l.jpg $OUT/ && echo "DONE $l $(date +%H:%M)"
done
