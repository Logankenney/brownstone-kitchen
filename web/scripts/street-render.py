# An Upper West Side side street at blue hour, with one bakery brownstone, built from boxes and rendered in Cycles.
# Needs Blender's Python module (pip install bpy, Python 3.13; Blender 5.3 was used). No GPU needed.
# Run: python street-render.py OUT.png WIDTH HEIGHT SAMPLES [x,y,z,lookx,looky,shift] [points]
#   The home page image was made with: OUT.png 2560 1440 160   (about 9 minutes on 4 CPU cores)
#   Add `points` to skip the render and write only OUT.json: where the lamps, string lights, chimney, shop window
#   and the passing car's lane land in the frame, for the live layer (lib/street.ts, content/street-points.json).
# Then: save OUT.png as src/assets/street.webp (quality 90) and a 1280-wide copy as street-1280.webp.
import bpy, bmesh, math, json, sys, random
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

OUT, W, H, SAMPLES = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
R = random.Random(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene

# ---------------------------------------------------------------- materials
def node_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']; return m, nt, p

def snowify(nt, p, base_socket_from, amount=1.0, scale=1.6):
    """Snow on upward faces: mixes the colour toward white where the face points up, broken up by noise."""
    n = nt.nodes
    geo = n.new('ShaderNodeNewGeometry'); sep = n.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Normal'], sep.inputs[0])
    up = n.new('ShaderNodeMapRange'); up.inputs[1].default_value = .55; up.inputs[2].default_value = .9; nt.links.new(sep.outputs[2], up.inputs[0])
    tc = n.new('ShaderNodeTexCoord'); noise = n.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value = scale; noise.inputs['Detail'].default_value = 6
    nt.links.new(tc.outputs['Object'], noise.inputs['Vector'])
    nm = n.new('ShaderNodeMapRange'); nm.inputs[1].default_value = .42; nm.inputs[2].default_value = .6; nt.links.new(noise.outputs['Fac'], nm.inputs[0])
    mul = n.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; nt.links.new(up.outputs[0], mul.inputs[0]); nt.links.new(nm.outputs[0], mul.inputs[1])
    mul2 = n.new('ShaderNodeMath'); mul2.operation = 'MULTIPLY'; mul2.inputs[1].default_value = amount; nt.links.new(mul.outputs[0], mul2.inputs[0])
    mix = n.new('ShaderNodeMix'); mix.data_type = 'RGBA'; nt.links.new(mul2.outputs[0], mix.inputs['Factor'])
    nt.links.new(base_socket_from, mix.inputs[6]); mix.inputs[7].default_value = (.82, .85, .92, 1)
    nt.links.new(mix.outputs[2], p.inputs['Base Color'])
    rmix = n.new('ShaderNodeMix'); rmix.data_type = 'FLOAT'; nt.links.new(mul2.outputs[0], rmix.inputs['Factor'])
    rmix.inputs[2].default_value = p.inputs['Roughness'].default_value; rmix.inputs[3].default_value = .55
    nt.links.new(rmix.outputs[0], p.inputs['Roughness'])

def stone(name, c1, c2, rough=.8, scale=9, bump=.25, snow=1.0, coord='Object'):
    m, nt, p = node_mat(name); n = nt.nodes
    tc = n.new('ShaderNodeTexCoord'); nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = scale; nz.inputs['Detail'].default_value = 10; nz.inputs['Roughness'].default_value = .62
    nt.links.new(tc.outputs[coord], nz.inputs['Vector'])
    ramp = n.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = (*c1, 1); ramp.color_ramp.elements[1].color = (*c2, 1)
    ramp.color_ramp.elements[0].position = .35; ramp.color_ramp.elements[1].position = .68
    nt.links.new(nz.outputs['Fac'], ramp.inputs[0])
    b = n.new('ShaderNodeBump'); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = .02; nt.links.new(nz.outputs['Fac'], b.inputs['Height']); nt.links.new(b.outputs[0], p.inputs['Normal'])
    p.inputs['Roughness'].default_value = rough
    if snow: snowify(nt, p, ramp.outputs[0], snow)
    else: nt.links.new(ramp.outputs[0], p.inputs['Base Color'])
    return m

def plain(name, c, rough=.5, metal=0., snow=0.):
    m, nt, p = node_mat(name); p.inputs['Base Color'].default_value = (*c, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    if snow:
        rgb = nt.nodes.new('ShaderNodeRGB'); rgb.outputs[0].default_value = (*c, 1); snowify(nt, p, rgb.outputs[0], snow, 4)
    return m

def glow(name, c, strength):
    m, nt, p = node_mat(name); p.inputs['Base Color'].default_value = (0, 0, 0, 1); p.inputs['Emission Color'].default_value = (*c, 1); p.inputs['Emission Strength'].default_value = strength
    return m

def room(name, c, strength, curtain=None):
    """A lit room seen through a window: brightest near the top middle, falling off to the sides, with curtains."""
    m, nt, p = node_mat(name); n = nt.nodes
    p.inputs['Base Color'].default_value = (0, 0, 0, 1)
    tc = n.new('ShaderNodeTexCoord'); g = n.new('ShaderNodeTexGradient'); g.gradient_type = 'SPHERICAL'
    mp = n.new('ShaderNodeMapping'); mp.inputs['Location'].default_value = (-.75, -.5, -.85); mp.inputs['Scale'].default_value = (1.5, 1, 1.2)
    nt.links.new(tc.outputs['Generated'], mp.inputs['Vector']); nt.links.new(mp.outputs[0], g.inputs['Vector'])
    ramp = n.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = (*[x * .22 for x in c], 1); ramp.color_ramp.elements[1].color = (*c, 1)
    nt.links.new(g.outputs['Fac'], ramp.inputs[0])
    col = ramp.outputs[0]
    if curtain:   # darker cloth at both sides
        sx = n.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'], sx.inputs[0])
        d = n.new('ShaderNodeMath'); d.operation = 'SUBTRACT'; d.inputs[1].default_value = .5; nt.links.new(sx.outputs[0], d.inputs[0])
        a = n.new('ShaderNodeMath'); a.operation = 'ABSOLUTE'; nt.links.new(d.outputs[0], a.inputs[0])
        st = n.new('ShaderNodeMapRange'); st.inputs[1].default_value = .22; st.inputs[2].default_value = .27; nt.links.new(a.outputs[0], st.inputs[0])
        mix = n.new('ShaderNodeMix'); mix.data_type = 'RGBA'; nt.links.new(st.outputs[0], mix.inputs['Factor']); nt.links.new(col, mix.inputs[6]); mix.inputs[7].default_value = (*curtain, 1)
        col = mix.outputs[2]
    nt.links.new(col, p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value = strength
    return m

BROWN = stone('brownstone', (.115, .052, .033), (.19, .095, .062), .85, 7, .35)
BROWN2 = stone('brownstone2', (.095, .046, .032), (.155, .08, .055), .85, 7, .35)
BRICK = stone('brick', (.2, .055, .035), (.26, .085, .05), .85, 30, .5)
LIME = stone('limestone', (.42, .36, .27), (.55, .48, .38), .75, 6, .2)
BAKE = stone('bakerystone', (.13, .06, .036), (.21, .105, .066), .8, 7, .35)
CONC = stone('sidewalk', (.2, .2, .2), (.3, .29, .28), .8, 3, .15, 1.0, 'Object')
CURB = stone('curb', (.17, .17, .18), (.26, .26, .27), .6, 12, .3, .6)
TRIM = plain('trim', (.55, .5, .42), .45, snow=1)
DARKTRIM = plain('darktrim', (.03, .03, .03), .45, snow=1)
WOOD = plain('door', (.09, .035, .02), .35)
RED = plain('reddoor', (.25, .016, .012), .3)
IRON = plain('iron', (.012, .012, .012), .35, .6, snow=.8)
GOLD = plain('gold', (.8, .55, .22), .25, 1.)
CORN = plain('cornice', (.05, .045, .04), .5, .2, snow=1)
ROOF = plain('roof', (.03, .03, .03), .9, snow=1)
GLASS = None   # glass is done as a dark reflective pane over the room glow
m, nt, p = node_mat('glass'); p.inputs['Base Color'].default_value = (.85, .88, .86, 1); p.inputs['Roughness'].default_value = .02; p.inputs['Transmission Weight'].default_value = 1; p.inputs['IOR'].default_value = 1.5; GLASS = m
DARKROOM = plain('darkroom', (.006, .006, .007), .9)
ROOM_WARM = room('room_warm', (1, .3, .055), 1.5)
CURT = glow('curtain', (.9, .3, .08), .3)
ROOM_SOFT = room('room_soft', (1, .4, .12), .75)
ROOM_TV = room('room_cool', (.5, .65, 1), .9)
SHOP = room('shop', (1, .42, .12), 5.5)
BULB = glow('bulb', (1, .7, .35), 22)
LAMPGLASS = glow('lampglass', (1, .55, .2), 1.6)
LEAF = plain('evergreen', (.012, .04, .018), .7, snow=.7)
BERRY = plain('berry', (.35, .01, .01), .3)
AWN = plain('awning', (.012, .05, .03), .7, snow=1)
CREAM = plain('cream', (.7, .62, .48), .5)
BARK = plain('bark', (.025, .02, .016), .85, snow=.9)
CRUST = stone('crust', (.33, .14, .04), (.5, .26, .09), .55, 25, .5, 0)
CHALK = plain('chalk', (.02, .025, .022), .8)

# ---------------------------------------------------------------- geometry, merged per material
geo = {}
def add_box(m, x0, x1, y0, y1, z0, z1):
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    f = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    geo.setdefault(m.name, (m, []))[1].append((v, f))
def add_mesh(m, v, f): geo.setdefault(m.name, (m, []))[1].append((v, f))
def add_prism_yz(m, poly, x0, x1):
    """A 2-D outline in the y-z plane pushed out from x0 to x1 (stoop walls)."""
    k = len(poly); v = [(x0, y, z) for y, z in poly] + [(x1, y, z) for y, z in poly]
    f = [tuple(range(k))[::-1], tuple(range(k, 2 * k))] + [(i, (i + 1) % k, k + (i + 1) % k, k + i) for i in range(k)]
    add_mesh(m, v, f)
def flush():
    for name, (m, parts) in geo.items():
        me = bpy.data.meshes.new(name); verts, faces = [], []
        for v, f in parts:
            o = len(verts); verts += v; faces += [tuple(i + o for i in ff) for ff in f]
        me.from_pydata(verts, [], faces); me.update()
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
        ob = bpy.data.objects.new(name, me); me.materials.append(m); S.collection.objects.link(ob)
    geo.clear()

def wall_with_holes(m, x0, x1, z0, z1, holes, y0=0., y1=.45):
    """A wall slab with rectangular openings (x0, x1, z0, z1); the cut edges make the window reveals."""
    xs = sorted({x0, x1, *[h[0] for h in holes], *[h[1] for h in holes]}); zs = sorted({z0, z1, *[h[2] for h in holes], *[h[3] for h in holes]})
    for zi in range(len(zs) - 1):
        za, zb = zs[zi], zs[zi + 1]; run = None
        for xi in range(len(xs) - 1):
            xa, xb = xs[xi], xs[xi + 1]; cx, cz = (xa + xb) / 2, (za + zb) / 2
            solid = not any(h[0] <= cx <= h[1] and h[2] <= cz <= h[3] for h in holes)
            if solid: run = (run[0], xb) if run else (xa, xb)
            if (not solid or xi == len(xs) - 2) and run: add_box(m, run[0], run[1], y0, y1, za, zb); run = None

points = {'lamps': [], 'bulbs': [], 'windows': [], 'shop': None, 'chimney': None, 'sconces': [], 'steam': []}
lights = []
def point_light(loc, color, power, radius=.08, name='l'):
    d = bpy.data.lights.new(name, 'POINT'); d.energy = power; d.color = color; d.shadow_soft_size = radius
    o = bpy.data.objects.new(name, d); o.location = loc; S.collection.objects.link(o); return o
def area_light(loc, size, color, power, rot=(math.pi / 2, 0, 0), name='a'):
    d = bpy.data.lights.new(name, 'AREA'); d.energy = power; d.color = color; d.shape = 'RECTANGLE'; d.size, d.size_y = size
    o = bpy.data.objects.new(name, d); o.location = loc; o.rotation_euler = rot; S.collection.objects.link(o); return o

# ---------------------------------------------------------------- one rowhouse
FL = [(-.9, 1.9), (1.9, 5.5), (5.5, 8.7), (8.7, 11.7), (11.7, 14.5)]   # garden, parlor, third, fourth, fifth
def room_obj(m, x0, x1, z0, z1):
    me = bpy.data.meshes.new('room'); me.from_pydata([(x0, 1.4, z0), (x1, 1.4, z0), (x1, 1.4, z1), (x0, 1.4, z1)], [], [(0, 1, 2, 3)])
    ob = bpy.data.objects.new('room', me); me.materials.append(m); S.collection.objects.link(ob)
    ob.visible_shadow = False

def window(cx, z0, z1, w, lit, hood, sill=True, trim=TRIM, muntin=True, wreath=False):
    x0, x1 = cx - w / 2, cx + w / 2
    # the room behind, then the glass and the sash
    room_obj(lit, x0 - 1.2, x1 + 1.2, z0 - .6, z1 + .5)
    if lit is not DARKROOM and muntin:
        cw = (x1 - x0) * R.uniform(.16, .26)
        add_box(CURT, x0 + .04, x0 + .04 + cw, .55, .58, z0, z1 - .05); add_box(CURT, x1 - .04 - cw, x1 - .04, .55, .58, z0, z1 - .05)
        if R.random() < .5: add_box(CURT, x0, x1, .55, .58, z1 - .3, z1 - .05)
    add_box(GLASS, x0, x1, .24, .25, z0, z1)
    f = .06
    for a, b, c, d in [(x0, x1, z1 - f, z1), (x0, x1, z0, z0 + f), (x0, x0 + f, z0, z1), (x1 - f, x1, z0, z1), (x0, x1, (z0 + z1) / 2 - .03, (z0 + z1) / 2 + .03)]:
        add_box(trim if trim is not TRIM else CREAM, a, b, .2, .26, c, d)
    if muntin: add_box(CREAM, cx - .02, cx + .02, .2, .26, z0, z1)
    if sill: add_box(trim, x0 - .12, x1 + .12, -.1, .3, z0 - .14, z0)
    if hood == 'cornice':
        add_box(trim, x0 - .2, x1 + .2, -.16, .02, z1 + .1, z1 + .34); add_box(trim, x0 - .28, x1 + .28, -.24, .02, z1 + .34, z1 + .44)
        add_box(trim, x0 - .2, x0 - .08, -.12, .02, z1 - .3, z1 + .1); add_box(trim, x1 + .08, x1 + .2, -.12, .02, z1 - .3, z1 + .1)
    elif hood == 'lintel': add_box(trim, x0 - .14, x1 + .14, -.08, .02, z1 + .02, z1 + .28)
    return (x0, x1, z0, z1)

def rowhouse(x0, w, kind, flip, floors=4, bakery=False, seed=0):
    r = random.Random(seed)
    wallm = {'brown': BROWN, 'brown2': BROWN2, 'brick': BRICK, 'lime': LIME, 'bakery': BAKE}[kind]
    trimm = LIME if kind in ('brick',) else (TRIM if kind != 'lime' else BROWN2)
    top = FL[floors][0] if floors < len(FL) else 14.5
    bays = [x0 + w * f for f in (.2, .5, .8)]
    door_bay = bays[0] if not flip else bays[2]
    holes, wins = [], []
    def lit_pick(level):
        if bakery: return ROOM_WARM
        v = r.random()
        return ROOM_WARM if v < .28 else ROOM_SOFT if v < .44 else ROOM_TV if v < .49 else DARKROOM
    # garden level windows (under the stoop side) and, for the bakery, the shopfront
    for bx in bays:
        if abs(bx - door_bay) < .01: continue
        if bakery: continue
        holes.append(window(bx, .25, 1.45, 1.0, lit_pick(0), 'lintel', trim=trimm, muntin=False))
        for gx in [bx - .45 + i * .15 for i in range(7)]: add_box(IRON, gx - .012, gx + .012, -.05, -.02, .2, 1.5)   # window grille
    if bakery:
        sx0, sx1 = min(b for b in bays if abs(b - door_bay) > .01) - .75, max(b for b in bays if abs(b - door_bay) > .01) + .75
        holes.append((sx0, sx1, .35, 1.75)); points['shop'] = (sx0, sx1, .35, 1.75)
        add_box(SHOP, sx0 - 1.2, sx1 + 1.2, 1.42, 1.46, -.2, 2.0)     # back of the shop, lit
        add_box(GLASS, sx0, sx1, .12, .13, .35, 1.75)
        for xx in (sx0, (sx0 + sx1) / 2, sx1): add_box(WOOD, xx - .05, xx + .05, .08, .2, .35, 1.75)
        add_box(WOOD, sx0 - .08, sx1 + .08, .05, .2, .25, .35); add_box(WOOD, sx0 - .08, sx1 + .08, .05, .2, 1.75, 1.85)
        # shelves of loaves and a basket of baguettes behind the glass
        for sz in (.55, 1.05):
            add_box(WOOD, sx0 + .1, sx1 - .1, .5, 1.0, sz - .04, sz)
            n = int((sx1 - sx0) / .36)
            for i in range(n):
                lx = sx0 + .3 + i * (sx1 - sx0 - .6) / max(1, n - 1)
                bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=.13, location=(lx, .74, sz + .07))
                o = bpy.context.object; o.scale = (1.25 if i % 3 else .95, .9 if i % 3 else .95, .62); o.rotation_euler[2] = r.uniform(-.3, .3); o.data.materials.append(CRUST)
        for i in range(7):
            bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=.035, depth=.75, location=(sx1 - .55 + (i % 4) * .07, .75 + (i // 4) * .06, 1.45))
            o = bpy.context.object; o.rotation_euler = (r.uniform(-.25, .25), r.uniform(-.35, .35), 0); o.data.materials.append(CRUST)
        lights.append(area_light(((sx0 + sx1) / 2, .9, 1.7), (sx1 - sx0, .8), (1, .6, .3), 320, (0, 0, 0), 'shoplight'))
        lights.append(area_light(((sx0 + sx1) / 2, -.7, 1.6), (sx1 - sx0, .4), (1, .62, .32), 320, (0, 0, 0), 'shopspill'))
        # awning over the shop window, with a scalloped valance and the name
        ax0, ax1 = sx0 - .25, sx1 + .25
        v = [(ax0, .02, 2.3), (ax1, .02, 2.3), (ax1, -1.35, 1.78), (ax0, -1.35, 1.78)]
        add_mesh(AWN, v + [(x, y, z + .04) for x, y, z in v], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)])
        add_box(AWN, ax0, ax1, -1.39, -1.35, 1.46, 1.82)
        for i in range(int((ax1 - ax0) / .3)):
            sx = ax0 + .15 + i * .3; bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=.15, depth=.04, location=(sx, -1.37, 1.46), rotation=(math.pi / 2, 0, 0))
            bpy.context.object.data.materials.append(AWN)
        bpy.ops.object.text_add(location=((ax0 + ax1) / 2, -1.4, 1.565), rotation=(math.pi / 2, 0, 0))
        t = bpy.context.object; t.data.body = 'BROWNSTONE KITCHEN'; t.data.align_x = 'CENTER'; t.data.size = .2; t.data.extrude = .004; t.data.materials.append(GOLD)
        bx_ = sx1 + .25   # blade sign on an iron arm, a loaf painted on it
        add_box(IRON, bx_ - .02, bx_ + .02, -1.25, 0, 2.62, 2.66); add_box(IRON, bx_ - .02, bx_ + .02, -.05, 0, 2.2, 2.7)
        add_box(AWN, bx_ - .03, bx_ + .03, -1.2, -.25, 1.95, 2.55); add_box(GOLD, bx_ - .035, bx_ + .035, -1.22, -.23, 1.93, 1.96); add_box(GOLD, bx_ - .035, bx_ + .035, -1.22, -.23, 2.54, 2.57)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=.2, location=(bx_ + .04, -.72, 2.3)); o = bpy.context.object; o.scale = (.15, 1.2, .55); o.data.materials.append(GOLD)
        bpy.ops.object.text_add(location=(bx_ + .04, -.72, 2.03), rotation=(math.pi / 2, 0, math.pi / 2)); t = bpy.context.object; t.data.body = 'BREAD'; t.data.align_x = 'CENTER'; t.data.size = .12; t.data.materials.append(GOLD)
        bpy.ops.object.text_add(location=((sx0 + sx1) / 2, .1, 1.18), rotation=(math.pi / 2, 0, 0))
        t = bpy.context.object; t.data.body = 'Sourdough & Bread'; t.data.align_x = 'CENTER'; t.data.size = .16; t.data.materials.append(GOLD)
    # parlor floor: tall windows and the door
    for bx in bays:
        if abs(bx - door_bay) < .01: continue
        holes.append(window(bx, 2.45, 5.0, 1.05, lit_pick(1), 'cornice', trim=trimm))
        wins.append(((bx - .52, bx + .52, 2.45, 5.0), 1))
        if bakery:   # window box of greens with tiny lights and a wreath in each parlor window
            add_box(WOOD, bx - .65, bx + .65, -.42, -.05, 2.2, 2.42)
            for i in range(14):
                bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r.uniform(.09, .14), location=(bx - .58 + i * .09, -.26 + r.uniform(-.08, .08), 2.48 + r.uniform(0, .08)))
                bpy.context.object.data.materials.append(LEAF)
            for i in range(9):
                p = (bx - .56 + i * .14, -.4, 2.5 + .04 * math.sin(i)); bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=.018, location=p); bpy.context.object.data.materials.append(BULB); points['bulbs'].append(p)
            bpy.ops.mesh.primitive_torus_add(major_radius=.27, minor_radius=.07, location=(bx, .18, 3.9), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(LEAF)
            for k in range(6):
                a = k / 6 * math.tau; bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=.035, location=(bx + .27 * math.cos(a), .1, 3.9 + .27 * math.sin(a))); bpy.context.object.data.materials.append(BERRY)
    # the parlor door with its surround, transom and hood
    dx0, dx1 = door_bay - .62, door_bay + .62
    holes.append((dx0, dx1, 1.9, 4.6))
    add_box(RED if bakery else WOOD, dx0, door_bay - .01, .3, .36, 1.9, 4.0); add_box(RED if bakery else WOOD, door_bay + .01, dx1, .3, .36, 1.9, 4.0)
    for px in (dx0 + .15, dx1 - .55):
        for pz in (2.15, 3.05): add_box(RED if bakery else WOOD, px, px + .4, .27, .3, pz, pz + .75)
    add_box(ROOM_WARM if (bakery or r.random() < .6) else DARKROOM, dx0, dx1, .37, .38, 4.05, 4.55); add_box(CREAM, dx0, dx1, .26, .32, 4.0, 4.06)
    add_box(trimm, dx0 - .38, dx0 - .02, -.22, .05, 1.9, 4.6); add_box(trimm, dx1 + .02, dx1 + .38, -.22, .05, 1.9, 4.6)
    add_box(trimm, dx0 - .5, dx1 + .5, -.32, .05, 4.6, 4.95); add_box(trimm, dx0 - .6, dx1 + .6, -.42, .05, 4.95, 5.08)
    if bakery:
        bpy.ops.mesh.primitive_torus_add(major_radius=.3, minor_radius=.08, location=(door_bay, .22, 3.35), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(LEAF)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=.07, location=(door_bay, .14, 3.05)); bpy.context.object.data.materials.append(BERRY)
        for sx in (dx0 - .55, dx1 + .55):   # lanterns either side of the door
            add_box(IRON, sx - .1, sx + .1, -.26, -.06, 3.0, 3.42); add_box(LAMPGLASS, sx - .07, sx + .07, -.23, -.09, 3.05, 3.36)
            lights.append(point_light((sx, -.35, 3.2), (1, .66, .34), 35, .06, 'sconce')); points['sconces'].append((sx, -.16, 3.22))
    # upper floors
    for li, (fz0, fz1) in enumerate(FL[2:floors], start=2):
        h = fz1 - fz0
        for bx in bays:
            z0, z1 = fz0 + .55, fz1 - .45
            holes.append(window(bx, z0, z1, .95, lit_pick(li), 'lintel' if li > 2 else 'cornice', trim=trimm))
            wins.append(((bx - .47, bx + .47, z0, z1), li))
    # the wall itself, the belt course and the rusticated base
    wall_with_holes(wallm, x0, x0 + w, -.9, top + .9, holes)
    add_box(trimm, x0, x0 + w, -.12, .02, 1.75, 1.92)
    for z in (.4, .9, 1.4): add_box(wallm, x0, x0 + w, -.03, 0, z, z + .025)
    # cornice with brackets and dentils, then the roof and a chimney
    add_box(CORN, x0, x0 + w, -.75, .05, top + .35, top + 1.0); add_box(CORN, x0 - .02, x0 + w + .02, -.85, .05, top + .92, top + 1.06)
    for i in range(5): bx = x0 + .2 + i * (w - .4) / 4; add_box(CORN, bx - .1, bx + .1, -.7, .02, top - .1, top + .35)
    for i in range(int(w / .2)): add_box(CORN, x0 + .05 + i * .2, x0 + .15 + i * .2, -.78, -.7, top + .3, top + .42)
    add_box(ROOF, x0, x0 + w, 0, 16, top + .9, top + 1.0); add_box(wallm, x0, x0 + w, 1.5, 16, -1, top + .9)
    cx = x0 + (w * .78 if flip else w * .22)
    add_box(BRICK, cx - .35, cx + .35, 2.0, 2.8, top + 1.0, top + 2.4); add_box(CORN, cx - .42, cx + .42, 1.93, 2.87, top + 2.4, top + 2.5)
    if bakery: points['chimney'] = (cx, 2.4, top + 2.55)
    # the stoop: landing, ten steps, stone walls with newel posts
    sx0, sx1 = door_bay - .95, door_bay + .95
    add_box(wallm, sx0, sx1, -1.2, 0, -.2, 1.9)
    for i in range(10):
        ty = -1.2 - i * .3; add_box(wallm, sx0 + .25, sx1 - .25, ty - .3, ty, -.2, 1.9 - (i + 1) * .19)
        add_box(trimm, sx0 + .25, sx1 - .25, ty - .33, ty - .27, 1.9 - (i + 1) * .19 - .02, 1.9 - (i + 1) * .19)
    for wx in (sx0, sx1 - .25):
        add_prism_yz(wallm, [(0, -.2), (0, 2.85), (-1.2, 2.85), (-4.2, .95), (-4.2, -.2)], wx, wx + .25)
        add_box(wallm, wx - .08, wx + .33, -4.65, -4.05, -.2, 1.15); add_box(trimm, wx - .12, wx + .37, -4.69, -4.01, 1.15, 1.25)
        if bakery:   # garland and little lights down the stoop
            for i in range(16):
                t = i / 15; y = -1.2 - t * 3.0; z = 2.85 - t * 1.9 + .06
                bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=.08, location=(wx + .125, y, z)); bpy.context.object.data.materials.append(LEAF)
                if i % 2 == 0:
                    p = (wx + .125 + (.1 if wx > door_bay else -.1), y, z + .05); bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=.02, location=p); bpy.context.object.data.materials.append(BULB); points['bulbs'].append(p)
    # the areaway fence in front of the garden level (the bakery's front is open to the sidewalk)
    if not bakery:
        fx = (x0, sx0) if not flip else (sx1, x0 + w)
        for i in range(int((fx[1] - fx[0]) / .14)):
            px = fx[0] + .07 + i * .14; add_box(IRON, px - .012, px + .012, -4.32, -4.3, 0, 1.0)
        add_box(IRON, fx[0], fx[1], -4.34, -4.28, .95, 1.0); add_box(IRON, fx[0], fx[1], -4.34, -4.28, .12, .15)
    # garden-level area paving
    add_box(CONC, x0, x0 + w, -4.3, 0, -.9 if not bakery else -.2, -.8 if not bakery else 0)
    for (a, b, c, d), li in wins: points['windows'].append(((a + b) / 2, .25, (c + d) / 2, li, bakery))
    return door_bay

