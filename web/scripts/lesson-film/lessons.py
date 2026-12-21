# Baker's Education lesson films: what each film says and shows. One entry per lesson, four shots each.
# A shot is (narration, day/label chip or None, builder). A builder makes the set and returns update(u, t),
# called for every frame with u = 0..1 through the shot and t = seconds.
import math, bpy
import studio as T
from studio import smooth, lerp, lerp3, aim
import scene as S

H0 = .028
def jar_shot(level=H0, cam0=(0, -.6, .11), cam1=(0, -.5, .095), tgt=(0, 0, .05), act=.3, rise=None, days=None, label=None, x=0):
    """The usual: one jar on the counter, the camera easing in. rise(u) gives the height factor, days(u) the day count."""
    def build(c):
        j = T.Jar(x=x, level=level)
        if label: j.label(label)
        def up(u, t):
            k = rise(u) if rise else 1
            j.set(level * k, .0015 + .006 * (k - 1), .3 + (k - 1), act * (1 if not rise else min(1, .15 + (k - 1))), t)
            if days: T.daylight(c, days(u))
            aim(c, lerp3(cam0, cam1, smooth(u)), tgt)
        return up
    return build

def cycle(u, n=1, amp=1.0):
    """n rise-and-fall cycles of a fed starter."""
    k = min(n - 1, int(u * n)); v = u * n - k
    return 1 + amp * (smooth(v / .6) - .85 * smooth((v - .65) / .35))

def counter_shot(make, cam0, cam1, tgt, extra=None):
    def build(c):
        objs = make(c)
        def up(u, t):
            if extra: extra(c, objs, u, t)
            aim(c, lerp3(cam0, cam1, smooth(u)), tgt)
        return up
    return build

# ---------------- Making a Starter ----------------
L = {}

L['meet-your-baby'] = dict(course='Making a Starter', n=1, title='Meet your baby', sub='What lives in the jar, and why it makes bread rise', shots=[
  ("A sourdough starter is flour and water that wild yeast and friendly bacteria have moved into.", None,
   jar_shot(act=.8, rise=lambda u: 1.7, cam0=(-.25, -.55, .12), cam1=(.1, -.5, .1))),
  ("The yeast makes the gas that lifts the loaf. The bacteria make the acids that give sourdough its tang, and help the bread keep.", None,
   jar_shot(act=.9, rise=lambda u: 1.75, cam0=(0, -.3, .085), cam1=(0, -.22, .08), tgt=(0, 0, .065))),
  ("A whole loaf needs only 50 to 100 grams of it. The rest lives on in the jar.", None,
   counter_shot(lambda c: (T.Jar(x=-.08).set(H0 * 1.6, .008, .8, .8), T.board((.12, .03)), T.boule((.12, .03, .018))),
                (-.05, -.75, .16), (.02, -.62, .13), (.03, 0, .05))),
  ("For the first week or two it is moody, and needs feeding on a schedule. That is why we call it the baby.", None,
   jar_shot(rise=lambda u: cycle(u, 2, .7), days=lambda u: .5 + 2 * u, act=.6, cam0=(.2, -.55, .1), cam1=(-.05, -.52, .1))),
])

def kit(c):
    j = T.Jar(x=-.1, level=0, band=False, starter=False); T.scale(.12, .02); T.spoon((.01, -.12, .004), (0, 0, math.radians(30)))
    T.bowl(-.3, .15); return j
L['two-ways-to-begin'] = dict(course='Making a Starter', n=2, title='Two ways to begin', sub='From new, or from our dried ancient starter', shots=[
  ("The kit is small. A clear jar of about one liter, a kitchen scale that reads in grams, a spoon, a rubber band, and a loose lid.", None,
   counter_shot(kit, (-.15, -.8, .22), (.05, -.7, .18), (0, 0, .04))),
  ("To start from new, use whole rye or whole wheat flour, and lukewarm water you would happily drink.", 'From new',
   counter_shot(lambda c: (T.bowl(0, 0), T.glass_of_water((.15, .02), float_blob=False)), (-.1, -.5, .32), (.05, -.44, .27), (.06, 0, .03))),
  ("Or wake our dried ancient starter. It is a grown culture dried into flakes, and it usually rises within three to seven days.", 'Or from flakes',
   counter_shot(lambda c: (T.flakes((0, 0, 0)), T.small_jar((.13, .05, 0))), (0, -.35, .2), (.03, -.3, .16), (.04, 0, .02))),
  ("Either way, find a warm spot, 75 to 80 degrees. On top of the fridge, or in the oven with only the light on.", None,
   jar_shot(rise=lambda u: 1 + .15 * smooth(u), act=.3)),
])

