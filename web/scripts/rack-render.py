# The 3D rack: one Cycles picture of each product standing alone, for the little shelf under each item on the bake list.
# Logan 2026-12-18: "give me an option for more life like 3d renders". The shapes and materials come from product-render.py
# (loaded below without running it); here each product is built once, small, on a shadow catcher with a clear background,
# lit by the same soft window from the left. scripts/pack-rack.py then trims each one and sets it on the shelf's baseline.
# Run: bpyenv/bin/python rack-render.py OUTDIR SIZE SAMPLES [--rustic] [kind ...]   (--rustic: ink outlines, the site's look)
import sys, math, random, os
import bpy, bmesh
from mathutils import Vector

OUT, SIZE, SAMPLES = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
ONLY = [a for a in sys.argv[4:] if not a.startswith('--')]
STYLE = 'rustic' if '--rustic' in sys.argv else 'real'
here = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(here, 'product-render.py')).read()
argv = sys.argv
sys.argv = ['product-render.py', OUT, str(SIZE), str(SIZE), str(SAMPLES), '__none__']   # loads the helpers, renders nothing
G = {'__name__': 'product_render'}
exec(compile(src, 'product-render.py', 'exec'), G)
sys.argv = argv
g = G   # shorthand
reset, mat, box, sphere, cyl, verts, set_verts, lump, subsurf, link, tex_ramp, nodes = (g[k] for k in
    'reset mat box sphere cyl verts set_verts lump subsurf link tex_ramp nodes'.split())


def shelf_studio(target=(0, 0, .5), dist=7.0, elev=14, lens=70, az=-8):
    """A clear background with a shadow catcher for the floor: the product and its own shadow, nothing else."""
    S = bpy.context.scene
    fl = box('floor', 30, 30, .01, mat('floor', (.5, .4, .3), .9)); fl.location.z = -.005; fl.is_shadow_catcher = True
    def area(name, loc, size, energy, col, look=target):
        L = bpy.data.lights.new(name, 'AREA'); L.size = size; L.energy = energy; L.color = col
        o = link(bpy.data.objects.new(name, L)); o.location = loc
        o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
    area('key', (-4.2, -3.6, 4.4), 4.5, 520, (1, .9, .78))     # the window, warm, from the upper left
    area('fill', (4.5, -3.0, 1.8), 5, 90, (.9, .94, 1))
    area('rim', (2.0, 5.0, 3.6), 3, 320, (1, .82, .62))        # back light: the bright edge that makes it read as real
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.32, .27, .22, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = .35
    cam = bpy.data.cameras.new('cam'); cam.lens = lens; co = link(bpy.data.objects.new('cam', cam)); S.camera = co
    e, a = math.radians(elev), math.radians(az)
    co.location = (target[0] + dist * math.cos(e) * math.sin(a), target[1] - dist * math.cos(e) * math.cos(a), target[2] + dist * math.sin(e))
    co.rotation_euler = (Vector(target) - co.location).to_track_quat('-Z', 'Y').to_euler()


def shot(kind):
    S = bpy.context.scene
    # stand it on the floor: whatever the builder did, the lowest point of the product touches z = 0
    bpy.context.view_layer.update()
    obs = [o for o in S.objects if o.type in ('MESH', 'CURVE') and o.name != 'floor' and not o.hide_render and o.parent is None]
    zs = [(o.matrix_world @ Vector(c)).z for o in obs for c in o.bound_box]
    lo = min((z for z in zs if math.isfinite(z)), default=0)
    for o in obs: o.location.z -= lo
    S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = SAMPLES; S.cycles.use_adaptive_sampling = True
    S.cycles.use_denoising = True; S.cycles.max_bounces = 8; S.cycles.transmission_bounces = 8; S.cycles.sample_clamp_indirect = 6
    S.render.film_transparent = True
    if STYLE == 'rustic':
        # Logan 2026-12-18: "this is too realistic, make them a combination of the rustic animation mixed with this".
        # Hand-inked outlines in warm brown over the rendered form; pack-rack.py then softens the shading like paint.
        S.render.use_freestyle = True; S.render.line_thickness_mode = 'ABSOLUTE'; S.render.line_thickness = SIZE / 150
        vl = bpy.context.view_layer; vl.use_freestyle = True
        ls = vl.freestyle_settings.linesets[0] if vl.freestyle_settings.linesets else vl.freestyle_settings.linesets.new('ink')
        ls.select_by_visibility = True; ls.select_by_edge_types = True
        ls.select_silhouette = False; ls.select_border = False; ls.select_crease = False; ls.select_external_contour = True   # only the outline of the whole thing
        ls.select_by_collection = False
        fl = bpy.data.objects.get('floor')
        if fl:   # no line round the floor
            col = bpy.data.collections.new('noink'); bpy.context.scene.collection.children.link(col)
            for c in fl.users_collection: c.objects.unlink(fl)
            col.objects.link(fl); ls.select_by_collection = True; ls.collection = col; ls.collection_negation = 'EXCLUSIVE'
        st = ls.linestyle or bpy.data.linestyles.new('ink'); ls.linestyle = st; st.color = (.16, .08, .03); st.alpha = .9; st.thickness = SIZE / 150
        vl.freestyle_settings.crease_angle = math.radians(120)
    S.render.resolution_x = S.render.resolution_y = SIZE; S.render.resolution_percentage = 100
    S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast' if STYLE == 'real' else 'AgX - Medium Low Contrast'
    S.render.filepath = f'{OUT}/{kind}.png'; S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'
    bpy.ops.render.render(write_still=True)