# ---------------------------------------------------------------- the block
kinds = ['brown', 'brown2', 'brick', 'brown', 'lime', 'brown2', 'brown', 'brick', 'brown2', 'brown', 'lime', 'brown', 'brown2', 'brown']
BX = 0.0   # the bakery's left edge
x = BX - 6.1 * 9
for i in range(14):
    w = 6.1
    bak = (abs(x - BX) < .01)
    rowhouse(x, w, 'bakery' if bak else kinds[i], flip=(False if bak else True if i == 10 else i % 2 == 1), floors=5 if kinds[i] == 'brick' and not bak else 4, bakery=bak, seed=i * 13 + 5)
    x += w
# the avenue end of the block: a tall prewar apartment building closing the view
AVE = stone('prewar', (.16, .1, .07), (.24, .16, .11), .8, 4, .2, .6)
AX = -6.1 * 9
add_box(AVE, AX - 30, AX, -1.5, 30, -.2, 41); add_box(LIME, AX - 30.3, AX + .3, -1.9, 30, 3.8, 4.4); add_box(CORN, AX - 30.5, AX + .5, -2.3, 30, 40.6, 41.4)
add_box(LIME, AX - 30, AX + .2, -1.7, 30, -.2, 3.8)
for fl in range(11):
    z0 = 5.2 + fl * 3.2
    for k in range(9):          # side wall facing down the street toward the camera
        y = .5 + k * 3.0; lit = R.random()
        mat = ROOM_WARM if lit < .2 else ROOM_SOFT if lit < .32 else ROOM_TV if lit < .36 else DARKROOM
        add_box(mat, AX - .02, AX + .01, y, y + 1.3, z0, z0 + 1.9); add_box(TRIM, AX, AX + .12, y - .1, y + 1.4, z0 - .14, z0)
    for k in range(8):          # street front
        x_ = AX - 2.5 - k * 3.4; lit = R.random()
        mat = ROOM_WARM if lit < .2 else ROOM_SOFT if lit < .32 else DARKROOM
        add_box(mat, x_ - .65, x_ + .65, -1.53, -1.5, z0, z0 + 1.9)