L['first-grow'] = None   # the pilot, already made

def scale_shot(c):
    j = T.Jar(x=0, y=.015, level=0, band=False, lid=False); j.root.location.z = .027
    d = T.scale(0, 0, '0 g'); return j, d
def scale_up(c, objs, u, t):
    j, d = objs; steps = [(0, '0 g', 0), (.25, '50 g', 1), (.5, '0 g', 1), (.62, '50 g', 1.5), (.78, '0 g', 1.5), (.88, '50 g', 2)]
    txt, k = '0 g', 0
    for at, s, kk in steps:
        if u >= at: txt, k = s, kk
    T.set_text(d, txt); j.set(max(.004, .0095 * k), .001, .2, .1, t)
L['transfer-measure-discard'] = dict(course='Making a Starter', n=4, title='Transfer, measuring and discard', sub='Moving day, weighing every feed, and the discard', shots=[
  ("Every week or two, and whenever the jar looks crusty, move your starter to a clean jar.", 'Moving day',
   counter_shot(lambda c: (T.Jar(x=-.06, level=H0).crust(H0), T.Jar(x=.07, level=0, band=False, starter=False, lid=False)), (0, -.6, .12), (0, -.5, .1), (0, 0, .05))),
  ("Put the clean jar on the scale and zero it. Add the starter you are keeping, zero again, then the flour, then the water.", 'Weigh every feed',
   counter_shot(scale_shot, (0, -.52, .34), (0, -.45, .3), (0, -.04, .045), scale_up)),
  ("Stir until no dry flour is left, scrape down the sides, and mark the level with the band.", None,
   jar_shot(cam0=(0, -.4, .09), cam1=(0, -.34, .075), tgt=(0, 0, .035), act=.1)),
  ("What you take out is the discard. In the first week, throw it away. Once it is grown, keep it in the fridge for crackers, pancakes and cookies.", 'The discard',
   counter_shot(lambda c: (T.Jar(x=-.06, level=H0 * 1.4).set(H0 * 1.4, .004, .5, .5), T.crackers((.16, -.02, 0), 3, 3)), (-.05, -.6, .16), (.03, -.55, .14), (.04, 0, .04))),
])

def three_jars(c):
    js = [T.Jar(x=x, level=H0 * .8) for x in (-.1, 0, .1)]; return js
def three_up(c, js, u, t):
    for j, speed in zip(js, (2.2, 1.5, 1.0)):
        v = min(1, u * speed); k = 1 + 1.1 * smooth(v / .7) - (.8 * smooth((v - .8) / .2) if speed > 1.2 else 0)
        j.set(H0 * .8 * k, .006 * (k - 1), .3 + (k - 1), .15 + .6 * (k - 1), t)
    T.daylight(c, .3 + u * .5)