# ---- one of each
def loaf(kind, mk, pattern='ear', sx=1.):
    reset(); shelf_studio(target=(0, 0, .45), dist=6.2, elev=16)
    lo = g['boule']('loaf', mk(), .95, sx, 1, .78, pattern, 3, .35); subsurf(lo, 1)
    shot(kind)

def baguette_one():
    reset(); shelf_studio(target=(0, 0, .25), dist=6.0, elev=18, az=-4)
    m = g['crust']('baguette', light=(.46, .22, .06), flour=.15, ear=(.55, .32, .1))
    b = g['baguette_obj']('bag', m, 3.6, .27, 1); b.rotation_euler.z = -.22
    shot('baguette')

def focaccia_one(kind, rosemary):
    reset(); shelf_studio(target=(0, 0, .2), dist=6.8, elev=24)
    m = mat('foc', rough=.32); tex_ramp(m, [(.24, .1, .02), (.6, .33, .08), (.8, .55, .2)], scale=4, pos=[.25, .5, .72], bump=.4, rough=.3)
    f = box('focaccia', 2.6, 1.4, .36, None, 0); f.location.z = .18
    bm = bmesh.new(); bm.from_mesh(f.data); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=36, use_grid_fill=True); bm.to_mesh(f.data); bm.free()
    a = verts(f); rng = random.Random(4); dim = [(rng.uniform(-1.15, 1.15), rng.uniform(-.55, .55)) for _ in range(24)]
    for i, (x, y, z) in enumerate(a):
        if z > 0:
            dz = 0
            for dx, dy in dim:
                d2 = (x - dx) ** 2 + (y - dy) ** 2
                if d2 < .025: dz -= .08 * (1 - d2 / .025)
            a[i] = (x, y, z + dz)
    set_verts(f, a); f.data.materials.append(m); bv = f.modifiers.new('b', 'BEVEL'); bv.width = .12; bv.segments = 4; subsurf(f, 1)
    for p in f.data.polygons: p.use_smooth = True
    salt = mat('salt', (.95, .95, .93), .3, **{'Transmission Weight': .4})
    g['scatter'](lambda: box('fl', .03, .03, .012, salt), 40, lambda r: (r.uniform(-1.1, 1.1), r.uniform(-.55, .55), .37), random.Random(2))
    if rosemary:
        rm = mat('rosemary', (.05, .16, .05), .5)
        for k, (x, y) in enumerate([(-.7, .1), (.1, -.2), (.75, .2)]):
            for j in range(9):
                n = sphere('nd', 1, 8, 6, rm); n.scale = (.09, .015, .01); n.location = (x + (j - 4) * .05, y + (.04 if j % 2 else -.04), .38)
                n.rotation_euler.z = .6 if j % 2 else -.6
    shot(kind)