add_box(SHOP, AX - 12, AX - 1, -1.73, -1.7, .4, 3.2)   # the corner shop's lit window
# sidewalks, curb, street, far sidewalk
add_box(CONC, -120, 60, -8.0, -4.3, -.2, 0)
add_box(CURB, -120, 60, -8.18, -8.0, -.35, 0)
m, nt, p = node_mat('asphalt'); n = nt.nodes
tc = n.new('ShaderNodeTexCoord'); nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = .35; nz.inputs['Detail'].default_value = 8
nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
rr = n.new('ShaderNodeMapRange'); rr.inputs[1].default_value = .4; rr.inputs[2].default_value = .62; rr.inputs[3].default_value = .05; rr.inputs[4].default_value = .5
nt.links.new(nz.outputs['Fac'], rr.inputs[0]); nt.links.new(rr.outputs[0], p.inputs['Roughness'])
p.inputs['Base Color'].default_value = (.012, .012, .013, 1)
nz2 = n.new('ShaderNodeTexNoise'); nz2.inputs['Scale'].default_value = 60; b = n.new('ShaderNodeBump'); b.inputs['Strength'].default_value = .15; nt.links.new(tc.outputs['Object'], nz2.inputs['Vector']); nt.links.new(nz2.outputs['Fac'], b.inputs['Height']); nt.links.new(b.outputs[0], p.inputs['Normal'])
ASPH = m
add_box(ASPH, -120, 60, -19, -8.18, -.4, -.15)
add_box(CURB, -120, 60, -19.18, -19, -.35, 0); add_box(CONC, -120, 60, -24, -19.18, -.2, 0)
# snow banked along the curb
SNOW = plain('snowbank', (.75, .78, .85), .6)
for i in range(70):
    sx = -110 + i * 2.4 + R.uniform(-.6, .6)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=1, location=(sx, -8.35, -.2))
    o = bpy.context.object; o.scale = (R.uniform(1.2, 2.2), .45, R.uniform(.15, .3)); o.data.materials.append(SNOW)