L['each-rise'] = dict(course='Making a Starter', n=5, title='Each rise, and managing fermentation', sub='Rise, peak and fall, and the three dials',
  captions={'one to one to one': '1:1:1', 'one to two to two': '1:2:2', 'one to five to five': '1:5:5'}, shots=[
  ("After a feed, a starter rises, domes on top, peaks, and slowly falls. The peak is when it is strongest.", None,
   jar_shot(rise=lambda u: cycle(u, 1, 1.0), days=lambda u: .4 + .5 * u, act=.6)),
  ("A bigger feed takes longer to peak. One to one to one peaks in four to six hours, one to two to two in six to eight, and one to five to five in ten to twelve.", '1:1:1   1:2:2   1:5:5',
   counter_shot(three_jars, (0, -.75, .13), (0, -.68, .12), (0, 0, .05), three_up)),
  ("Warmth is the second dial. Warmer is faster and milder. Cooler is slower and sharper.", None,
   jar_shot(rise=lambda u: cycle(u, 2, .9), days=lambda u: .5 + 2 * u, act=.6, cam0=(-.2, -.55, .1), cam1=(.15, -.52, .1))),
  ("If you bake once a week or less, the fridge is the third dial. Feed it, leave it out an hour or two, then keep it cold and feed it about once a week.", 'In the fridge',
   lambda c: (T.fridge_set(c), jar_shot(act=.2, cam0=(0, -.45, .12), cam1=(0, -.38, .1))(c))[1]),
])

L['using-the-extras'] = dict(course='Making a Starter', n=6, title='Using the extras', sub='Discard pancakes, crackers and cookies', shots=[
  ("Discard has little rising power, but plenty of flavor. Kept in the fridge, it is good for a week.", 'The discard jar',
   jar_shot(level=H0 * 1.3, act=.4, cam0=(.1, -.5, .11), cam1=(-.04, -.45, .1))),
  ("Pancakes: mix discard with an egg, milk, flour, a little sugar, baking soda and butter. Rest ten minutes, then cook until bubbles break on top.", 'Pancakes',
   counter_shot(lambda c: T.pancakes((0, 0, 0)), (-.1, -.42, .2), (.06, -.38, .17), (0, 0, .03))),
  ("Crackers: roll the dough very thin, brush with olive oil, scatter flaky salt, score into squares, and bake at 350 until golden.", 'Crackers',
   counter_shot(lambda c: (T.tray((0, 0, 0)), T.crackers((0, 0, .001), 6, 4)), (-.05, -.42, .3), (.05, -.36, .25), (0, 0, .01))),
  ("Chocolate chip cookies: cream butter and brown sugar, add a yolk and discard, fold in flour and chocolate, chill an hour, and bake.", 'Cookies',
   counter_shot(lambda c: (T.tray((0, 0, 0), .32, .24), T.cookies((0, 0, .006))), (.08, -.42, .26), (-.04, -.36, .2), (0, 0, .01))),
])

def hooch_jar(c):
    j = T.Jar(level=H0); j.set(H0, .0, .1, .05); j.hooch(H0); return j
def crust_jar(c):
    j = T.Jar(level=H0); j.set(H0, .0, .1, .05); j.crust(H0); return j
L['checking-and-monitoring'] = dict(course='Making a Starter', n=7, title='Checking and monitoring', sub='A one-minute daily check, and the signs to catch early', shots=[
  ("Once a day, look: how far above the band is it, and are there bubbles all the way through? Then write one line in the baby journal.", 'Daily check',
   counter_shot(lambda c: (T.Jar(x=-.05).set(H0 * 1.8, .008, .8, .8), T.notebook((.15, .02, 0), math.radians(-12))), (0, -.65, .2), (.03, -.58, .17), (.04, 0, .04))),
  ("Grey liquid on top is hooch. It means hungry. Pour it off or stir it in, then feed.", 'Liquid on top',
   counter_shot(hooch_jar, (0, -.42, .13), (0, -.36, .12), (0, 0, .04))),
  ("A dry crust means it needs covering better. Scrape it off, move it to a clean jar, and feed.", 'A dry crust',
   counter_shot(crust_jar, (.05, -.4, .14), (-.03, -.36, .13), (0, 0, .04))),
  ("Fuzzy mold, or pink, orange or red streaks, mean start again. A healthy jar smells of yogurt, apples or beer.", None,
   jar_shot(rise=lambda u: 1.8, act=.9, cam0=(-.1, -.5, .11), cam1=(0, -.45, .1))),
])

def float_shot(c):
    return T.glass_of_water((0, 0), sink=0)