def crackers_one(kind, top, tint=(0, 0, 0)):
    reset(); shelf_studio(target=(0, .1, .45), dist=4.6, elev=14)
    base = (.5 + tint[0], .3 + tint[1], .12 + tint[2])
    m = mat('cracker', rough=.6); tex_ramp(m, [(.26, .13, .04), base, (.75, .58, .33)], scale=9, pos=[.28, .5, .75], bump=.5)
    rng = random.Random(hash(kind) % 1000); shards = []
    for i, (x, rx) in enumerate([(-.18, 78), (.2, 70)]):     # two leaning back on each other, standing on their edges
        s = g['cracker_shard'](f'st{i}', m, rng, .5); s.rotation_euler = (math.radians(rx), math.radians(90), math.radians(8 if i else -8))
        s.location = (x, .15 + i * .08, .5); shards.append(s)
    s = g['cracker_shard']('flat', m, rng, .5); s.location = (0, -.25, .02); s.rotation_euler.z = .15; shards.append(s)
    bpy.context.view_layer.update()
    for name, col, size, n in g['TOPPINGS'][top]:
        tm = mat('t_' + name, col, .35 if name == 'flake' else .6)
        for s in shards:
            for _ in range(max(4, n // 2)):
                o = sphere(name, 1, 8, 6, tm) if name not in ('flake', 'zest') else box(name, 1, 1, 1, tm)
                o.parent = s; o.location = (rng.uniform(-.48, .48), rng.uniform(-.24, .24), .035); o.scale = tuple(v * 1.2 for v in size)
                o.rotation_euler = (0, 0, rng.uniform(0, 6.3))
    shot(kind)

def nest_one(kind, cols, ribbon=.014, count=24, flecks=None):
    reset(); shelf_studio(target=(0, 0, .2), dist=4.2, elev=26)
    m = mat('egg', rough=.55); tex_ramp(m, list(cols), scale=8, bump=.1)
    rng = random.Random(8)
    for k in range(count):
        t = bpy.data.objects.new('rib', bpy.data.meshes.new('rib')); link(t)
        bm = bmesh.new(); bmesh.ops.create_circle(bm, segments=64, radius=1); bm.to_mesh(t.data); bm.free()
        bpy.context.view_layer.objects.active = t; t.select_set(True); bpy.ops.object.convert(target='CURVE')
        t.data.bevel_depth = ribbon; t.data.bevel_resolution = 1; t.data.materials.append(m)
        r = rng.uniform(.3, .62); t.scale = (r * rng.uniform(.9, 1.1), r, 1)
        t.location = (rng.uniform(-.04, .04), rng.uniform(-.04, .04), .05 + (.62 - r) * .45 + rng.uniform(0, .05))
        t.rotation_euler = (rng.uniform(-.28, .28), rng.uniform(-.28, .28), rng.uniform(0, 6.3)); t.select_set(False)
    if flecks:
        fm = mat('fleck', flecks, .6)
        g['scatter'](lambda: sphere('f', .014, 6, 4, fm), 50, lambda r: (lambda a, d: (d * math.cos(a), d * math.sin(a), .12 + r.uniform(0, .12)))(r.uniform(0, 6.3), r.uniform(0, .5)), random.Random(4))
    shot(kind)

def ravioli_one(kind, cols):
    reset(); shelf_studio(target=(0, 0, .12), dist=4.6, elev=30)
    m = mat('rav', rough=.5); tex_ramp(m, list(cols), scale=6, bump=.15, rough=.45); nodes(m)[2].inputs['Subsurface Weight'].default_value = .15
    for i, (x, y, z, rz) in enumerate([(-.38, .05, .03, .1), (.38, .1, .03, -.12), (0, .0, .16, .05)]):
        r = box('rav', .7, .7, .12, None, 0)
        bm = bmesh.new(); bm.from_mesh(r.data); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=18, use_grid_fill=True); bm.to_mesh(r.data); bm.free()
        a = verts(r)
        for k, (px, py, pz) in enumerate(a):
            e = max(abs(px), abs(py)) / .35
            bulge = max(0, 1 - (px * px + py * py) / .08) ** .7 * .1 if pz > 0 else 0
            crimp = .014 * math.sin((px + py) * 80) if e > .78 else 0
            a[k] = (px, py, pz * (.35 if e > .75 else 1) + bulge + crimp)
        set_verts(r, a); r.data.materials.append(m); subsurf(r, 1)
        for p in r.data.polygons: p.use_smooth = True
        r.location = (x, y, z); r.rotation_euler = (math.radians(-6 if i == 2 else 0), 0, rz)
    sage = mat('sage', (.18, .26, .14), .6)
    lf = sphere('sage', 1, 24, 12, sage); lf.scale = (.3, .11, .012); lf.location = (.15, .1, .3); lf.rotation_euler.z = .5
    shot(kind)

def jar_one(kind, fill):
    reset(); shelf_studio(target=(0, 0, .8), dist=6.4, elev=10)
    G['studio'] = lambda **k: None; G['render'] = lambda slug: shot(kind)
    # jar() calls reset() and studio() first: run its body with those switched off, after our own studio
    G['reset'] = lambda: None
    g['jar'](kind, fill)
    G['reset'] = reset

def pouch_one(kind, **kw):
    reset(); shelf_studio(target=(0, 0, .85), dist=6.0, elev=8, az=-14)
    G['studio'] = lambda **k: None; G['render'] = lambda slug: shot(kind); G['reset'] = lambda: None
    g['pouch'](kind, **kw); G['reset'] = reset

def kit_one():
    reset(); shelf_studio(target=(0, 0, .4), dist=6.6, elev=18, az=-24)
    G['studio'] = lambda **k: None; G['render'] = lambda slug: shot('kit'); G['reset'] = lambda: None
    g['pasta_kit'](); G['reset'] = reset

def pizza_one():
    reset(); shelf_studio(target=(0, 0, .1), dist=6.4, elev=22)
    G['studio'] = lambda **k: None; G['render'] = lambda slug: shot('pizza'); G['reset'] = lambda: None
    g['pizza'](); G['reset'] = reset

def pinwheel_one(kind, **kw):
    reset(); shelf_studio(target=(0, 0, .2), dist=3.6, elev=24)
    G['studio'] = lambda **k: None; G['render'] = lambda slug: shot(kind); G['reset'] = lambda: None
    g['pinwheel'](kind, **kw); G['reset'] = reset


country = lambda: g['crust']('country', light=(.52, .25, .07), dark=(.16, .06, .02), flour=.5)
KINDS = {
    'boule': lambda: loaf('boule', country),
    'scallion': lambda: loaf('scallion', lambda: g['crust']('scallion', light=(.58, .3, .09), flour=.5, fleck=[((.12, .3, .05), 14, .06), ((.55, .06, .02), 18, .045)])),
    'batard': lambda: loaf('batard', country, 'wheat', 1.35),
    'baguette': baguette_one,
    'focaccia': lambda: focaccia_one('focaccia', False),
    'rosemary-focaccia': lambda: focaccia_one('rosemary-focaccia', True),
    'pizza': pizza_one,
    'pinwheel': lambda: pinwheel_one('pinwheel', filling=(.32, .12, .04), sugar=True),
    'special-pinwheel': lambda: pinwheel_one('special-pinwheel', filling=(.5, .05, .1), icing=True),
    'crackers-salt': lambda: crackers_one('crackers-salt', 'salt'),
    'crackers-pepper': lambda: crackers_one('crackers-pepper', 'pepper'),
    'crackers-seed': lambda: crackers_one('crackers-seed', 'everything', (.02, .01, 0)),
    'crackers-zaatar': lambda: crackers_one('crackers-zaatar', 'zaatar', (0, 0, -.02)),
    'crackers-seasonal': lambda: crackers_one('crackers-seasonal', 'winter', (.04, 0, -.03)),
    'crackers-rosemary': lambda: crackers_one('crackers-rosemary', 'herb', (-.03, -.01, -.03)),
    'tagliatelle': lambda: nest_one('tagliatelle', ((.72, .52, .16), (.85, .68, .3))),
    'lemon-tagliatelle': lambda: nest_one('lemon-tagliatelle', ((.78, .6, .2), (.9, .76, .36)), flecks=(.05, .04, .035)),
    'pappardelle': lambda: nest_one('pappardelle', ((.82, .5, .06), (.93, .66, .14)), ribbon=.03, count=12),
    'ravioli': lambda: ravioli_one('ravioli', ((.75, .58, .25), (.86, .72, .42))),
    'squash-ravioli': lambda: ravioli_one('squash-ravioli', ((.78, .36, .06), (.9, .5, .14))),
    'pickles': lambda: jar_one('pickles', g['pickles_fill']),
    'giardiniera': lambda: jar_one('giardiniera', g['giardiniera_fill']),
    'sauce': lambda: jar_one('sauce', g['sauce_fill']),
    'kit': kit_one,
    'brining': lambda: pouch_one('brining'),
    'starter': lambda: pouch_one('starter', band_col=(.55, .32, .12)),
}

for kind, fn in KINDS.items():
    if ONLY and kind not in ONLY: continue
    fn(); print('rendered', kind, flush=True)