# street trees: bare branches, built as curves
def tree(px, py, h, seed):
    r = random.Random(seed); cu = bpy.data.curves.new('tree', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 1; cu.bevel_resolution = 2
    def branch(start, d, length, rad, depth):
        sp = cu.splines.new('POLY'); pts = [start]; n = 4
        for i in range(n):
            d = (d + Vector((r.uniform(-.25, .25), r.uniform(-.25, .25), r.uniform(-.05, .2)))).normalized(); pts.append(pts[-1] + d * length / n)
        sp.points.add(len(pts) - 1)
        for i, q in enumerate(pts): sp.points[i].co = (*q, 1); sp.points[i].radius = rad * (1 - .55 * i / n)
        if depth > 0:
            for k in range(r.choice((2, 3))):
                t = r.uniform(.45, 1.0); base = pts[int(t * n)]
                nd = (d + Vector((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(.1, .9)))).normalized()
                branch(base, nd, length * r.uniform(.55, .75), rad * .55, depth - 1)
    branch(Vector((px, py, 0)), Vector((0, 0, 1)), h * .42, .14, 0)
    for k in range(4):
        a = k / 4 * math.tau + r.uniform(-.4, .4); base = Vector((px, py, h * .38 + r.uniform(-.4, .6)))
        branch(base, Vector((math.cos(a) * .8, math.sin(a) * .8, 1)).normalized(), h * .5, .09, 3)
    o = bpy.data.objects.new('tree', cu); cu.materials.append(BARK); S.collection.objects.link(o)
    for gx0, gx1, gy0, gy1 in [(px - .8, px + .8, py - .8, py - .76), (px - .8, px + .8, py + .76, py + .8), (px - .8, px - .76, py - .8, py + .8), (px + .76, px + .8, py - .8, py + .8)]:
        add_box(IRON, gx0, gx1, gy0, gy1, .3, .35)
    add_box(SNOW, px - .76, px + .76, py - .76, py + .76, -.05, .04)
for tx in (-52, -40, -28.5, -17, -6.5, 9.5, 21):
    tree(tx, -7.2, R.uniform(8.5, 10.5), int(tx * 7 + 100))

# Bishop's crook street lamps
def lamp(px, py):
    add_box(IRON, px - .11, px + .11, py - .11, py + .11, 0, .7)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=.065, depth=4.2, location=(px, py, 2.8)); bpy.context.object.data.materials.append(IRON)
    cu = bpy.data.curves.new('crook', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = .045; sp = cu.splines.new('BEZIER'); sp.bezier_points.add(2)
    for b_, co in zip(sp.bezier_points, [(px, py, 4.85), (px, py + .55, 5.35), (px, py + 1.05, 5.0)]): b_.co = co; b_.handle_left_type = b_.handle_right_type = 'AUTO'
    o = bpy.data.objects.new('crook', cu); cu.materials.append(IRON); S.collection.objects.link(o)
    add_box(IRON, px - .2, px + .2, py + .85, py + 1.25, 4.85, 4.98); add_box(LAMPGLASS, px - .14, px + .14, py + .91, py + 1.19, 4.5, 4.85); add_box(IRON, px - .17, px + .17, py + .88, py + 1.22, 4.42, 4.5)
    lights.append(point_light((px, py + 1.05, 4.62), (1, .62, .3), 500, .12, 'lamp')); points['lamps'].append((px, py + 1.05, 4.67))
for lx in (-46, -22.8, 2.5, 15.2): lamp(lx, -7.65)

# the bakery's sidewalk: a chalkboard sign and two little lit trees in planters
add_prism_yz(WOOD, [(-2.4, 0), (-2.65, .95), (-2.75, .95), (-3.0, 0)], 3.4, 4.05)

add_prism_yz(CHALK, [(-2.42, .25), (-2.62, .88), (-2.63, .88), (-2.43, .25)], 3.46, 3.99)
bpy.ops.object.text_add(location=(3.725, -2.54, .62), rotation=(math.radians(73), 0, 0)); t = bpy.context.object; t.data.body = 'Fresh\nsourdough'; t.data.align_x = 'CENTER'; t.data.size = .1; t.data.materials.append(CREAM)
for px, py, h in ((2.55, -.75, 1.45), (5.55, -.75, 1.25)):   # little evergreens in planters, wound with lights
    add_box(WOOD, px - .32, px + .32, py - .32, py + .32, 0, .5)
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=.42 * h / 1.5, depth=h, location=(px, py, .5 + h / 2)); o = bpy.context.object; o.data.materials.append(LEAF)
    for i in range(22):
        t = i / 22; a = t * 5 * math.tau; rr = .42 * h / 1.5 * (1 - t) + .02
        p = (px + rr * math.cos(a), py + rr * math.sin(a), .55 + t * h * .95)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=.022, location=p); bpy.context.object.data.materials.append(BULB)
        if math.sin(a) < 0: points['bulbs'].append(p)