L['ready-and-first-bake'] = dict(course='Making a Starter', n=8, title='Ready, and your first bake', sub='How to tell it is grown up', shots=[
  ("Your starter is ready when it doubles within four to eight hours of a feed, three days in a row, full of bubbles and domed at the peak.", 'Ready',
   jar_shot(rise=lambda u: 1 + 1.05 * smooth(u / .8), days=lambda u: .45 + .4 * u, act=.9)),
  ("The float test: drop a teaspoon at its peak into water. If it floats, it is full of gas. Trust the rise more than the float.", 'The float test',
   counter_shot(float_shot, (0, -.3, .09), (0, -.25, .085), (0, 0, .06))),
  ("For your first loaf, keep some back and feed it, so the baby lives on. The first loaves may be a little dense. They get better as it grows stronger.", 'Your first loaf',
   counter_shot(lambda c: (T.board((0, 0)), T.boule((0, 0, .018))), (-.15, -.5, .22), (.08, -.45, .2), (0, 0, .05))),
  ("And every baby needs a name. Pass the check-in, and print its birth certificate.", 'Name it',
   jar_shot(rise=lambda u: 1.9, act=.9, label='Baby Dough', cam0=(0, -.42, .1), cam1=(0, -.36, .095), tgt=(0, -.04, .085))),
])

# ---------------- Making our Ancient Starter ----------------
L['what-makes-it-ancient'] = dict(course='Making our Ancient Starter', n=1, title='What makes it ancient', sub='A starter kept alive for years', shots=[
  ("A starter never has to die. Keep back a spoonful, feed it, and the same yeast and bacteria carry on for years.", None,
   jar_shot(rise=lambda u: cycle(u, 3, .9), days=lambda u: .5 + 3 * u, act=.7)),
  ("Over time a kept starter settles. It rises on a steady clock, and shrugs off the odd missed feed.", None,
   jar_shot(rise=lambda u: 1.8, act=.85, cam0=(.2, -.5, .1), cam1=(-.1, -.48, .1))),
  ("Our ancient starter is the one every Brownstone Kitchen loaf is raised with, dried into flakes so it can sleep in a jar.", 'Dried flakes',
   counter_shot(lambda c: (T.small_jar((-.07, .03, 0)), T.flakes((.07, -.02, 0))), (0, -.4, .18), (.02, -.34, .15), (0, 0, .03))),
  ("Dried, it needs no feeding and no fridge. And it is the best insurance a baker has.", None,
   counter_shot(lambda c: (T.Jar(x=-.09).set(H0 * 1.7, .006, .7, .8), T.small_jar((.08, .02, 0))), (-.05, -.6, .13), (.05, -.55, .12), (0, 0, .05))),
])

def sheet_shot(dry_from, dry_to):
    def make(c):
        T.tray((0, 0, 0), .4, .3); return T.dried_sheet((0, 0, 0), .32, .22)
    def ex(c, o, u, t): T.dry(o, lerp(dry_from, dry_to, u)); T.daylight(c, .5 + 2 * u)
    return make, ex
mk, ex = sheet_shot(0, 0)
mk2, ex2 = sheet_shot(0, 1)
L['drying-the-starter'] = dict(course='Making our Ancient Starter', n=2, title='Drying it, the way we do', sub='Spread thin, dry slowly, crumble and seal', shots=[
  ("Feed your starter and use it at its peak. Spread it on baking paper as thin as you can, about one millimeter.", 'Spread it thin',
   counter_shot(mk, (0, -.62, .4), (0, -.55, .34), (0, 0, 0), ex)),
  ("Leave it uncovered at room temperature, out of the sun, for one to three days. No oven: heat kills it.", 'Days 1 to 3',
   counter_shot(mk2, (-.12, -.6, .38), (.1, -.56, .36), (0, 0, 0), ex2)),
  ("When it snaps cleanly, break it into flakes by hand, or pulse it to a coarse powder.", 'Crumble it',
   counter_shot(lambda c: (T.tray((0, 0, 0), .4, .3), T.flakes((0, 0, .004), 260, .09)), (0, -.38, .24), (0, -.32, .2), (0, 0, .006))),
  ("Seal it in a clean, dry jar, and write the date and your starter's name on it.", 'Seal and label',
   counter_shot(lambda c: (T.small_jar((0, 0, 0)), T.flakes((.12, -.03, 0), 60, .03)), (0, -.36, .14), (0, -.3, .12), (0, 0, .045))),
])

