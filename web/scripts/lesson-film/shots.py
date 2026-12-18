import sys, os, math, time
sys.path.insert(0, os.path.dirname(__file__))
import scene as S
import bpy

H0 = S.BASE + .028           # day-one level
def smooth(x): x = max(0, min(1, x)); return x * x * (3 - 2 * x)
def lerp(a, b, u): return a + (b - a) * u
def daylight(days):           # 1 at noon, low at night
    return .35 + .65 * (.5 - .5 * math.cos(2 * math.pi * days))

SHOTS = {  # seconds
    'a': 14.0, 'b': 17.0, 'c': 8.0, 'd': 10.5,
}

def state(shot, t):
    D = SHOTS[shot]; u = t / D
    if shot == 'a':
        h, dome, lump, act, light = H0, .0012, .3, .12, 1.0
        cam = (lerp(-.05, -.02, smooth(u)), lerp(-.66, -.50, smooth(u)), lerp(.12, .095, smooth(u))); tgt = (0, 0, .05)
    elif shot == 'b':
        rise = smooth((u - .3) / .28) - .8 * smooth((u - .62) / .3)
        h = H0 * (1 + .04 * smooth(u / .3) + .72 * rise)
        dome, lump, act = .002 + .004 * rise, .4 + rise, .15 + .75 * rise
        light = daylight(.5 + 2 * u)
        a = math.radians(lerp(-28, 6, smooth(u))); r = .55
        cam = (r * math.sin(a), -r * math.cos(a), .10); tgt = (0, 0, .055)
    elif shot == 'c':
        h, dome, lump, act = H0 * (1.04 - .02 * u), .0008, .2, .06
        light = daylight(.5 + 2 * u)
        cam = (lerp(.03, .0, u), -.42, lerp(.2, .19, u)); tgt = (0, 0, .045)
    else:
        amp = [.45, .75, 1.08]; k = min(2, int(u * 3)); v = u * 3 - k
        rise = amp[k] * (smooth(v / .7) - (.0 if k == 2 else .85 * smooth((v - .72) / .28)))
        h = H0 * (1 + rise); dome, lump, act = .002 + .006 * rise, .5 + rise, .2 + .75 * min(1, rise)
        light = daylight(.5 + 3 * u)
        cam = (lerp(.06, .02, smooth(u)), lerp(-.7, -.55, smooth(u)), lerp(.1, .085, smooth(u))); tgt = (0, 0, lerp(.055, .07, smooth(u)))
    return h, dome, lump, act, light, cam, tgt

def render(shot, out, fps, start=0, step=1, only=None):
    sc, s, key, fill, cam = S.build(); S.band(H0 + .001)
    world = sc.world.node_tree.nodes['Background']
    n = int(round(SHOTS[shot] * fps)); os.makedirs(out, exist_ok=True)
    frames = only if only is not None else range(start, n, step)
    for f in frames:
        p = f'{out}/{shot}_{f:04d}.png'
        if os.path.exists(p): continue
        t = f / fps; h, dome, lump, act, light, cpos, tgt = state(shot, t)
        S.shape_starter(s, h, dome, lump, t)
        s.data.materials[0].node_tree.nodes['activity'].outputs[0].default_value = act
        key.data.energy = 34 * light; key.data.color = (1, lerp(.78, .9, light), lerp(.6, .78, light))
        fill.data.energy = 7 * (.6 + .4 * light); world.inputs['Strength'].default_value = .12 * (.5 + .5 * light)
        S.aim(cam, cpos, tgt)
        sc.render.filepath = p; t0 = time.time(); bpy.ops.render.render(write_still=True)
        print(f'{shot} {f}/{n} {time.time() - t0:.1f}s', flush=True)

if __name__ == '__main__':
    shot, out, fps = sys.argv[1], sys.argv[2], float(sys.argv[3])
    start = int(sys.argv[4]) if len(sys.argv) > 4 else 0; step = int(sys.argv[5]) if len(sys.argv) > 5 else 1
    only = [int(x) for x in os.environ['ONLY'].split(',')] if os.environ.get('ONLY') else None
    render(shot, out, fps, start, step, only)
