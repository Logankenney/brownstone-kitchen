# Baker’s Education: lesson films

Logan 2026-12-17: "high level human like rendered videos" to support each lesson of the starter series, which he renamed
from "Create your own baby" to **Let’s Bake** the same day, then to **Baker’s Education** with four courses on 2026-12-18.
One film per lesson; the shot list below covers the first course (Making a Starter). Lesson ids for all four courses are in
`web/src/content/starter.ts`.

## Blender films (Logan 2026-12-18)

Logan chose 3D films rendered in Blender (free, no Artlist credits, no people on screen), one pilot lesson first:
"The first grow". Each film is a title card, rendered shots of the jar on a butcher-block counter with a day chip,
an end card, a voiceover from an open voice (Piper, LibriTTS voice, CC BY 4.0) and an English captions file.
Save `<lesson id>.vtt` beside the film and the player shows the captions, on by default.

After Logan's "start the films" (2026-12-19), all 20 lessons have a film: the pilot plus 19 more made by the same set and
voice (speaker 92). Each is a title card, four rendered shots with a chip naming the step, an end card pointing to the next
lesson, about 30 to 45 seconds. The scripts are in `web/scripts/lesson-film/` (`lessons.py` holds every film's narration and
shots, `studio.py` the props, `film.py` runs it). The hands-and-window look below was the brief for filmed AI clips; the
Blender films keep the counter, jar and props but show no hands.

## How a film reaches the site

Save the finished film as `web/src/assets/lessons/<lesson id>.mp4` (H.264, 1920×1080, under about 15 MB) and, if you
like, a poster frame as `<lesson id>.jpg`. The lesson page shows a player under its heading. A lesson with no file shows
no player, so films can land one at a time. Lesson ids are in `web/src/content/starter.ts`.

## The look (same in every film)

- One small New York apartment kitchen at soft window light, late morning: butcher-block counter, white subway tile,
  a window with a brownstone across the street, a little winter light. Warm, true colours, shallow depth of field.
- The same props throughout: a 1 litre clear wide-mouth glass jar, a rubber band, a small digital scale reading grams,
  a cloth over the jar, a bag of whole rye flour and one of unbleached bread flour, a wooden spoon and a small spatula.
- Realistic, unhurried hands of one baker in a linen apron; over-the-shoulder and hands shots only, no face, so no one
  needs a release and nothing looks uncanny. No text, logos or brand names in the picture; titles are added in the edit.
- Each film: a title card ("Let’s Bake · Lesson N · <title>", Fraunces on oat), four 8 second shots, a narrated voice-over
  taken from the lesson's own lead and steps, a quiet acoustic bed, and an end card pointing to the next lesson.
  About 35 to 40 seconds.

## Shot list

| # | Lesson (id) | Shots (8 s each) |
|---|---|---|
| 1 | Meet your baby (`meet-your-baby`) | Flour falling through window light, macro; a jar of lively starter, bubbles rising in the glass, slow push-in; a spoon pulling up a stretchy, webby strand; the jar on the windowsill, cloth on, the street soft behind it |
| 2 | Two ways to begin (`two-ways-to-begin`) | The kit laid out on the counter, hands placing each piece; rye flour and water weighed onto the scale; dried starter flakes tipped from a paper packet into a small bowl; the jar set on top of the fridge, oven light glowing nearby |
| 3 | The first grow (`first-grow`) | Day 1 mix: flour and water stirred, sides scraped, band slid to the level; time-lapse feel of days 2 to 5, the jar quiet, a hand lifting the cloth to check; day 7 bubbles and a clear rise above the band; flakes softening in water, then flour stirred in |
| 4 | Transfer, measuring and discard (`transfer-measure-discard`) | Crusty old jar beside a clean one; tare, spoon in starter, tare, flour, tare, water, readouts visible; band moved to the new level; discard scraped into a lidded fridge jar |
| 5 | Each rise, and managing fermentation (`each-rise`) | Time-lapse of a rise, dome and slow fall against the band; three jars side by side at 1:1:1, 1:2:2, 1:5:5 rising at different speeds; the jar going into the fridge door; a thin layer spread on baking paper to dry, then crumbled into a jar |
| 6 | Using the extras (`using-the-extras`) | Pancake batter going bubbly, pancakes flipped in a buttered pan; cracker dough rolled thin, brushed, salted and scored; crackers snapped apart on the tray; chocolate chip cookies coming out of the oven |
| 7 | Checking and monitoring (`checking-and-monitoring`) | The one-minute check: look, lift, smell; grey hooch on top poured off; a pencil writing one line in a notebook beside the jar (the baby journal); the jar moved to a clean one at the weekly check |
| 8 | Ready, and your first bake (`ready-and-first-bake`) | A doubled, domed starter at its peak; the float test, a spoonful bobbing in a glass of water; a levain mixed in a small bowl; a crackling boule pulled from a Dutch oven, steam rising |

Lesson 7 must not show mould; describe it in the voice-over only.

## Making them (Artlist connector)

- Shots: text to video, 1080p, 16:9, 8 s, no generated audio (the voice-over and music go on in the edit). The first
  frame of shot 1 is a still made once and reused as a reference so the kitchen and jar stay the same across films.
- Voice-over: one warm, plain-spoken voice for all eight, from the lesson's own copy.
- Price quoted 2026-12-17: about 1,000 credits per 8 s 1080p shot (Veo 3.1 Fast, no audio), so about 4,000 a film and
  32,000 for all eight, before voice-over and retakes. The account had no credits and no free generations that day.