def waking(c):
    j = T.Jar(level=.012); return j
def waking_up(c, j, u, t):
    k = 1 if u < .35 else 1 + 1.2 * smooth((u - .55) / .4)
    j.set(.012 if u < .2 else .02 * k, .006 * (k - 1), .3 + (k - 1), .05 + .7 * smooth((u - .4) / .5), t); T.daylight(c, .5 + 5 * u)
L['waking-the-flakes'] = dict(course='Making our Ancient Starter', n=3, title='Waking the flakes', sub='Dried starter back to a lively jar', shots=[
  ("Day one: stir five grams of flakes into 25 grams of lukewarm water, and let them soften for 30 minutes.", 'Day 1',
   counter_shot(lambda c: (T.flakes((-.08, 0, 0), 50, .02), T.glass_of_water((.06, 0), float_blob=False)), (0, -.5, .17), (0, -.44, .15), (-.01, 0, .045))),
  ("Stir in 25 grams of flour, mark the level, cover loosely, and keep it warm.", None,
   jar_shot(level=.012, act=.05, cam0=(0, -.45, .1), cam1=(0, -.38, .08), tgt=(0, 0, .03))),
  ("From day three, keep 50 grams, discard the rest, and feed 50 grams of flour and 50 of water each day. Most packets are rising within three to seven days.", 'Days 3 to 7',
   counter_shot(waking, (0, -.55, .11), (0, -.48, .1), (0, 0, .045), waking_up)),
  ("Once it doubles within eight hours of a feed, it is awake. Move it to a clean jar, and carry on.", 'Awake',
   jar_shot(rise=lambda u: 2.0, act=.9)),
])

def shelf(c):
    import scene as S2
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, .1, .0)); s = bpy.context.active_object; s.scale = (.7, .35, .01); s.data.materials.append(S2.wood_light())
    return [T.small_jar((x, .05, .005)) for x in (-.12, 0, .12)]
L['keeping-and-sharing'] = dict(course='Making our Ancient Starter', n=4, title='Keeping a spare, and passing it on', sub='Where to keep dried starter, and how to share it', shots=[
  ("Keep dried starter in a cool, dark, dry cupboard, in a jar that seals tight. It keeps for many months, and longer in the freezer.", 'A cool, dry cupboard',
   counter_shot(shelf, (-.1, -.55, .15), (.08, -.5, .13), (0, .05, .05))),
  ("Make a fresh batch every few months from your lively jar, so your spare is always recent.", None,
   counter_shot(lambda c: (T.Jar(x=-.09).set(H0 * 1.7, .006, .7, .8), T.small_jar((.08, .02, 0))), (.05, -.6, .13), (-.04, -.55, .12), (0, 0, .05))),
  ("A spoonful of flakes in a little bag makes a good gift.", 'Passing it on',
   counter_shot(lambda c: (T.packet((-.06, 0, 0), .2), T.packet((.07, .03, 0), -.15)), (0, -.35, .3), (0, -.3, .26), (0, 0, 0))),
  ("Write on it the date, the starter's name, and the waking steps. Every starter you give away carries the same life as yours.", None,
   counter_shot(lambda c: (T.packet((0, 0, 0), 0), T.flakes((.12, .02, 0), 40, .025)), (0, -.25, .22), (0, -.2, .19), (0, 0, 0))),
])