flush()

# planters with small lit evergreens either side of the stoop foot

# ---------------------------------------------------------------- sky, camera, render
world = bpy.data.worlds.new('sky'); S.world = world; world.use_nodes = True; wn = world.node_tree.nodes
sky = wn.new('ShaderNodeTexSky'); sky.sky_type = 'MULTIPLE_SCATTERING'; sky.sun_elevation = math.radians(-3.5); sky.sun_rotation = math.radians(200); sky.altitude = 40
bg = wn['Background']; bg.inputs['Strength'].default_value = 1.4; world.node_tree.links.new(sky.outputs[0], bg.inputs[0])

cam_d = bpy.data.cameras.new('cam'); cam_d.lens = 26; cam = bpy.data.objects.new('cam', cam_d); S.collection.objects.link(cam); S.camera = cam
CAM = [float(v) for v in (sys.argv[5].split(',') if len(sys.argv) > 5 else '12.5,-18.5,1.65,-4.5,0,.13'.split(','))]
cam.location = CAM[:3]; d = Vector((CAM[3], CAM[4], 0)) - Vector((CAM[0], CAM[1], 0))
cam.rotation_euler = (math.pi / 2, 0, math.atan2(-d.x, d.y))   # level camera, verticals stay straight; the lens shift frames the facades
cam_d.dof.use_dof = True; cam_d.dof.focus_distance = (Vector((3, -3, 3)) - cam.location).length; cam_d.dof.aperture_fstop = 5.6
cam_d.shift_y = CAM[5]

