# An Upper West Side side street at blue hour, with one bakery brownstone, built from boxes and rendered in Cycles.
# Run: bpyenv/bin/python street-render.py OUT.png WIDTH HEIGHT SAMPLES [camera] [mode]
#   camera: x,y,z,lookx,looky,shift (default 12.5,-18.5,1.65,-4.5,0,.13)
#   mode:   points       no render, only OUT.json
#           taxi         the yellow cab alone at each spot along its lane, as cut-outs in OUT-taxi/ (then scripts/taxi-sheet.py)
#           taxiview:X   the scene with the cab parked at X metres, to look at it (optional crop x0,y0,x1,y1 after it)
# Writes OUT.png and OUT.json (where the lamps, windows, chimney and lights land in the frame, for the live layer).
import bpy, bmesh, math, json, sys, random
from mathutils import Vector, Matrix
from bpy_extras.object_utils import world_to_camera_view

OUT, W, H, SAMPLES = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
R = random.Random(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene

# ---------------------------------------------------------------- materials
def node_mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes['Principled BSDF']; return m, nt, p

def snowify(nt, p, base_socket_from, amount=1.0, scale=1.6, col=(.82, .85, .92)):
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
    nt.links.new(base_socket_from, mix.inputs[6]); mix.inputs[7].default_value = (*col, 1)
    nt.links.new(mix.outputs[2], p.inputs['Base Color'])
    rmix = n.new('ShaderNodeMix'); rmix.data_type = 'FLOAT'; nt.links.new(mul2.outputs[0], rmix.inputs['Factor'])
    rmix.inputs[2].default_value = p.inputs['Roughness'].default_value; rmix.inputs[3].default_value = .55
    nt.links.new(rmix.outputs[0], p.inputs['Roughness'])

def stone(name, c1, c2, rough=.8, scale=9, bump=.25, snow=1.0, coord='Object', snowcol=(.82, .85, .92)):
    m, nt, p = node_mat(name); n = nt.nodes
    tc = n.new('ShaderNodeTexCoord'); nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = scale; nz.inputs['Detail'].default_value = 10; nz.inputs['Roughness'].default_value = .62
    nt.links.new(tc.outputs[coord], nz.inputs['Vector'])
    ramp = n.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = (*c1, 1); ramp.color_ramp.elements[1].color = (*c2, 1)
    ramp.color_ramp.elements[0].position = .35; ramp.color_ramp.elements[1].position = .68
    nt.links.new(nz.outputs['Fac'], ramp.inputs[0])
    b = n.new('ShaderNodeBump'); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = .02; nt.links.new(nz.outputs['Fac'], b.inputs['Height']); nt.links.new(b.outputs[0], p.inputs['Normal'])
    p.inputs['Roughness'].default_value = rough
    if snow: snowify(nt, p, ramp.outputs[0], snow, col=snowcol)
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
FLOURED = stone('floured', (.3, .12, .035), (.52, .27, .09), .6, 22, .6, .8, snowcol=(.75, .68, .56))   # boules dusted with flour
GOLDCRUST = stone('goldcrust', (.5, .26, .07), (.68, .42, .14), .45, 30, .4, 0)
SIGNGOLD = glow('signgold', (1, .72, .32), 7)
XMAS = [glow('xr', (1, .08, .04), 14), glow('xg', (.1, 1, .2), 10), glow('xa', (1, .6, .12), 14), glow('xb', (.2, .4, 1), 12)]
FLAME = glow('flame', (1, .62, .25), 30)
PLATE = plain('plate', (.8, .78, .72), .25)
KRAFT = plain('kraft', (.42, .28, .15), .8)
FIR = plain('fir', (.01, .06, .02), .75)
RIBBON = plain('ribbon', (.45, .01, .01), .35)
FAIRY = glow('fairy', (1, .86, .62), 16)
PLASTER = stone('bakerywall', (.2, .07, .04), (.3, .12, .06), .85, 30, .5, 0)   # old brick inside
TILE = stone('tile', (.7, .66, .58), (.8, .76, .68), .3, 40, .3, 0)
PENDANT = glow('pendant', (1, .62, .3), 6)

def sign_font():
    # the site's heading face, Fraunces (OFL), made into a TTF for Blender; Blender's own font if that can't be done
    import os
    src = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'node_modules', '@fontsource-variable', 'fraunces', 'files', 'fraunces-latin-wght-normal.woff2')
    out = os.path.join(os.path.dirname(OUT) or '.', 'fraunces-560.ttf')
    try:
        if not os.path.exists(out):
            from fontTools.ttLib import TTFont
            from fontTools.varLib.instancer import instantiateVariableFont
            f = instantiateVariableFont(TTFont(src), {'wght': 560}); f.flavor = None; f.save(out)
        return bpy.data.fonts.load(out)
    except Exception as e:
        print('sign font: using the default font', e); return None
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

points = {'lamps': [], 'bulbs': [], 'windows': [], 'shop': None, 'chimney': None, 'sconces': [], 'steam': [], 'marquee': [], 'candles': [], 'xmas': [], 'sign': None, 'pendants': [], 'treeLights': []}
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

def window(cx, z0, z1, w, lit, hood, sill=True, trim=TRIM, muntin=True, wreath=False, interior=False):
    x0, x1 = cx - w / 2, cx + w / 2
    # the room behind, then the glass and the sash
    if not interior: room_obj(lit, x0 - 1.2, x1 + 1.2, z0 - .6, z1 + .5)
    if lit is not DARKROOM and muntin and not interior:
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