# ---------------- Starter Maintenance ----------------
L['feeding-rhythm'] = dict(course='Starter Maintenance', n=1, title='Your feeding rhythm', sub='Counter or fridge, which feed, and keeping it small',
  captions={'one to one to one': '1:1:1', 'one to two to two': '1:2:2', 'one to five to five': '1:5:5'}, shots=[
  ("If you bake most days, keep your starter on the counter and feed it once or twice a day.", 'On the counter',
   jar_shot(rise=lambda u: cycle(u, 2, .9), days=lambda u: .5 + 2 * u, act=.7)),
  ("If you bake once a week or less, keep it in the fridge and feed it about once a week.", 'In the fridge',
   lambda c: (T.fridge_set(c), jar_shot(act=.2, cam0=(.05, -.45, .12), cam1=(-.03, -.38, .1))(c))[1]),
  ("Pick the feed by the clock. One to one to one peaks in four to six hours, one to two to two in six to eight, one to five to five overnight.", '1:1:1   1:2:2   1:5:5',
   counter_shot(three_jars, (0, -.75, .13), (0, -.68, .12), (0, 0, .05), three_up)),
  ("Keep it small. 20 grams fed 20 of flour and 20 of water is plenty between bakes.", 'Keep it small',
   counter_shot(scale_shot, (0, -.52, .34), (0, -.45, .3), (0, -.04, .045), lambda c, o, u, t: (T.set_text(o[1], '60 g'), o[0].set(.012, .002, .3, .3, t)))),
])

def from_fridge(c):
    j = T.Jar(level=H0 * .8); return j
def ff_up(c, j, u, t):
    k = 1 + 1.05 * smooth((u - .25) / .7); j.set(H0 * .8 * k, .007 * (k - 1), .3 + (k - 1), .1 + .7 * (k - 1), t)
    w = smooth(u / .4); c.key.data.color = (lerp(.82, 1, w), lerp(.9, .88, w), lerp(1, .76, w))
L['getting-ready-to-bake'] = dict(course='Starter Maintenance', n=2, title='Getting ready to bake', sub='From the fridge to full strength', shots=[
  ("A starter straight from the fridge is sleepy.", 'From the fridge',
   lambda c: (T.fridge_set(c), jar_shot(act=.1, level=H0 * .8, cam0=(0, -.45, .1), cam1=(0, -.4, .09))(c))[1]),
  ("The morning before you bake, take it out, keep 20 grams, and feed it one to two to two with lukewarm water.", 'The day before',
   counter_shot(from_fridge, (0, -.55, .11), (0, -.48, .1), (0, 0, .05), ff_up)),
  ("By evening, if it has doubled, it is ready. If not, feed it again and give it the night.", 'Evening',
   jar_shot(rise=lambda u: 2.0, days=lambda u: .75 + .1 * u, act=.9)),
  ("And before the starter goes into the dough, always put a spoonful back in the jar and feed it. That is next week's bread.", 'Keep some back',
   counter_shot(lambda c: (T.Jar(x=-.08, level=.01).set(.01, .001, .2, .2), T.spoon((.08, -.02, .004), (0, 0, math.radians(-40))), T.board((.25, .1)), T.boule((.25, .1, .018))),
                (-.05, -.7, .18), (.05, -.62, .16), (.05, 0, .04))),
], captions={'one to two to two': '1:2:2'})

L['weekly-care'] = dict(course='Starter Maintenance', n=3, title='Weekly care', sub='Five minutes once a week', shots=[
  ("Once a week, move your starter to a clean jar, and wash the old one in hot, soapy water.", 'Clean jar',
   counter_shot(lambda c: (T.Jar(x=-.06, level=H0).crust(H0), T.Jar(x=.07, level=0, band=False, starter=False, lid=False)), (.05, -.6, .12), (-.03, -.5, .1), (0, 0, .05))),
  ("Look back over the journal. Is it rising as high, and as fast, as last week?", 'The journal',
   counter_shot(lambda c: (T.notebook((0, 0, 0), math.radians(-8)), T.Jar(x=.2, y=.08).set(H0 * 1.8, .008, .8, .8)), (0, -.35, .35), (.03, -.3, .3), (.03, 0, 0))),
  ("Keep the week's discard in a covered jar in the fridge, for crackers, pancakes and cookies.", 'The discard',
   lambda c: (T.fridge_set(c), jar_shot(level=H0 * 1.3, act=.4, cam0=(0, -.45, .12), cam1=(0, -.38, .1))(c))[1]),
  ("And if you have no dried spare yet, make one this week.", 'A spare',
   counter_shot(lambda c: (T.tray((0, 0, 0), .4, .3), T.dried_sheet((0, 0, 0), .32, .22, .8)), (0, -.6, .38), (0, -.55, .34), (0, 0, 0))),
])