S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = SAMPLES; S.cycles.use_adaptive_sampling = True; S.cycles.adaptive_threshold = .02
S.cycles.use_denoising = True; S.cycles.denoiser = 'OPENIMAGEDENOISE'; S.cycles.max_bounces = 6; S.cycles.transparent_max_bounces = 4
S.cycles.blur_glossy = 1.0; S.cycles.sample_clamp_indirect = 8; S.cycles.use_light_tree = True
S.render.resolution_x = W; S.render.resolution_y = H; S.render.resolution_percentage = 100
S.view_settings.view_transform = 'AgX'
try: S.view_settings.look = 'AgX - Punchy'
except Exception: pass
S.view_settings.exposure = 1.1
# depth haze from the mist pass and a soft bloom round the lamps, done in the compositor
S.render.compositor_device = 'CPU'
S.view_layers[0].use_pass_mist = True
ms = S.world.mist_settings; ms.start = 12; ms.depth = 90; ms.falloff = 'QUADRATIC'
ct = bpy.data.node_groups.new('comp', 'CompositorNodeTree'); S.compositing_node_group = ct; cn = ct.nodes
ct.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
rl = cn.new('CompositorNodeRLayers'); go = cn.new('NodeGroupOutput')
mm = cn.new('ShaderNodeMath'); mm.operation = 'MULTIPLY'; mm.inputs[1].default_value = .42; ct.links.new(rl.outputs['Mist'], mm.inputs[0])
fog = cn.new('ShaderNodeMix'); fog.data_type = 'RGBA'; ct.links.new(mm.outputs[0], fog.inputs['Factor']); ct.links.new(rl.outputs['Image'], fog.inputs[6]); fog.inputs[7].default_value = (.03, .045, .085, 1)
gl = cn.new('CompositorNodeGlare'); gl.inputs['Type'].default_value = 'Bloom'; gl.inputs['Threshold'].default_value = .9; gl.inputs['Strength'].default_value = .35; gl.inputs['Size'].default_value = .6
ct.links.new(fog.outputs[2], gl.inputs['Image']); ct.links.new(gl.outputs['Image'], go.inputs[0])
S.render.image_settings.file_format = 'PNG'; S.render.filepath = OUT
if not (len(sys.argv) > 6 and sys.argv[6] == 'points'): bpy.ops.render.render(write_still=True)