def christmas_window(bx, z0, z1, tree, r, wreath=True):
    """An electric candle on the sill, a swag of greens with coloured lights under the hood, and maybe a tree inside."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=.03, depth=.26, location=(bx, .36, z0 + .13)); bpy.context.object.data.materials.append(CREAM)
    p = (bx, .36, z0 + .29); bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=.026, location=p); o = bpy.context.object; o.scale[2] = 1.5; o.data.materials.append(FLAME); points['candles'].append(p)
    for i in range(17):
        t = i / 16; x = bx - .55 + t * 1.1; z = z1 + .12 - .24 * math.sin(math.pi * t)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r.uniform(.06, .09), location=(x, -.2, z)); bpy.context.object.data.materials.append(LEAF)
        if i % 2 == 0:
            c = (i // 2) % 4; p = (x, -.28, z - .05); bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=.024, location=p)
            bpy.context.object.data.materials.append(XMAS[c]); points['xmas'].append([*p, c])
    for side in (-1, 1):   # the swag's ends hang down a little
        for k in range(3):
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=.06, location=(bx + side * .56, -.2, z1 + .05 - k * .11)); bpy.context.object.data.materials.append(LEAF)
    if wreath and not tree:
        zc = z0 + (z1 - z0) * .6
        bpy.ops.mesh.primitive_torus_add(major_radius=.2, minor_radius=.055, location=(bx, .18, zc), rotation=(math.pi / 2, 0, 0)); bpy.context.object.data.materials.append(FIR)
        for k in range(7):
            a = k / 7 * math.tau + .3; bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=.026, location=(bx + .2 * math.cos(a), .12, zc + .2 * math.sin(a))); bpy.context.object.data.materials.append(BERRY)
        for sd in (-1, 1):   # a red bow at the bottom
            bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=8, radius=.05, location=(bx + sd * .05, .11, zc - .2)); o = bpy.context.object; o.scale = (1.3, .5, .8); o.data.materials.append(RIBBON)
    if tree:
        h = 1.55; bpy.ops.mesh.primitive_cone_add(vertices=32, radius1=.42, depth=h, location=(bx, .95, z0 - .15 + h / 2)); bpy.context.object.data.materials.append(FIR)
        for i in range(36):
            t = i / 36; a = t * 6 * math.tau; rr = .42 * (1 - t) + .02
            bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=.022, location=(bx + rr * math.cos(a), .95 + rr * math.sin(a), z0 - .1 + t * h * .95))
            bpy.context.object.data.materials.append(XMAS[i % 4])
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=.04, location=(bx, .95, z0 - .1 + h)); bpy.context.object.data.materials.append(GOLD)

DARK = {(-4.88, 2), (-1.22, 1), (7.32, 2), (9.15, 2)}   # windows Logan asked to have dark (x of the bay, floor)

def rowhouse(x0, w, kind, flip, floors=4, bakery=False, seed=0, dim=False):
    r = random.Random(seed)
    wallm = {'brown': BROWN, 'brown2': BROWN2, 'brick': BRICK, 'lime': LIME, 'bakery': BAKE}[kind]
    trimm = LIME if kind in ('brick',) else (TRIM if kind != 'lime' else BROWN2)
    top = FL[floors][0] if floors < len(FL) else 14.5
    bays = [x0 + w * f for f in (.2, .5, .8)]
    door_bay = bays[0] if not flip else bays[2]
    holes, wins = [], []
    def lit_pick(level, bx=None):
        if bakery: return ROOM_WARM
        if bx is not None and (round(bx, 2), level) in DARK: r.random(); return DARKROOM
        v = r.random()
        v = v * (1.8 if dim else 1)
        return ROOM_WARM if v < .13 else ROOM_SOFT if v < .21 else ROOM_TV if v < .24 else DARKROOM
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
        # the window display: boules and a focaccia on a stand up front, then shelves of batards, pinwheels and baguettes
        def ob(mat, rot=None):
            o = bpy.context.object; o.data.materials.append(mat); bpy.ops.object.shade_smooth()
            if rot: o.rotation_euler = rot
            return o
        add_box(WOOD, sx0 + .06, sx1 - .06, .14, .62, .35, .45)
        mid = (sx0 + sx1) / 2
        for i, lx in enumerate([sx0 + .32, sx0 + .7, mid + .55, sx1 - .62, sx1 - .3]):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=.17, location=(lx, .36 + (i % 2) * .08, .52))
            o = ob(FLOURED); o.scale = (1, 1, .62)
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=.26, depth=.03, location=(mid - .15, .38, .7)); ob(PLATE)     # cake stand
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=.035, depth=.25, location=(mid - .15, .38, .57)); ob(PLATE)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(mid - .15, .38, .75)); o = ob(GOLDCRUST); o.scale = (.36, .3, .06); o.rotation_euler[2] = .2
        bpy.ops.object.modifier_add(type='BEVEL'); o.modifiers[-1].width = .025; o.modifiers[-1].segments = 3
        for k in range(3):   # bags of crackers, tied with string
            add_box(KRAFT, mid + .05 + k * .16, mid + .17 + k * .16, .2, .28, .45, .72 - k * .02)
        for sz, kind in ((1.0, 'batard'), (1.38, 'pinwheel')):
            add_box(WOOD, sx0 + .1, sx1 - .1, .48, 1.0, sz - .04, sz)
            n = int((sx1 - sx0) / (.34 if kind == 'batard' else .22))
            for i in range(n):
                lx = sx0 + .28 + i * (sx1 - sx0 - .56) / max(1, n - 1)
                if kind == 'batard':
                    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=.14, location=(lx, .7, sz + .07))
                    o = ob(FLOURED if i % 2 else CRUST); o.scale = (1.4, .75, .55); o.rotation_euler[2] = r.uniform(-.25, .25)
                else:
                    bpy.ops.mesh.primitive_torus_add(major_radius=.06, minor_radius=.035, location=(lx, .66, sz + .035)); ob(GOLDCRUST)
                    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=.03, location=(lx, .66, sz + .05)); ob(BERRY)
        for i in range(9):
            bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=.038, depth=.8, location=(sx1 - .5 + (i % 5) * .075, .8 + (i // 5) * .07, 1.42))
            ob(GOLDCRUST, (r.uniform(-.25, .25), r.uniform(-.35, .35), 0))
        bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=.2, depth=.3, location=(sx1 - .35, .84, 1.1)); ob(WOOD)   # their basket
        lights.append(area_light(((sx0 + sx1) / 2, .9, 1.7), (sx1 - sx0, .8), (1, .6, .3), 420, (0, 0, 0), 'shoplight'))
        lights.append(area_light(((sx0 + sx1) / 2, .3, 1.68), (sx1 - sx0 - .2, .2), (1, .66, .38), 160, (0, 0, 0), 'displaylight'))
        lights.append(area_light(((sx0 + sx1) / 2, -.7, 1.6), (sx1 - sx0, .4), (1, .62, .32), 320, (0, 0, 0), 'shopspill'))
    # parlor floor: tall windows and the door
    for bx in bays:
        if abs(bx - door_bay) < .01: continue
        holes.append(window(bx, 2.45, 5.0, 1.05, lit_pick(1, bx), 'cornice', trim=trimm, interior=bakery))
        wins.append(((bx - .52, bx + .52, 2.45, 5.0), 1))
        if bakery:   # window box of greens with tiny lights and a wreath in each parlor window
            add_box(WOOD, bx - .65, bx + .65, -.42, -.05, 2.2, 2.42)
            for i in range(14):
                bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r.uniform(.09, .14), location=(bx - .58 + i * .09, -.26 + r.uniform(-.08, .08), 2.48 + r.uniform(0, .08)))
                bpy.context.object.data.materials.append(LEAF)
            for i in range(9):
                p = (bx - .56 + i * .14, -.4, 2.5 + .04 * math.sin(i)); bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=6, radius=.018, location=p); bpy.context.object.data.materials.append(BULB); points['bulbs'].append(p)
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
        # a green awning across the front above the parlor windows, the name glowing on its valance
        gx0, gx1 = x0 + .2, x0 + w - .2
        v = [(gx0, .02, 6.4), (gx1, .02, 6.4), (gx1, -.95, 5.88), (gx0, -.95, 5.88)]
        add_mesh(AWN, v + [(x, y, z + .04) for x, y, z in v], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)])
        for xs in (gx0, gx1 - .04):   # side cheeks
            add_prism_yz(AWN, [(.02, 6.4), (-.95, 5.88), (-.95, 5.2), (.02, 6.3)], xs, xs + .04)
        add_box(AWN, gx0, gx1, -.99, -.95, 5.2, 5.92)
        for i in range(int((gx1 - gx0) / .3)):
            sx = gx0 + .15 + i * .3; bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=.15, depth=.04, location=(sx, -.97, 5.2), rotation=(math.pi / 2, 0, 0))
            bpy.context.object.data.materials.append(AWN)
        add_box(GOLD, gx0, gx1, -1.0, -.95, 5.86, 5.9)
        bpy.ops.object.text_add(location=(x0 + w / 2, -1.0, 5.36), rotation=(math.pi / 2, 0, 0)); t = bpy.context.object
        t.data.body = 'Brownstone Kitchen'; t.data.align_x = 'CENTER'; t.data.size = .46; t.data.extrude = .01
        fnt = sign_font()
        if fnt: t.data.font = fnt
        t.data.materials.append(SIGNGOLD)
        points['sign'] = ((gx0 + .4, -1.0, 5.3), (gx1 - .4, -1.0, 5.85))
        lights.append(area_light((x0 + w / 2, -2.6, 4.7), (w - .8, .3), (1, .7, .42), 110, (math.radians(105), 0, 0), 'signwash'))
        # the bakery seen through the parlor windows: shelves of bread on the back wall, a counter, pendant lights
        y0, y1, f0, f1 = .45, 4.6, 1.95, 5.45
        add_box(WOOD, x0, x0 + w, y0, y1, f0 - .05, f0); add_box(WOOD, x0, x0 + w, y0, y1, f1, f1 + .05)
        for by in (1.1, 2.2, 3.3): add_box(WOOD, x0, x0 + w, by, by + .18, f1 - .22, f1)   # ceiling beams
        add_box(PLASTER, x0, x0 + .08, y0, y1, f0, f1); add_box(PLASTER, x0 + w - .08, x0 + w, y0, y1, f0, f1); add_box(PLASTER, x0, x0 + w, y1 - .05, y1, f0, f1)
        add_box(TILE, x0 + .08, x0 + w - .08, y1 - .07, y1 - .05, f0 + .9, f0 + 2.6)
        for k, zz in enumerate((f0 + 1.05, f0 + 1.6, f0 + 2.15)):
            add_box(WOOD, x0 + .5, x0 + w - .5, y1 - .4, y1 - .07, zz - .04, zz)
            n = int((w - 1.2) / .3)
            for i in range(n):
                lx = x0 + .75 + i * (w - 1.5) / max(1, n - 1)
                if (i + k) % 5 == 4:
                    add_box(WOOD, lx - .13, lx + .13, y1 - .32, y1 - .12, zz, zz + .14)
                    for j in range(4):
                        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=.03, depth=.5, location=(lx - .08 + j * .05, y1 - .22, zz + .3)); o = bpy.context.object; o.rotation_euler = (r.uniform(-.2, .2), r.uniform(-.25, .25), 0); o.data.materials.append(GOLDCRUST)
                else:
                    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=.13, location=(lx, y1 - .24, zz + .07))
                    o = bpy.context.object; o.scale = (1.15, .9, .58) if k else (1.4, .75, .5); o.data.materials.append((FLOURED, CRUST, GOLDCRUST)[(i + k) % 3]); bpy.ops.object.shade_smooth()
        add_box(CHALK, x0 + 1.2, x0 + w - 1.2, y1 - .1, y1 - .07, f0 + 2.65, f0 + 3.3)
        bpy.ops.object.text_add(location=(x0 + w / 2, y1 - .11, f0 + 2.88), rotation=(math.pi / 2, 0, 0)); t = bpy.context.object; t.data.body = 'Fresh from the oven'; t.data.align_x = 'CENTER'; t.data.size = .2; t.data.materials.append(CREAM)
        if fnt: t.data.font = fnt
        cx0, cx1 = x0 + 1.9, x0 + w - .45   # the counter, a marble top, loaves on stands
        add_box(WOOD, cx0, cx1, 2.45, 3.05, f0, f0 + .95); add_box(PLATE, cx0 - .04, cx1 + .04, 2.41, 3.09, f0 + .95, f0 + 1.0)
        for i, lx in enumerate([cx0 + .35, (cx0 + cx1) / 2, cx1 - .4]):
            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=.2, depth=.02, location=(lx, 2.7, f0 + 1.2)); bpy.context.object.data.materials.append(PLATE)
            bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=.03, depth=.2, location=(lx, 2.7, f0 + 1.1)); bpy.context.object.data.materials.append(PLATE)
            bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=10, radius=.15, location=(lx, 2.7, f0 + 1.28)); o = bpy.context.object; o.scale = (1, 1, .6); o.data.materials.append(FLOURED if i != 1 else GOLDCRUST); bpy.ops.object.shade_smooth()
        for i, lx in enumerate((x0 + 2.4, x0 + w / 2 + .4, x0 + w - 1.0)):   # pendant lights
            add_box(IRON, lx - .006, lx + .006, 2.75, 2.76, f0 + 2.55, f1)
            bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=.15, location=(lx, 2.75, f0 + 2.45)); bpy.context.object.data.materials.append(PENDANT)
            points['pendants'].append((lx, 2.75, f0 + 2.45))
        lights.append(area_light((x0 + w / 2, 2.4, f1 - .05), (w - .4, 3.2), (1, .62, .32), 200, (0, 0, 0), 'bakeryroom'))
        lights.append(point_light((x0 + w / 2, 1.2, f0 + 2.2), (1, .6, .3), 30, .4, 'bakeryfill'))
    # upper floors
    for li, (fz0, fz1) in enumerate(FL[2:floors], start=2):
        h = fz1 - fz0
        for bx in bays:
            z0, z1 = fz0 + (.95 if bakery and li == 2 else .55), fz1 - .45
            tree = bakery and li == 2 and bx == bays[1]
            holes.append(window(bx, z0, z1, .95, lit_pick(li, bx), 'lintel' if li > 2 else 'cornice', trim=trimm, muntin=not tree))
            wins.append(((bx - .47, bx + .47, z0, z1), li))
            if bakery: christmas_window(bx, z0, z1, tree, r, wreath=not (li == 3 and bx != bays[1]))
    # the wall itself, the belt course and the rusticated base
    wall_with_holes(wallm, x0, x0 + w, -.9, top + .9, holes)
    add_box(trimm, x0, x0 + w, -.12, .02, 1.75, 1.92)
    for z in (.4, .9, 1.4): add_box(wallm, x0, x0 + w, -.03, 0, z, z + .025)
    # cornice with brackets and dentils, then the roof and a chimney
    add_box(CORN, x0, x0 + w, -.75, .05, top + .35, top + 1.0); add_box(CORN, x0 - .02, x0 + w + .02, -.85, .05, top + .92, top + 1.06)
    for i in range(5): bx = x0 + .2 + i * (w - .4) / 4; add_box(CORN, bx - .1, bx + .1, -.7, .02, top - .1, top + .35)
    for i in range(int(w / .2)): add_box(CORN, x0 + .05 + i * .2, x0 + .15 + i * .2, -.78, -.7, top + .3, top + .42)
    add_box(ROOF, x0, x0 + w, 0, 16, top + .9, top + 1.0)
    if bakery: add_box(wallm, x0, x0 + w, 1.5, 16, -1, 1.9); add_box(wallm, x0, x0 + w, 4.6, 16, 1.9, 5.5); add_box(wallm, x0, x0 + w, 1.5, 16, 5.5, top + .9)
    else: add_box(wallm, x0, x0 + w, 1.5, 16, -1, top + .9)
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
    rowhouse(x, w, 'bakery' if bak else kinds[i], flip=(False if bak else True if i == 10 else i % 2 == 1), floors=5 if kinds[i] == 'brick' and not bak else 4, bakery=bak, seed=i * 13 + 5, dim=(i == 10))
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
        mat = ROOM_WARM if lit < .1 else ROOM_SOFT if lit < .17 else ROOM_TV if lit < .19 else DARKROOM
        add_box(mat, AX - .02, AX + .01, y, y + 1.3, z0, z0 + 1.9); add_box(TRIM, AX, AX + .12, y - .1, y + 1.4, z0 - .14, z0)
    for k in range(8):          # street front
        x_ = AX - 2.5 - k * 3.4; lit = R.random()
        mat = ROOM_WARM if lit < .1 else ROOM_SOFT if lit < .17 else DARKROOM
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
    r = random.Random(seed); cu = bpy.data.curves.new('tree', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = 1; cu.bevel_resolution = 3
    segs = []   # branch segments the fairy lights are wound along
    def branch(start, d, length, rad, depth, taper=.55, wiggle=.25):
        sp = cu.splines.new('POLY'); pts = [start]; n = 4
        for i in range(n):
            d = (d + Vector((r.uniform(-wiggle, wiggle), r.uniform(-wiggle, wiggle), r.uniform(-.05, .2)))).normalized(); pts.append(pts[-1] + d * length / n)
        sp.points.add(len(pts) - 1)
        for i, q in enumerate(pts): sp.points[i].co = (*q, 1); sp.points[i].radius = rad * (1 - taper * i / n)
        if depth >= 1: segs.extend(zip(pts[:-1], pts[1:]))
        if depth > 0:
            for k in range(r.choice((2, 3))):
                t = r.uniform(.45, 1.0); base = pts[int(t * n)]
                nd = (d + Vector((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(.1, .9)))).normalized()
                branch(base, nd, length * r.uniform(.55, .75), rad * .55, depth - 1)
        return pts
    # the trunk grows nearly straight, and the main limbs start from where it actually ends, so nothing floats
    trunk = branch(Vector((px, py, 0)), Vector((0, 0, 1)), h * .44, .15, 0, taper=.3, wiggle=.06)
    limbs = []
    for k in range(4):
        a = k / 4 * math.tau + r.uniform(-.4, .4); base = trunk[-1 - (k % 2)]
        limbs.append(branch(base.copy(), Vector((math.cos(a) * .8, math.sin(a) * .8, 1)).normalized(), h * .5, .1, 3))
    # warm white fairy lights wound through the limbs: one mesh of tiny spheres
    bm = bmesh.new(); lit = []
    for i in range(170):
        p0, p1 = segs[r.randrange(len(segs))]; q = p0.lerp(p1, r.random()) + Vector((r.uniform(-.06, .06), r.uniform(-.06, .06), r.uniform(-.04, .04)))
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=.022, matrix=Matrix.Translation(q)); lit.append(tuple(q))
    # Logan 2026-12-16: "The tree should be fixed then wrapped in white Christmas lights": a string wound round the trunk
    # from low down and on up each main limb, a bulb about every 11 cm
    def wrap(pts, r0, r1, z_from=0., pitch=.2):
        seg = [(a, b) for a, b in zip(pts[:-1], pts[1:])]; total = sum((b - a).length for a, b in seg); s_ = 0.; ang = r.uniform(0, math.tau)
        for a, b in seg:
            d = b - a; L = d.length; d = d / L; e1 = d.cross(Vector((0, 0, 1)) if abs(d.z) < .95 else Vector((1, 0, 0))).normalized(); e2 = d.cross(e1)
            u = 0.
            while u < L:
                rad = r0 + (r1 - r0) * (s_ + u) / total + .022; q = a + d * u + (e1 * math.cos(ang) + e2 * math.sin(ang)) * rad
                if q.z > z_from:
                    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=.02, matrix=Matrix.Translation(q)); lit.append(tuple(q))
                step = .11; ang += step / max(.05, rad) * (1 / math.hypot(1, pitch / (math.tau * rad))); u += step * pitch / math.hypot(math.tau * rad, pitch)
            s_ += L
    wrap(trunk, .15, .105, .5)
    for lb in limbs: wrap(lb[:3], .1, .07)
    me = bpy.data.meshes.new('treelights'); bm.to_mesh(me); bm.free(); me.materials.append(FAIRY)
    ob = bpy.data.objects.new('treelights', me); S.collection.objects.link(ob)
    points['treeLights'].extend(lit[::3])
    o = bpy.data.objects.new('tree', cu); cu.materials.append(BARK); S.collection.objects.link(o)
    for gx0, gx1, gy0, gy1 in [(px - .8, px + .8, py - .8, py - .76), (px - .8, px + .8, py + .76, py + .8), (px - .8, px - .76, py - .8, py + .8), (px + .76, px + .8, py - .8, py + .8)]:
        add_box(IRON, gx0, gx1, gy0, gy1, 0, .04)
    add_box(SNOW, px - .76, px + .76, py - .76, py + .76, -.05, .02)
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

# the bakery's sidewalk: two little lit trees in planters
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
MODE = sys.argv[6] if len(sys.argv) > 6 else ''

# ---------------------------------------------------------------- the yellow cab that comes up the street
# Built here like everything else. `taxi` mode renders it alone, lit by this street, at each spot along its lane, as
# cut-outs the page moves behind the headlights; `taxiview:x` renders the scene with the cab parked at x to look at it.
LANE_Y, ROAD_Z = -11.3, -.15
def build_taxi():
    """A yellow sedan cab, nose at local x = 0 and heading +x, wheels on z = 0. Every part hangs off one empty."""
    root = bpy.data.objects.new('taxi', None); S.collection.objects.link(root)
    def paint(name, c, rough=.3, coat=1.):
        m, nt, p = node_mat(name); p.inputs['Base Color'].default_value = (*c, 1); p.inputs['Roughness'].default_value = rough
        p.inputs['Coat Weight'].default_value = coat; p.inputs['Coat Roughness'].default_value = .04; return m
    YEL = paint('taxi-yellow', (.95, .53, .006)); GLASS = paint('taxi-glass', (.012, .014, .02), .03, 0)
    BLK = plain('taxi-black', (.012, .012, .013), .5); TYRE = plain('taxi-tyre', (.02, .02, .02), .85)
    CHROME = plain('taxi-chrome', (.62, .62, .65), .18, 1.); WHITE = plain('taxi-white', (.8, .8, .78), .4); PLATE_ = plain('taxi-plate', (.85, .55, .08), .4)
    HEAD = glow('taxi-head', (1, .93, .8), 30); TAIL = glow('taxi-tail', (1, .03, .02), 6); AMBER = glow('taxi-amber', (1, .4, .04), 4); TOP = glow('taxi-toplight', (1, .8, .32), 5)
    def put(name, m, bm, smooth=True):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        if smooth:
            for f_ in me.polygons: f_.use_smooth = True
            me.set_sharp_from_angle(angle=math.radians(40))
        me.materials.append(m); o = bpy.data.objects.new(name, me); S.collection.objects.link(o); o.parent = root; return o
    def prism(prof, half, top=None, bev=.05):
        """an outline in x-z pushed out to y = +-half; `top` narrows it toward its highest point (the cabin leans in)"""
        z0 = min(z for _, z in prof); z1 = max(z for _, z in prof); bm = bmesh.new(); k = len(prof)
        yy = lambda z: half * (1 - (1 - top) * (z - z0) / (z1 - z0)) if top else half
        a = [bm.verts.new((x, -yy(z), z)) for x, z in prof]; b = [bm.verts.new((x, yy(z), z)) for x, z in prof]
        bm.faces.new(a); bm.faces.new(b[::-1])
        for i in range(k): bm.faces.new((a[i], b[i], b[(i + 1) % k], a[(i + 1) % k]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if bev: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bev, segments=3, profile=.5, affect='EDGES')
        return bm
    def cyl(bm, x, y, z, rad, depth, seg=32):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=rad, radius2=rad, depth=depth, matrix=Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    parts = {}
    def box(m, x0, x1, y0, y1, z0, z1):
        bm = parts.setdefault(m.name, (m, bmesh.new()))[1]
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)) @ Matrix.Diagonal((abs(x1 - x0), abs(y1 - y0), abs(z1 - z0), 1)))
    HALF, AXLES, WR = .93, (-.88, -3.80), .33
    # body, with the four wheel wells cut out of it
    body = put('taxi-body', YEL, prism([(0, .36), (0, .70), (-.12, .80), (-1.30, .97), (-3.85, 1.0), (-4.68, .96), (-4.78, .84), (-4.78, .36), (-4.62, .24), (-.16, .24)], HALF, bev=.06))
    body.data.materials.append(BLK)
    cb = bmesh.new()
    for ax in AXLES:
        for s_ in (-1, 1): cyl(cb, ax, s_ * (HALF - .1), WR, WR + .085, .5)
    cut = put('taxi-cut', BLK, cb, False)
    mod = body.modifiers.new('wells', 'BOOLEAN'); mod.object = cut; mod.operation = 'DIFFERENCE'; mod.solver = 'EXACT'
    bpy.context.view_layer.update(); me2 = bpy.data.meshes.new_from_object(body.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    body.modifiers.clear(); body.data = me2; bpy.data.objects.remove(cut)
    for f_ in me2.polygons:      # inside the wells it is dark
        c = f_.center
        if abs(c.y) < HALF - .004 and any(math.hypot(c.x - ax, c.z - WR) < WR + .09 for ax in AXLES): f_.material_index = 1
    # cabin: yellow shell, dark glass set into it
    CZ0, CZ1, CH, CT = .94, 1.47, .90, .80
    put('taxi-cabin', YEL, prism([(-1.18, CZ0), (-1.98, 1.45), (-3.30, CZ1), (-4.02, .97)], CH, CT, .05))
    cy = lambda z: CH * (1 - (1 - CT) * (z - CZ0) / (CZ1 - CZ0))
    xf = lambda z: -1.18 - (z - .94) * .8 / .51; xr = lambda z: -4.02 + (z - .97) * .72 / .5
    gb = bmesh.new()
    for s_ in (-1, 1):
        for poly in ([(xf(1.0) - .14, 1.0), (xf(1.40) - .14, 1.40), (-2.62, 1.40), (-2.62, 1.0)], [(-2.72, 1.0), (-2.72, 1.40), (xr(1.40) + .14, 1.40), (xr(1.0) + .14, 1.0)]):
            gb.faces.new([gb.verts.new((x, s_ * (cy(z) + .006), z)) for x, z in poly])
    for line, nrm in ((xf, (.537, .843)), (xr, (-.57, .82))):      # windshield and rear window
        gb.faces.new([gb.verts.new((line(z) + nrm[0] * .007, s_ * (cy(z) - .09), z + nrm[1] * .007)) for z, s_ in ((1.0, -1), (1.0, 1), (1.41, 1), (1.41, -1))])
    put('taxi-glass', GLASS, gb, False)
    # wheels
    tb, hb = bmesh.new(), bmesh.new()
    for ax in AXLES:
        for s_ in (-1, 1):
            cyl(tb, ax, s_ * (HALF - .135), WR, WR, .23, 40); cyl(hb, ax, s_ * (HALF - .02), WR, .215, .02); cyl(hb, ax, s_ * (HALF - .008), WR, .07, .02, 16)
    bmesh.ops.bevel(tb, geom=tb.edges[:], offset=.03, segments=2, profile=.5, affect='EDGES', )
    put('taxi-tyres', TYRE, tb); put('taxi-hubs', CHROME, hb)
    # bumpers, grille, lamps, plates
    box(CHROME, -.08, .045, -.92, .92, .36, .47); box(CHROME, -4.83, -4.70, -.92, .92, .36, .47)
    box(BLK, -.02, .012, -.42, .42, .52, .70)
    for z_ in (.55, .59, .63, .67): box(CHROME, .012, .017, -.40, .40, z_, z_ + .012)
    box(PLATE_, .045, .05, -.15, .15, .37, .46); box(PLATE_, -4.835, -4.83, -.15, .15, .37, .46)
    for s_ in (-1, 1):
        box(CHROME, -.02, .008, s_ * .47, s_ * .87, .51, .73); box(HEAD, -.02, .014, s_ * .50, s_ * .84, .54, .70)
        box(AMBER, -.02, .012, s_ * .62, s_ * .84, .475, .505); box(TAIL, -4.795, -4.76, s_ * .55, s_ * .88, .70, .86)
        # sills, door lines, handles, mirrors
        box(BLK, -3.36, -1.32, s_ * HALF, s_ * (HALF + .006), .24, .31)
        for x_, z_ in ((-1.42, .31), (-2.67, .31), (-3.42, .66)): box(BLK, x_ - .004, x_ + .004, s_ * HALF, s_ * (HALF + .003), z_, .93)
        for x_ in (-2.60, -3.36): box(CHROME, x_, x_ + .14, s_ * HALF, s_ * (HALF + .015), .86, .885)
        box(YEL, -1.44, -1.32, s_ * (HALF - .02), s_ * (HALF + .17), 1.0, 1.11)
        # the checker band along the doors
        box(WHITE, -3.36, -1.48, s_ * HALF, s_ * (HALF + .0025), .72, .80)
        for i in range(47):
            x_ = -3.36 + i * .04; z_ = .72 + (i % 2) * .04; box(BLK, x_, x_ + .04, s_ * HALF, s_ * (HALF + .004), z_, z_ + .04)
    # the soft shadow it sits in, under the lamps of a whole street: a dark pool that thins to nothing at its edge
    sm, snt, sp_ = node_mat('taxi-shadow'); sn = snt.nodes; tc = sn.new('ShaderNodeTexCoord'); sx = sn.new('ShaderNodeSeparateXYZ'); snt.links.new(tc.outputs['Generated'], sx.inputs[0])
    prod = None
    for ax_, edge in (('X', .22), ('Y', .5)):
        a_ = sn.new('ShaderNodeMath'); a_.operation = 'MULTIPLY_ADD'; a_.inputs[1].default_value = 2; a_.inputs[2].default_value = -1; snt.links.new(sx.outputs[ax_], a_.inputs[0])
        b_ = sn.new('ShaderNodeMath'); b_.operation = 'ABSOLUTE'; snt.links.new(a_.outputs[0], b_.inputs[0])
        c_ = sn.new('ShaderNodeMapRange'); c_.interpolation_type = 'SMOOTHSTEP'; c_.inputs[1].default_value = 1; c_.inputs[2].default_value = 1 - edge; c_.inputs[3].default_value = 0; c_.inputs[4].default_value = 1
        snt.links.new(b_.outputs[0], c_.inputs[0])
        if prod is None: prod = c_.outputs[0]
        else:
            m_ = sn.new('ShaderNodeMath'); m_.operation = 'MULTIPLY'; snt.links.new(prod, m_.inputs[0]); snt.links.new(c_.outputs[0], m_.inputs[1]); prod = m_.outputs[0]
    k_ = sn.new('ShaderNodeMath'); k_.operation = 'MULTIPLY'; k_.inputs[1].default_value = .82; snt.links.new(prod, k_.inputs[0])
    sp_.inputs['Base Color'].default_value = (0, 0, 0, 1); sp_.inputs['Roughness'].default_value = 1; sp_.inputs['Specular IOR Level'].default_value = 0; snt.links.new(k_.outputs[0], sp_.inputs['Alpha'])
    shb = bmesh.new(); shb.faces.new([shb.verts.new(v_) for v_ in ((-5.35, -1.5, .006), (.55, -1.5, .006), (.55, 1.5, .006), (-5.35, 1.5, .006))])
    sh_ = put('taxi-shadow', sm, shb, False); sh_.visible_shadow = False
    # the roof light
    box(BLK, -2.76, -2.50, -.34, .34, 1.46, 1.50); box(TOP, -2.72, -2.54, -.30, .30, 1.50, 1.64)
    for name, (m, bm) in parts.items(): put(name + '-bits', m, bm, False)
    def word(loc, rot, size):
        cu = bpy.data.curves.new('taxi-word', 'FONT'); cu.body = 'TAXI'; cu.align_x = 'CENTER'; cu.size = size; cu.materials.append(BLK)
        o = bpy.data.objects.new('taxi-word', cu); o.location = loc; o.rotation_euler = rot; S.collection.objects.link(o); o.parent = root
    word((-2.05, -(HALF + .005), .44), (math.pi / 2, 0, 0), .2); word((-2.05, HALF + .005, .44), (math.pi / 2, 0, math.pi), .2)
    word((-2.538, 0, 1.525), (math.pi / 2, 0, math.pi / 2), .09)
    return root
TAXI_LAMPS = ((.014, .67, .62), (.014, -.67, .62))

def cam_uv(p):
    v = world_to_camera_view(S, cam, Vector(p)); return v.x, 1 - v.y, v.z

if MODE.startswith('taxiview'):
    t_ = build_taxi(); t_.location = (float(MODE.split(':')[1]), LANE_Y, ROAD_Z)
if MODE == 'taxi':
    import os
    for o in S.objects:
        if o.type in ('MESH', 'CURVE', 'FONT'): o.is_holdout = True       # the street lights the cab and shows in its paint, but is not in the cut-out
    t_ = build_taxi(); S.render.film_transparent = True; S.render.use_compositing = False; S.render.image_settings.color_mode = 'RGBA'
    S.render.use_persistent_data = True; S.render.use_border = True; S.render.use_crop_to_border = True
    folder = OUT.rsplit('.', 1)[0] + '-taxi'; os.makedirs(folder, exist_ok=True); frames = []; x_ = -27.
    while x_ < 24:
        t_.location = (x_, LANE_Y, ROAD_Z); bpy.context.view_layer.update()
        car = [cam_uv((x_ + a, LANE_Y + b, ROAD_Z + c)) for a in (-4.85, .06) for b in (-1.12, 1.12) for c in (0, 1.66)]
        gnd = [cam_uv((x_ + a, LANE_Y + b, ROAD_Z)) for a in (-5.5, .7) for b in (-1.8, 1.8)]
        step = min(2.5, max(.35, math.hypot(x_ - CAM[0], LANE_Y - CAM[1]) * .07))
        if min(p[2] for p in car + gnd) < .3:                # part of it is level with the camera or behind: the cab has left the picture
            if frames: break
            x_ += step; continue
        seen = min(p[0] for p in car) < 1 and max(p[0] for p in car) > 0
        if not seen:
            if frames: break
            x_ += step; continue
        ub = [min(p[0] for p in car + gnd), min(p[1] for p in car + gnd), max(p[0] for p in car + gnd), max(p[1] for p in car + gnd)]
        px = [max(0, math.floor(ub[0] * W) - 4), max(0, math.floor(ub[1] * H) - 4), min(W, math.ceil(ub[2] * W) + 4), min(H, math.ceil(ub[3] * H) + 4)]
        if px[2] - px[0] < 2 or px[3] - px[1] < 2: x_ += step; continue
        S.render.border_min_x, S.render.border_max_x = px[0] / W, px[2] / W; S.render.border_min_y, S.render.border_max_y = 1 - px[3] / H, 1 - px[1] / H
        S.render.filepath = os.path.join(folder, '%03d.png' % len(frames)); bpy.ops.render.render(write_still=True)
        frames.append({'x': round(x_, 3), 'box': [round(v, 5) for v in ub], 'px': px,
                       'lamps': [[round(v, 4) for v in cam_uv((x_ + a, LANE_Y + b, ROAD_Z + c))[:2]] for a, b, c in TAXI_LAMPS],
                       'wet': [round(v, 4) for v in cam_uv((x_ + 1.6, LANE_Y, ROAD_Z))[:2]]})
        x_ += step
    json.dump({'size': [W, H], 'frames': frames}, open(os.path.join(folder, 'frames.json'), 'w')); print('taxi frames', len(frames)); sys.exit(0)
if MODE.startswith('taxiview') and ':' in MODE and len(sys.argv) > 7:      # a close look: only this part of the frame, x0,y0,x1,y1 from the top-left
    b_ = [float(v) for v in sys.argv[7].split(',')]; S.render.use_border = True; S.render.use_crop_to_border = True
    S.render.border_min_x, S.render.border_max_x, S.render.border_min_y, S.render.border_max_y = b_[0], b_[2], 1 - b_[3], 1 - b_[1]
if MODE != 'points': bpy.ops.render.render(write_still=True)

# where things land in the frame (0..1, from the top-left), for the live layer on the page
bpy.context.view_layer.update()
def at(p):
    v = world_to_camera_view(S, cam, Vector(p)); return [round(v.x, 4), round(1 - v.y, 4)]
out = {'size': [W, H], 'lamps': [at(p) for p in points['lamps']], 'bulbs': [at(p) for p in points['bulbs']],
       'treeLights': [at(p) for p in points['treeLights']],
       'sign': [at(p) for p in points['sign']], 'pendants': [at(p) for p in points['pendants']], 'candles': [at(p) for p in points['candles']], 'xmas': [at(p[:3]) + [p[3]] for p in points['xmas']], 'sconces': [at(p) for p in points['sconces']],
       'chimney': at(points['chimney']), 'shop': [at((points['shop'][0], 0, points['shop'][3])), at((points['shop'][1], 0, points['shop'][2]))],
       'bakeryWindows': [at((p[0], p[1], p[2])) for p in points['windows'] if p[4]],
       'litWindows': [at((p[0], p[1], p[2])) for p in points['windows'] if not p[4]],
       'winWorld': [[round(p[0], 2), round(p[2], 2), p[3]] for p in points['windows'] if not p[4]],
       # a car coming up the street from the avenue, every 5 m: its two headlights and their reflection on the wet road
       'lane': [[at((x_, LANE_Y + .67, ROAD_Z + .62)), at((x_, LANE_Y - .67, ROAD_Z + .62))] for x_ in range(-60, 21, 5)],
       'laneWet': [at((x_, -11.3, -.15)) for x_ in range(-60, 21, 5)],
       'shopFloor': [at(((points['shop'][0] + points['shop'][1]) / 2, -2.2, 0)), at((points['shop'][0], -3.5, 0)), at((points['shop'][1], -3.5, 0))]}
json.dump(out, open(OUT.rsplit('.', 1)[0] + '.json', 'w'))
print('done', OUT)