def revive(c):
    j = T.Jar(level=.01); return j
def revive_up(c, j, u, t):
    k = cycle(u, 3, .3 + .9 * u); j.set(.012 * k + .003 * u * 3, .004 * (k - 1), .3 + (k - 1), .1 + .7 * u, t); T.daylight(c, .5 + 3 * u)
L['troubles-and-revivals'] = dict(course='Starter Maintenance', n=4, title='Troubles and revivals', sub='What it is telling you, and how to bring it back', shots=[
  ("Nearly every starter problem is hunger, cold or heat. Liquid on top, or a smell of nail polish, means hungry: feed it, and feed it more.", 'Hungry',
   counter_shot(hooch_jar, (0, -.42, .13), (0, -.36, .12), (0, 0, .04))),
  ("Barely rising means too cool. Rising and falling within two hours means too warm, or too small a feed.", 'Too cool, too warm',
   jar_shot(rise=lambda u: cycle(u, 3, .35), days=lambda u: .5 + 3 * u, act=.3)),
  ("To bring back a neglected jar, scrape away the top, take ten grams from the middle, and feed it one to five to five twice a day, somewhere warm.", 'Reviving',
   counter_shot(revive, (0, -.55, .11), (0, -.48, .1), (0, 0, .045), revive_up)),
  ("Most come back in two to four days. Fuzzy mold, or pink or orange streaks, mean start again from your dried spare.", 'Back',
   jar_shot(rise=lambda u: 1.9, act=.9)),
], captions={'one to five to five': '1:5:5'})

# ---------------- Bread Storage ----------------
def cooling(c):
    T.wire_rack((0, 0, 0)); b = T.boule((0, 0, .022)); s = T.steam((0, 0, .1), .5); return s
L['cooling-and-day-one'] = dict(course='Bread Storage', n=1, title='Cooling, and the first day', sub='Wait before you cut, then keep the crust', shots=[
  ("A loaf is still finishing when it leaves the oven. Steam is escaping, and the crumb is still setting.", 'Fresh from the oven',
   counter_shot(cooling, (-.1, -.55, .2), (.05, -.48, .18), (0, 0, .08), lambda c, s, u, t: T.steam_t(s, t))),
  ("Give it at least an hour, better two, on a rack. Cut it too soon and the inside turns gummy.", 'Let it cool',
   counter_shot(lambda c: (T.wire_rack((0, 0, 0)), T.boule((0, 0, .022))), (.15, -.5, .16), (-.05, -.48, .15), (0, 0, .05))),
  ("On the first day it needs nothing at all. Stand it cut side down on a wooden board.", 'Day one',
   counter_shot(lambda c: (T.board((0, 0)), T.boule((0, 0, .018), cut=True, rot=math.radians(90))), (-.05, -.5, .14), (.06, -.45, .12), (0, 0, .05))),
  ("The crust stays crisp, and the cut face keeps the crumb from drying out.", None,
   counter_shot(lambda c: (T.board((0, 0)), T.boule((0, 0, .018), cut=True, rot=math.radians(90))), (.25, -.35, .12), (.3, -.22, .1), (0, 0, .04))),
])

L['counter-not-fridge'] = dict(course='Bread Storage', n=2, title='Counter, box or bag, never the fridge', sub='Where to keep your bread', shots=[
  ("Bread goes stale as its starch slowly firms up, and that happens fastest at fridge temperature. So keep bread on the counter, or in the freezer.", None,
   counter_shot(lambda c: (T.board((0, 0)), T.boule((0, 0, .018))), (-.1, -.55, .2), (.06, -.5, .18), (0, 0, .05))),
  ("A paper bag keeps the crust crisp for a day or two. A linen bag keeps a balance of crust and soft crumb for two to three days.", 'Paper  ·  Linen',
   counter_shot(lambda c: (T.bag((-.12, 0), 'paper', rot=.1), T.bag((.12, 0), 'linen', rot=-.1)), (0, -1.05, .3), (0, -.95, .27), (0, 0, .1))),
  ("A bread box holds a little humidity, and keeps a sourdough three to four days.", 'Bread box',
   counter_shot(lambda c: (T.bread_box((0, .03, 0)), T.boule((0, .02, .015))), (-.12, -.95, .3), (.08, -.86, .27), (0, 0, .09))),
  ("Plastic keeps it soft but turns the crust leathery. And sourdough's acids help it keep for days longer than a yeasted loaf.", 'Plastic',
   counter_shot(lambda c: T.bag((0, 0), 'plastic'), (.08, -.85, .25), (-.05, -.75, .22), (0, 0, .09))),
])