# where things land in the frame (0..1, from the top-left), for the live layer on the page
bpy.context.view_layer.update()
def at(p):
    v = world_to_camera_view(S, cam, Vector(p)); return [round(v.x, 4), round(1 - v.y, 4)]
out = {'size': [W, H], 'lamps': [at(p) for p in points['lamps']], 'bulbs': [at(p) for p in points['bulbs']], 'sconces': [at(p) for p in points['sconces']],
       'chimney': at(points['chimney']), 'shop': [at((points['shop'][0], 0, points['shop'][3])), at((points['shop'][1], 0, points['shop'][2]))],
       'bakeryWindows': [at((p[0], p[1], p[2])) for p in points['windows'] if p[4]],
       'litWindows': [at((p[0], p[1], p[2])) for p in points['windows'] if not p[4]],
       # a car coming up the street from the avenue, every 5 m: its two headlights and their reflection on the wet road
       'lane': [[at((x_, -10.5, .65)), at((x_, -12.1, .65))] for x_ in range(-60, 21, 5)],
       'laneWet': [at((x_, -11.3, -.15)) for x_ in range(-60, 21, 5)],
       'shopFloor': [at(((points['shop'][0] + points['shop'][1]) / 2, -2.2, 0)), at((points['shop'][0], -3.5, 0)), at((points['shop'][1], -3.5, 0))]}
json.dump(out, open(OUT.rsplit('.', 1)[0] + '.json', 'w'))
print('done', OUT)