def slices(c):
    T.board((0, 0)); T.boule((.06, .03, .018), cut=True, rot=math.radians(180))
    for i in range(3): T.slice_flat((-.08 + i * .03, -.03 - i * .012, i * .012), rot=math.radians(10 * i))
L['freezing-and-reviving'] = dict(course='Bread Storage', n=3, title='Freezing and bringing it back', sub='The freezer stops staling', shots=[
  ("Freeze what you won't eat in two or three days. Slice it first, so you can take out just what you need.", 'Slice it',
   counter_shot(slices, (-.05, -.45, .2), (0, -.4, .17), (0, 0, .03))),
  ("Wrap it well, press out the air, and label it. It keeps for up to three months.", 'Wrap and label',
   lambda c: (T.fridge_set(c), counter_shot(lambda c2: T.bag((0, 0), 'plastic', .14), (0, -.7, .2), (0, -.62, .18), (0, 0, .06))(c))[1]),
  ("Toast slices straight from frozen. Thaw a whole loaf in its wrapping, so the moisture goes back into the bread.", None,
   counter_shot(lambda c: (T.board((0, 0)), T.boule((0, 0, .018))), (-.05, -.5, .16), (.05, -.45, .14), (0, 0, .05))),
  ("Then splash it with water, and bake it at 350 for ten to fifteen minutes. The crust comes back.", 'Refresh the crust',
   lambda c: (T.oven_glow(c, 60), counter_shot(lambda c2: (T.tray((0, 0, 0)), T.boule((0, 0, .006))), (.1, -.5, .17), (-.03, -.44, .15), (0, 0, .05))(c))[1]),
])

def lineup(c):
    T.board((0, 0), .9, .32); T.boule((-.3, .02, .018)); T.baguette((-.08, .0), .3, math.radians(80)); T.focaccia((.1, .0), .14, .2)
    T.pinwheel((.3, .08)); T.pinwheel((.33, -.01)); T.crackers((.27, -.1, .018), 2, 2, .04)
L['each-of-our-breads'] = dict(course='Bread Storage', n=4, title='How long each of ours keeps', sub='Our rack, once it is home', shots=[
  ("Country sourdough keeps three to four days cut side down, or in a linen bag. Freeze the rest, sliced.", 'Country sourdough',
   counter_shot(lineup, (-.3, -.45, .16), (-.2, -.4, .15), (-.25, 0, .04))),
  ("A baguette is best the day you pick it up. Refresh it in the oven for five minutes the next day.", 'Baguette',
   counter_shot(lineup, (-.12, -.42, .14), (-.04, -.38, .13), (-.08, 0, .02))),
  ("Focaccia keeps a day or two loosely wrapped. Pinwheels are best the same day. Warm either for a few minutes.", 'Focaccia  ·  Pinwheels',
   counter_shot(lineup, (.12, -.42, .17), (.2, -.38, .16), (.2, 0, .02))),
  ("Crackers keep two weeks in an airtight tin. And the last of any loaf makes croutons, breadcrumbs or French toast.", 'Crackers',
   counter_shot(lineup, (.3, -.36, .16), (.29, -.3, .14), (.28, -.06, .02))),
])

ORDER = [k for k in L]
NEXT = {}
for i, k in enumerate(ORDER):
    NEXT[k] = ORDER[i + 1] if i + 1 < len(ORDER) else None
