# Baker's Education lesson films: the shared kitchen set and every prop, built in code with bpy (no outside assets).
# scene.py holds the first pilot's pieces (counter, wall, glass jar, the starter); this adds the rest.
import bpy, bmesh, math, random, os
from mathutils import Vector
import scene as S
from scene import mat, simple, link

FONTS = os.environ.get('BK_FONTS', '/tmp/fonts')

# ---------- the set ----------
class Ctx:
    pass

def stage(warm=1.0, fridge=False):
    sc = S.reset()
    c = Ctx(); c.sc = sc
    bpy.ops.mesh.primitive_plane_add(size=3, location=(0, .3, 0)); c.counter = bpy.context.active_object; c.counter.data.materials.append(S.wood())
    bpy.ops.mesh.primitive_plane_add(size=3, location=(0, .62, 1.0), rotation=(math.radians(90), 0, 0)); c.counter_wall = bpy.context.active_object
    c.counter_wall.data.materials.append(S.tiles())
    def area(name, loc, size, energy, color, tgt=(0, 0, .06)):
        bpy.ops.object.light_add(type='AREA', location=loc); o = bpy.context.active_object; o.name = name
        o.data.size = size; o.data.energy = energy; o.data.color = color
        o.rotation_euler = (Vector(tgt) - o.location).to_track_quat('-Z', 'Y').to_euler(); return o
    c.key = area('key', (-.9, -.35, .7), 1.2, 34 * warm, (1, .9, .78))
    c.fill = area('fill', (.8, -.6, .4), 1.0, 7, (.9, .93, 1))
    c.rim = area('rim', (.1, .2, .9), .5, 5, (1, .85, .7))
    c.front = area('front', (-.15, -.9, .25), .8, 8, (1, .95, .88))
    wd = bpy.data.worlds.new('room'); sc.world = wd; wd.use_nodes = True
    c.bg = wd.node_tree.nodes['Background']; c.bg.inputs['Color'].default_value = (.35, .3, .26, 1); c.bg.inputs['Strength'].default_value = .12
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); link(cam); sc.camera = cam
    cam.data.lens = 60; cam.data.dof.use_dof = True; cam.data.dof.aperture_fstop = 2.8; cam.data.sensor_width = 36
    c.cam = cam
    if fridge: fridge_set(c)
    return c

def fridge_set(c):
    """Inside a fridge: white walls, a wire shelf, cool light."""
    for o in (c.counter, c.counter_wall): o.hide_render = True
    m = simple('fridge liner', (.9, .92, .93), .35)
    for loc, rot, sz in [((0, .2, 0), (0, 0, 0), 1.2), ((0, .32, .4), (math.radians(90), 0, 0), 1.2), ((-.3, 0, .4), (0, math.radians(90), 0), 1.2), ((.3, 0, .4), (0, math.radians(90), 0), 1.2)]:
        bpy.ops.mesh.primitive_plane_add(size=sz, location=loc, rotation=rot); bpy.context.active_object.data.materials.append(m)
    wire = simple('wire', (.85, .86, .88), .25, 1.)
    for i in range(-14, 15):
        bpy.ops.mesh.primitive_cylinder_add(radius=.0016, depth=.6, location=(i * .02, .02, .002), rotation=(math.radians(90), 0, 0)); bpy.context.active_object.data.materials.append(wire)
    c.key.data.color = (.82, .9, 1); c.key.data.energy = 9; c.front.data.color = (.85, .92, 1)
    bpy.ops.object.light_add(type='AREA', location=(0, -.05, .5)); l = bpy.context.active_object; l.data.size = .5; l.data.energy = 4; l.data.color = (.85, .93, 1)
    l.rotation_euler = (0, 0, 0)
    c.bg.inputs['Color'].default_value = (.45, .52, .6, 1); c.front.data.energy = 4; c.fill.data.energy = 3

def aim(c, pos, tgt, fstop=None):
    S.aim(c.cam, pos, tgt)
    if fstop: c.cam.data.dof.aperture_fstop = fstop

def smooth(x): x = max(0., min(1., x)); return x * x * (3 - 2 * x)
def lerp(a, b, u): return a + (b - a) * u
def lerp3(a, b, u): return tuple(lerp(x, y, u) for x, y in zip(a, b))

def daylight(c, days):
    l = .35 + .65 * (.5 - .5 * math.cos(2 * math.pi * days))
    c.key.data.energy = 34 * l; c.key.data.color = (1, lerp(.78, .9, l), lerp(.6, .78, l))
    c.fill.data.energy = 7 * (.6 + .4 * l); c.bg.inputs['Strength'].default_value = .12 * (.5 + .5 * l)

def place(o, loc=None, rot=None, scale=None):
    if loc is not None: o.location = loc
    if rot is not None: o.rotation_euler = rot
    if scale is not None: o.scale = scale if hasattr(scale, '__len__') else (scale, scale, scale)
    return o

def group(objs, loc):
    """Parent objects to an empty so they move together."""
    e = bpy.data.objects.new('grp', None); link(e)
    for o in objs: o.parent = e
    e.location = loc; return e

# ---------- jars and starter ----------
class Jar:
    """A glass jar with starter in it, a rubber band and an optional lid, at (x, y). s scales the whole jar."""
    def __init__(self, x=0, y=0, level=.028, band=True, lid=True, s=1.0, starter=True):
        self.objs = [S.jar()]
        self.st = S.starter_obj() if starter else None
        if self.st: self.objs.append(self.st)
        self.band = S.band(S.BASE + level + .001) if band else None
        if self.band: self.objs.append(self.band)
        self.lid = S.lid() if lid else None
        if self.lid: self.objs.append(self.lid)
        self.root = group(self.objs, (x, y, 0)); self.root.scale = (s, s, s); self.level = level
        self.extra = []
    def set(self, h=None, dome=.0015, lump=.3, act=.15, t=0.):
        if not self.st: return
        S.shape_starter(self.st, S.BASE + (self.level if h is None else h), dome, lump, t)
        self.st.data.materials[0].node_tree.nodes['activity'].outputs[0].default_value = act
    def hooch(self, h):
        """A thin grey layer of liquid on top."""
        bpy.ops.mesh.primitive_cylinder_add(radius=S.R_IN - .0004, depth=.003, vertices=96, location=(0, 0, S.BASE + h + .003))
        o = bpy.context.active_object; o.parent = self.root
        m, n, l = mat('hooch'); n.remove(n['Principled BSDF']); g = n.new('ShaderNodeBsdfPrincipled')
        g.inputs['Base Color'].default_value = (.35, .3, .25, 1); g.inputs['Transmission Weight'].default_value = .8; g.inputs['Roughness'].default_value = .05
        l.new(g.outputs[0], n['Material Output'].inputs['Surface']); o.data.materials.append(m); return o
    def crust(self, h):
        bpy.ops.mesh.primitive_cylinder_add(radius=S.R_IN - .0004, depth=.0025, vertices=96, location=(0, 0, S.BASE + h + .0018))
        o = bpy.context.active_object; o.parent = self.root
        m, n, l = mat('dry crust'); b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (.5, .38, .25, 1); b.inputs['Roughness'].default_value = .9
        v = n.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 120; v.feature = 'DISTANCE_TO_EDGE'
        bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .6; l.new(v.outputs['Distance'], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
        o.data.materials.append(m); return o
    def label(self, text, size=.012):
        """A kraft paper label on the front of the jar with a name on it."""
        bpy.ops.mesh.primitive_cylinder_add(radius=S.R_OUT + .0004, depth=.03, vertices=96, location=(0, 0, .085))
        o = bpy.context.active_object; o.parent = self.root
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().y > -.02 or abs(f.normal.z) > .5], context='FACES'); bm.to_mesh(o.data); bm.free()
        o.data.materials.append(kraft()); t = text3d(text, size, (0, -S.R_OUT - .0012, .0845), rot=(math.radians(90), 0, 0), color=(.1, .06, .03), font='fraunces-600')
        t.parent = self.root; return o

def adopt(child, parent):
    """Parent keeping the child where it is (the parent may be scaled)."""
    bpy.context.view_layer.update(); child.parent = parent; child.matrix_parent_inverse = parent.matrix_world.inverted(); return child

def kraft():
    m, n, l = mat('kraft'); b = n['Principled BSDF']
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 400; nz.inputs['Detail'].default_value = 6
    r = n.new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].color = (.3, .17, .07, 1); e[1].color = (.42, .26, .12, 1)
    l.new(nz.outputs['Fac'], r.inputs['Fac']); l.new(r.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .85
    return m

def text3d(body, size, loc, rot=(math.radians(90), 0, 0), color=(.2, .15, .1), font='archivo-600', emit=0.):
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = body; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'
    cu.font = bpy.data.fonts.load(f'{FONTS}/{font}.ttf', check_existing=True); cu.extrude = .0002
    o = bpy.data.objects.new('t', cu); link(o); o.location = loc; o.rotation_euler = rot
    m = simple('ink', color, .6)
    if emit:
        b = m.node_tree.nodes['Principled BSDF']; b.inputs['Emission Color'].default_value = (*color, 1); b.inputs['Emission Strength'].default_value = emit
    o.data.materials.append(m); return o

# ---------- kitchen things ----------
def scale(x=0, y=0, display='0 g'):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, .012)); o = bpy.context.active_object; o.scale = (.17, .19, .024)
    b = o.modifiers.new('b', 'BEVEL'); b.width = .008; b.segments = 4; o.data.materials.append(simple('scale body', (.92, .92, .9), .3))
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y + .015, .0255)); p = bpy.context.active_object; p.scale = (.15, .15, .003)
    p.data.materials.append(simple('scale plate', (.8, .8, .8), .15, 1.))
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y - .077, .0245)); d = bpy.context.active_object; d.scale = (.1, .03, .002)
    d.data.materials.append(simple('lcd', (.06, .07, .07), .2))
    t = text3d(display, .022, (x, y - .077, .0258), rot=(0, 0, 0), color=(.55, 1, .7), emit=4)
    return t

def set_text(t, body): t.data.body = body

def spoon(loc, rot=(0, 0, 0), s=1.):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.018, location=(0, 0, 0)); b = bpy.context.active_object; b.scale = (1, 1.45, .3)
    bpy.ops.mesh.primitive_cylinder_add(radius=.0035, depth=.13, location=(0, .085, .004), rotation=(math.radians(88), 0, 0)); h = bpy.context.active_object
    m = simple('steel', (.8, .8, .8), .18, 1.)
    for o in (b, h): o.data.materials.append(m); bpy.ops.object.shade_smooth()
    g = group([b, h], loc); g.rotation_euler = rot; g.scale = (s, s, s); return g

def tray(loc, w=.36, d=.26):
    tm = simple('tray', (.55, .55, .55), .4, 1.); parts = []
    for x, y, sx, sy, sz, z in [(0, 0, w, d, .003, .0015), (0, d / 2, w, .004, .014, .007), (0, -d / 2, w, .004, .014, .007), (w / 2, 0, .004, d, .014, .007), (-w / 2, 0, .004, d, .014, .007)]:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z)); o = bpy.context.active_object; o.scale = (sx, sy, sz)
        o.modifiers.new('b', 'BEVEL').width = .001; o.data.materials.append(tm); parts.append(o)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, .0045)); p = bpy.context.active_object; p.scale = (w - .02, d - .02, 1)
    m, n, l = mat('baking paper'); bb = n['Principled BSDF']; bb.inputs['Base Color'].default_value = (.93, .9, .84, 1); bb.inputs['Roughness'].default_value = .55
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 25; bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .15
    l.new(nz.outputs['Fac'], bump.inputs['Height']); l.new(bump.outputs['Normal'], bb.inputs['Normal']); p.data.materials.append(m)
    return group(parts + [p], loc)

def crust_mat(name='crust', dark=1.0, flour=.35):
    m, n, l = mat(name); b = n['Principled BSDF']; tc = n.new('ShaderNodeTexCoord')
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 18; nz.inputs['Detail'].default_value = 8; l.new(tc.outputs['Object'], nz.inputs['Vector'])
    r = n.new('ShaderNodeValToRGB'); e = r.color_ramp.elements
    e[0].position = .35; e[0].color = (.12 * dark, .05 * dark, .018 * dark, 1); e[1].position = .7; e[1].color = (.42, .2, .065, 1)
    l.new(nz.outputs['Fac'], r.inputs['Fac'])
    fl = n.new('ShaderNodeTexNoise'); fl.inputs['Scale'].default_value = 6; l.new(tc.outputs['Object'], fl.inputs['Vector'])
    fr = n.new('ShaderNodeValToRGB'); fe = fr.color_ramp.elements; fe[0].position = .7 - flour * .12; fe[0].color = (0, 0, 0, 1); fe[1].position = .76; fe[1].color = (1, 1, 1, 1)
    l.new(fl.outputs['Fac'], fr.inputs['Fac'])
    mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; l.new(fr.outputs['Color'], mx.inputs['Factor']); l.new(r.outputs['Color'], mx.inputs[6]); mx.inputs[7].default_value = (.66, .58, .46, 1)
    l.new(mx.outputs[2], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .7
    n2 = n.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 120; l.new(tc.outputs['Object'], n2.inputs['Vector'])
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .35; l.new(n2.outputs['Fac'], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m

def crumb_mat():
    m, n, l = mat('crumb'); b = n['Principled BSDF']; tc = n.new('ShaderNodeTexCoord')
    geo = n.new('ShaderNodeNewGeometry'); v = n.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 95; v.inputs['Randomness'].default_value = 1; l.new(geo.outputs['Position'], v.inputs['Vector'])
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 60; ad = n.new('ShaderNodeVectorMath'); ad.operation = 'MULTIPLY_ADD'; ad.inputs[1].default_value = (.004, .004, .004)
    l.new(nz.outputs['Color'], ad.inputs[0]); l.new(geo.outputs['Position'], ad.inputs[2]); l.new(ad.outputs[0], v.inputs['Vector'])
    v2 = n.new('ShaderNodeTexVoronoi'); v2.inputs['Scale'].default_value = 60; l.new(ad.outputs[0], v2.inputs['Vector'])
    m2 = n.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'; m2.inputs[1].default_value = .8; l.new(v2.outputs['Distance'], m2.inputs[0])
    mn = n.new('ShaderNodeMath'); mn.operation = 'MINIMUM'; l.new(v.outputs['Distance'], mn.inputs[0]); l.new(m2.outputs[0], mn.inputs[1])
    th = n.new('ShaderNodeMath'); th.operation = 'LESS_THAN'; th.inputs[1].default_value = .22; l.new(mn.outputs[0], th.inputs[0])
    mx = n.new('ShaderNodeMix'); mx.data_type = 'RGBA'; l.new(th.outputs[0], mx.inputs['Factor']); mx.inputs[6].default_value = (.46, .35, .21, 1); mx.inputs[7].default_value = (.18, .11, .05, 1)
    l.new(mx.outputs[2], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .85
    inv = n.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1; l.new(th.outputs[0], inv.inputs[1])
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .7; l.new(inv.outputs[0], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m

def _displace(o, strength=.004, scale=.12):
    tex = bpy.data.textures.new('lumps', 'CLOUDS'); tex.noise_scale = scale
    d = o.modifiers.new('d', 'DISPLACE'); d.texture = tex; d.strength = strength; d.texture_coords = 'OBJECT'

def boule(loc, r=.09, h=.075, cut=False, rot=0.):
    """A round country sourdough with a cross score; cut=True halves it to show the crumb."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=96, ring_count=48, location=(0, 0, 0)); o = bpy.context.active_object
    for v in o.data.vertices:
        z = v.co.z; v.co.z = (max(z, -.25) + .25) / 1.25 * h
        k = 1 - .12 * max(0, z) ** 2; v.co.x *= r * k; v.co.y *= r * k
        a = math.atan2(v.co.y, v.co.x); rr = math.hypot(v.co.x, v.co.y)
        score = min(abs(v.co.x), abs(v.co.y))  # the cross
        if v.co.z > h * .55 and score < .006: v.co.z -= .006 * (1 - score / .006)
    _displace(o, .003, .08); o.data.materials.append(crust_mat('boule crust', 1, .05)); bpy.ops.object.shade_smooth()
    if cut: bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='d')
    if cut:  # the cut face takes the cutter's crumb material
        bpy.ops.mesh.primitive_cube_add(size=.4, location=(.2, 0, 0)); cb = bpy.context.active_object; cb.data.materials.append(crumb_mat())
        bpy.context.view_layer.objects.active = o
        bo = o.modifiers.new('cut', 'BOOLEAN'); bo.object = cb; bo.operation = 'DIFFERENCE'; bo.material_mode = 'TRANSFER'
        bpy.ops.object.modifier_apply(modifier='cut'); bpy.data.objects.remove(cb)
    o.location = loc; o.rotation_euler.z = rot; return o

def slice_disc(loc, r=.08, t=.012, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(radius=1, depth=1, vertices=64, location=(0, 0, 0)); o = bpy.context.active_object
    o.scale = (r, r * .72, t); o.data.materials.append(crumb_mat())
    bpy.ops.mesh.primitive_torus_add(major_radius=1, minor_radius=.06, major_segments=64, minor_segments=8, location=(0, 0, 0)); rim = bpy.context.active_object
    rim.scale = (r, r * .72, t * 6); rim.data.materials.append(crust_mat('slice crust', flour=0)); adopt(rim, o)
    o.location = loc; o.rotation_euler = rot; return o

def baguette(loc, length=.5, rot=0.):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=64, ring_count=32, location=(0, 0, 0)); o = bpy.context.active_object
    o.scale = (length / 2, .03, .028)
    _displace(o, .0015, .05); o.data.materials.append(crust_mat('baguette crust', 1.1, .1)); bpy.ops.object.shade_smooth()
    for i in range(5):  # the scores, made while the loaf is still at the origin so they ride along with it
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(-length * .3 + i * length * .15, 0, .0268)); sc = bpy.context.active_object
        sc.scale = (.03, .005, .0012); sc.rotation_euler.z = math.radians(25); sc.data.materials.append(simple('score', (.3, .16, .05), .7)); adopt(sc, o)
    o.location = (loc[0], loc[1], .024); o.rotation_euler.z = rot
    return o

def focaccia(loc, w=.26, d=.18, rot=0.):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, .018)); o = bpy.context.active_object; o.scale = (w, d, .036)
    b = o.modifiers.new('b', 'BEVEL'); b.width = .012; b.segments = 5
    m, n, l = mat('focaccia'); bb = n['Principled BSDF']; tc = n.new('ShaderNodeTexCoord')
    v = n.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 9; l.new(tc.outputs['Object'], v.inputs['Vector'])
    r = n.new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position = .0; e[0].color = (.34, .17, .04, 1); e[1].position = .5; e[1].color = (.5, .29, .08, 1)
    l.new(v.outputs['Distance'], r.inputs['Fac']); l.new(r.outputs['Color'], bb.inputs['Base Color']); bb.inputs['Roughness'].default_value = .3; bb.inputs['Coat Weight'].default_value = .35
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .35; l.new(v.outputs['Distance'], bump.inputs['Height']); l.new(bump.outputs['Normal'], bb.inputs['Normal'])
    o.data.materials.append(m)
    rnd = random.Random(4)
    for _ in range(14):  # rosemary and salt
        bpy.ops.mesh.primitive_cube_add(size=1, location=(rnd.uniform(-w * .4, w * .4), rnd.uniform(-d * .4, d * .4), .0362)); s = bpy.context.active_object
        s.scale = (.012, .0015, .0012); s.rotation_euler.z = rnd.uniform(0, 3.14); s.data.materials.append(simple('rosemary', (.15, .25, .12), .6)); adopt(s, o)
    o.location = (loc[0], loc[1], .018); o.rotation_euler.z = rot
    return o

def pinwheel(loc, r=.045, rot=0.):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=.03, vertices=64, location=(0, 0, .015)); o = bpy.context.active_object
    b = o.modifiers.new('b', 'BEVEL'); b.width = .008; b.segments = 4
    m, n, l = mat('pinwheel'); bb = n['Principled BSDF']; tc = n.new('ShaderNodeTexCoord')
    # a spiral: rings warped by the angle
    sep = n.new('ShaderNodeSeparateXYZ'); l.new(tc.outputs['Object'], sep.inputs[0])
    at = n.new('ShaderNodeMath'); at.operation = 'ARCTAN2'; l.new(sep.outputs[1], at.inputs[0]); l.new(sep.outputs[0], at.inputs[1])
    ln = n.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; l.new(tc.outputs['Object'], ln.inputs[0])
    k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY_ADD'; l.new(ln.outputs['Value'], k.inputs[0]); k.inputs[1].default_value = 140; l.new(at.outputs[0], k.inputs[2])
    sn = n.new('ShaderNodeMath'); sn.operation = 'SINE'; l.new(k.outputs[0], sn.inputs[0])
    r_ = n.new('ShaderNodeValToRGB'); e = r_.color_ramp.elements; e[0].color = (.42, .2, .08, 1); e[1].color = (.9, .7, .42, 1)
    l.new(sn.outputs[0], r_.inputs['Fac']); l.new(r_.outputs['Color'], bb.inputs['Base Color']); bb.inputs['Roughness'].default_value = .45
    o.data.materials.append(m); bpy.ops.object.shade_smooth(); o.location = (loc[0], loc[1], .015); o.rotation_euler.z = rot; return o

def crackers(loc, nx=5, ny=4, size=.045, salt=True, color=(.46, .26, .1)):
    rnd = random.Random(9); objs = []
    m, n, l = mat('cracker'); bb = n['Principled BSDF']; tc = n.new('ShaderNodeTexCoord')
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 60; nz.inputs['Detail'].default_value = 6; l.new(tc.outputs['Object'], nz.inputs['Vector'])
    r = n.new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position = .4; e[0].color = (color[0] * .55, color[1] * .5, color[2] * .45, 1); e[1].position = .7; e[1].color = (*color, 1)
    l.new(nz.outputs['Fac'], r.inputs['Fac']); l.new(r.outputs['Color'], bb.inputs['Base Color']); bb.inputs['Roughness'].default_value = .55
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .5; l.new(nz.outputs['Fac'], bump.inputs['Height']); l.new(bump.outputs['Normal'], bb.inputs['Normal'])
    sm = simple('salt', (.9, .9, .9), .2)
    for i in range(nx):
        for j in range(ny):
            bpy.ops.mesh.primitive_cube_add(size=1, location=((i - (nx - 1) / 2) * size * 1.08 + rnd.uniform(-.002, .002), (j - (ny - 1) / 2) * size * 1.08 + rnd.uniform(-.002, .002), .0025))
            o = bpy.context.active_object; o.scale = (size, size * rnd.uniform(.92, 1.04), .004); o.rotation_euler.z = rnd.uniform(-.06, .06)
            b = o.modifiers.new('b', 'BEVEL'); b.width = .0015; b.segments = 2; o.data.materials.append(m); objs.append(o)
            if salt:
                for _ in range(3):
                    bpy.ops.mesh.primitive_ico_sphere_add(radius=.0009, subdivisions=1, location=(o.location.x + rnd.uniform(-.015, .015), o.location.y + rnd.uniform(-.015, .015), .0048))
                    s = bpy.context.active_object; s.data.materials.append(sm); objs.append(s)
    return group(objs, loc)

def cookies(loc, n=6):
    rnd = random.Random(3); objs = []
    m = crust_mat('cookie', .9, 0); choc = simple('chocolate', (.08, .04, .02), .35)
    for i in range(n):
        x, y = (i % 3 - 1) * .085, (i // 3 - .5) * .085
        bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=48, ring_count=24, location=(x, y, .007)); o = bpy.context.active_object
        o.scale = (.034, .034, .011); _displace(o, .002, .04); o.data.materials.append(m); bpy.ops.object.shade_smooth(); objs.append(o)
        for _ in range(5):
            a = rnd.uniform(0, 6.28); rr = rnd.uniform(0, .022)
            bpy.ops.mesh.primitive_cube_add(size=1, location=(x + rr * math.cos(a), y + rr * math.sin(a), .016)); c = bpy.context.active_object
            c.scale = (.006, .005, .004); c.rotation_euler = (rnd.uniform(0, 1), rnd.uniform(0, 1), rnd.uniform(0, 3)); c.data.materials.append(choc); objs.append(c)
    return group(objs, loc)

def pancakes(loc, n=4):
    objs = []; m = crust_mat('pancake', .8, 0)
    bpy.ops.mesh.primitive_cylinder_add(radius=.1, depth=.008, vertices=64, location=(0, 0, .004)); p = bpy.context.active_object
    p.data.materials.append(simple('plate', (.95, .94, .91), .2)); objs.append(p)
    for i in range(n):
        bpy.ops.mesh.primitive_cylinder_add(radius=.07 - i * .001, depth=.011, vertices=64, location=(0, 0, .014 + i * .0115)); o = bpy.context.active_object
        b = o.modifiers.new('b', 'BEVEL'); b.width = .004; b.segments = 4; o.data.materials.append(m); bpy.ops.object.shade_smooth(); objs.append(o)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, .014 + n * .0115)); bt = bpy.context.active_object; bt.scale = (.02, .02, .008)
    bt.modifiers.new('b', 'BEVEL').width = .003; bt.data.materials.append(simple('butter', (.98, .88, .55), .35)); objs.append(bt)
    return group(objs, loc)

def flakes(loc, n=160, spread=.05, height=.0, s=1.):
    """A small heap of dried starter flakes."""
    rnd = random.Random(11); objs = []; m = simple('dried starter', (.52, .38, .22), .8)
    for i in range(n):
        r = spread * math.sqrt(rnd.random()); a = rnd.uniform(0, 6.28); z = height + (1 - r / spread) * spread * .35 * rnd.random()
        bpy.ops.mesh.primitive_cube_add(size=1, location=(r * math.cos(a), r * math.sin(a), z + .001)); o = bpy.context.active_object
        o.scale = (rnd.uniform(.004, .009) * s, rnd.uniform(.003, .007) * s, .0008 * s); o.rotation_euler = (rnd.uniform(-.6, .6), rnd.uniform(-.6, .6), rnd.uniform(0, 3.14))
        o.data.materials.append(m); objs.append(o)
    return group(objs, loc)

def dried_sheet(loc, w=.3, d=.2, cracked=0.):
    """Starter spread thin on paper: wet and glossy at 0, dry and cracked at 1. Returns the object; call dry(o, u)."""
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, .0062)); o = bpy.context.active_object; o.scale = (w, d, 1)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=60); bm.to_mesh(o.data); bm.free()
    rnd = random.Random(2)
    for v in o.data.vertices:
        x, y = v.co.x, v.co.y; edge = min(.5 - abs(x), .5 - abs(y)); v.co.z = .0012 * min(1, edge * 12) + rnd.uniform(0, .0002)
    m, n, l = mat('spread starter'); b = n['Principled BSDF']; tc = n.new('ShaderNodeTexCoord')
    dry = n.new('ShaderNodeValue'); dry.name = 'dry'; dry.outputs[0].default_value = cracked
    v = n.new('ShaderNodeTexVoronoi'); v.feature = 'DISTANCE_TO_EDGE'; v.inputs['Scale'].default_value = 9; l.new(tc.outputs['Object'], v.inputs['Vector'])
    th = n.new('ShaderNodeMath'); th.operation = 'MULTIPLY'; th.inputs[1].default_value = .05; l.new(dry.outputs[0], th.inputs[0])
    crack = n.new('ShaderNodeMath'); crack.operation = 'LESS_THAN'; l.new(v.outputs['Distance'], crack.inputs[0]); l.new(th.outputs[0], crack.inputs[1])
    wet = n.new('ShaderNodeMix'); wet.data_type = 'RGBA'; l.new(dry.outputs[0], wet.inputs['Factor']); wet.inputs[6].default_value = (.36, .25, .14, 1); wet.inputs[7].default_value = (.58, .45, .3, 1)
    cm = n.new('ShaderNodeMix'); cm.data_type = 'RGBA'; l.new(crack.outputs[0], cm.inputs['Factor']); l.new(wet.outputs[2], cm.inputs[6]); cm.inputs[7].default_value = (.75, .72, .66, 1)
    l.new(cm.outputs[2], b.inputs['Base Color'])
    ro = n.new('ShaderNodeMapRange'); l.new(dry.outputs[0], ro.inputs['Value']); ro.inputs['To Min'].default_value = .15; ro.inputs['To Max'].default_value = .85
    l.new(ro.outputs['Result'], b.inputs['Roughness'])
    o.data.materials.append(m); o.location = (loc[0], loc[1], loc[2] + .0045); return o

def dry(o, u): o.data.materials[0].node_tree.nodes['dry'].outputs[0].default_value = u

def packet(loc, rot=0., text='Ancient starter'):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, .006)); o = bpy.context.active_object; o.scale = (.09, .12, .012)
    b = o.modifiers.new('b', 'BEVEL'); b.width = .004; b.segments = 3; o.data.materials.append(kraft())
    t = text3d(text, .011, (0, .01, .0125), rot=(0, 0, 0), font='fraunces-600'); adopt(t, o)
    t2 = text3d('Brownstone Kitchen', .0065, (0, -.025, .0125), rot=(0, 0, 0), color=(.25, .38, .22)); adopt(t2, o)
    o.location = loc; o.rotation_euler.z = rot; return o

def small_jar(loc, fill_flakes=True, s=.7):
    j = S.jar(); j.scale = (s, s, s * .8); j.location = loc
    bpy.ops.mesh.primitive_cylinder_add(radius=S.R_OUT * s + .003, depth=.012, vertices=64, location=(loc[0], loc[1], S.H_JAR * s * .8 + .005))
    lid = bpy.context.active_object; lid.data.materials.append(simple('jar lid', (.75, .75, .72), .3, 1.))
    if fill_flakes:
        bpy.ops.mesh.primitive_cylinder_add(radius=(S.R_IN - .001) * s, depth=.05, vertices=64, location=(loc[0], loc[1], S.BASE + .028))
        f = bpy.context.active_object
        m, n, l = mat('flakes in jar'); b = n['Principled BSDF']; v = n.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = 90
        r = n.new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].color = (.2, .12, .06, 1); e[1].color = (.55, .4, .24, 1)
        l.new(v.outputs['Distance'], r.inputs['Fac']); l.new(r.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .85
        bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = 1; l.new(v.outputs['Distance'], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
        f.data.materials.append(m)
    return j

def glass_of_water(loc, float_blob=True, sink=0.):
    bpy.ops.mesh.primitive_cylinder_add(radius=.035, depth=.1, vertices=96, location=(loc[0], loc[1], .05)); g = bpy.context.active_object
    s = g.modifiers.new('s', 'SOLIDIFY'); s.thickness = .002; g.data.materials.append(S.glass())
    bm = bmesh.new(); bm.from_mesh(g.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z > .5], context='FACES'); bm.to_mesh(g.data); bm.free()
    bpy.ops.mesh.primitive_cylinder_add(radius=.0325, depth=.075, vertices=96, location=(loc[0], loc[1], .04)); w = bpy.context.active_object
    m, n, l = mat('water'); n.remove(n['Principled BSDF']); gl = n.new('ShaderNodeBsdfGlass'); gl.inputs['IOR'].default_value = 1.12
    lp = n.new('ShaderNodeLightPath'); tr = n.new('ShaderNodeBsdfTransparent'); mx = n.new('ShaderNodeMixShader')
    mxm = n.new('ShaderNodeMath'); mxm.operation = 'MAXIMUM'; l.new(lp.outputs['Is Shadow Ray'], mxm.inputs[0]); l.new(lp.outputs['Is Diffuse Ray'], mxm.inputs[1])
    l.new(mxm.outputs[0], mx.inputs['Fac']); l.new(gl.outputs[0], mx.inputs[1]); l.new(tr.outputs[0], mx.inputs[2])
    mx2 = n.new('ShaderNodeMixShader'); mx2.inputs['Fac'].default_value = .6; l.new(mx.outputs[0], mx2.inputs[1]); l.new(tr.outputs[0], mx2.inputs[2])   # mostly clear, a little glassy
    l.new(mx2.outputs[0], n['Material Output'].inputs['Surface'])
    w.data.materials.append(m)
    if not float_blob: return g
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.011, location=(loc[0], loc[1], .074 - sink)); b = bpy.context.active_object; b.scale = (1.2, 1, .7)
    _displace(b, .002, .01); b.data.materials.append(S.starter_mat()); b.data.materials[0].node_tree.nodes['activity'].outputs[0].default_value = .8
    bpy.ops.object.shade_smooth(); return b

def wire_rack(loc, w=.36, d=.26, h=.02):
    objs = []; m = simple('rack wire', (.2, .2, .2), .35, 1.)
    for i in range(13):
        bpy.ops.mesh.primitive_cylinder_add(radius=.0013, depth=w, location=(0, -d / 2 + i * d / 12, h), rotation=(0, math.radians(90), 0)); o = bpy.context.active_object; o.data.materials.append(m); objs.append(o)
    for x in (-w / 2, w / 2):
        bpy.ops.mesh.primitive_cylinder_add(radius=.002, depth=d, location=(x, 0, h - .001), rotation=(math.radians(90), 0, 0)); o = bpy.context.active_object; o.data.materials.append(m); objs.append(o)
        for y in (-d / 2, d / 2):
            bpy.ops.mesh.primitive_cylinder_add(radius=.002, depth=h, location=(x, y, h / 2)); o = bpy.context.active_object; o.data.materials.append(m); objs.append(o)
    return group(objs, loc)

def board(loc, w=.34, d=.24, rot=0.):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, .009)); o = bpy.context.active_object; o.scale = (w, d, .018)
    b = o.modifiers.new('b', 'BEVEL'); b.width = .005; b.segments = 3; o.data.materials.append(S.wood_light()); o.location = (loc[0], loc[1], .009); o.rotation_euler.z = rot; return o

def bag(loc, kind='paper', h=.22, rot=0., loaf=True):
    """An open bread bag standing on the counter with a loaf's top showing: paper, linen or plastic."""
    w, d = (.17, .12) if kind != 'plastic' else (.18, .13)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0)); o = bpy.context.active_object
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z > .5], context='FACES')
    bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=20, use_grid_fill=False); bm.to_mesh(o.data); bm.free()
    rnd = random.Random(5)
    for v in o.data.vertices:
        v.co.x *= w; v.co.y *= d; v.co.z = (v.co.z + .5) * h
        if v.co.z > h * .98 and kind == 'paper': v.co.z -= .006 * (abs(math.sin(v.co.x * 260)) + abs(math.sin(v.co.y * 260)))  # torn, crimped edge
        if kind == 'linen': v.co.x *= 1 + .05 * math.sin(v.co.z * 40); v.co.y *= 1 + .05 * math.sin(v.co.z * 40)
    sol = o.modifiers.new('s', 'SOLIDIFY'); sol.thickness = .0012 if kind != 'plastic' else .0006
    tex = bpy.data.textures.new('wrinkle', 'CLOUDS'); tex.noise_scale = .025
    dm = o.modifiers.new('d', 'DISPLACE'); dm.texture = tex; dm.strength = {'paper': .004, 'linen': .006, 'plastic': .003}[kind]; dm.texture_coords = 'GLOBAL'
    if kind == 'paper': o.data.materials.append(kraft())
    elif kind == 'linen':
        m, n, l = mat('linen'); b = n['Principled BSDF']; tc = n.new('ShaderNodeTexCoord')
        wv = n.new('ShaderNodeTexWave'); wv.inputs['Scale'].default_value = 600; l.new(tc.outputs['Object'], wv.inputs['Vector'])
        b.inputs['Base Color'].default_value = (.36, .3, .22, 1); b.inputs['Roughness'].default_value = .95
        bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .25; l.new(wv.outputs['Fac'], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
        o.data.materials.append(m)
        bpy.ops.mesh.primitive_torus_add(major_radius=1, minor_radius=.02, location=(0, 0, h * .82)); tie = bpy.context.active_object
        tie.scale = (w / 2 + .003, d / 2 + .003, 1); tie.data.materials.append(simple('drawstring', (.5, .42, .3), .8)); adopt(tie, o)
    else:
        m, n, l = mat('plastic'); n.remove(n['Principled BSDF']); g = n.new('ShaderNodeBsdfGlass'); g.inputs['IOR'].default_value = 1.15; g.inputs['Roughness'].default_value = .08
        lp = n.new('ShaderNodeLightPath'); tr = n.new('ShaderNodeBsdfTransparent'); mx = n.new('ShaderNodeMixShader'); mx2 = n.new('ShaderNodeMixShader')
        l.new(lp.outputs['Is Shadow Ray'], mx.inputs['Fac']); l.new(g.outputs[0], mx.inputs[1]); l.new(tr.outputs[0], mx.inputs[2])
        mx2.inputs['Fac'].default_value = .45; l.new(tr.outputs[0], mx2.inputs[1]); l.new(mx.outputs[0], mx2.inputs[2])
        l.new(mx2.outputs[0], n['Material Output'].inputs['Surface']); o.data.materials.append(m)
    bpy.ops.object.shade_smooth()
    parts = [o]
    if loaf:
        lf = boule((0, 0, h - .05 if kind != 'plastic' else .002), r=min(w, d) / 2 - .004, h=.07); parts.append(lf)
    g = group(parts, (loc[0], loc[1], 0)); g.rotation_euler.z = rot; return g

def bread_box(loc, rot=0.):
    objs = []; m = S.wood_light()
    for sx, sy, sz, x, y, z in [(.38, .22, .012, 0, 0, .006), (.012, .22, .188, -.184, 0, .106), (.012, .22, .188, .184, 0, .106), (.356, .012, .188, 0, .104, .106), (.356, .012, .038, 0, -.104, .031)]:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z)); o = bpy.context.active_object; o.scale = (sx, sy, sz); o.data.materials.append(m); objs.append(o)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, .01, .206)); top = bpy.context.active_object; top.scale = (.392, .24, .012)   # the roll top, pushed back open
    top.modifiers.new('b', 'BEVEL').width = .004; top.data.materials.append(m); objs.append(top)
    g = group(objs, loc); g.rotation_euler.z = rot; return g

def steam(loc, strength=.4):
    """A soft column of steam over a fresh loaf (a volume)."""
    bpy.ops.mesh.primitive_cylinder_add(radius=.06, depth=.25, location=(loc[0], loc[1], loc[2] + .13)); o = bpy.context.active_object
    m, n, l = mat('steam'); n.remove(n['Principled BSDF']); v = n.new('ShaderNodeVolumePrincipled'); v.inputs['Color'].default_value = (1, 1, 1, 1)
    tc = n.new('ShaderNodeTexCoord'); nz = n.new('ShaderNodeTexNoise'); nz.name = 'steam noise'; nz.inputs['Scale'].default_value = 14; nz.inputs['Detail'].default_value = 3
    mp = n.new('ShaderNodeMapping'); mp.name = 'steam map'; l.new(tc.outputs['Object'], mp.inputs['Vector']); l.new(mp.outputs['Vector'], nz.inputs['Vector'])
    gr = n.new('ShaderNodeTexGradient'); gr.gradient_type = 'SPHERICAL'; l.new(tc.outputs['Object'], gr.inputs['Vector'])
    r = n.new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position = .55; e[0].color = (0, 0, 0, 1); e[1].position = .8; e[1].color = (1, 1, 1, 1)
    l.new(nz.outputs['Fac'], r.inputs['Fac'])
    mul = n.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; l.new(r.outputs['Color'], mul.inputs[0]); l.new(gr.outputs['Fac'], mul.inputs[1])
    k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.name = 'steam k'; k.inputs[1].default_value = strength * 60; l.new(mul.outputs[0], k.inputs[0])
    l.new(k.outputs[0], v.inputs['Density']); l.new(v.outputs[0], n['Material Output'].inputs['Volume']); o.data.materials.append(m)
    o.scale = (1, 1, 1); return o

def steam_t(o, t):
    o.data.materials[0].node_tree.nodes['steam map'].inputs['Location'].default_value = (0, 0, -t * .03)

def notebook(loc, rot=0.):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, .004)); o = bpy.context.active_object; o.scale = (.15, .21, .008)
    o.data.materials.append(simple('notebook paper', (.95, .93, .87), .7))
    for i in range(9):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -.08 + i * .018, .0082)); ln = bpy.context.active_object; ln.scale = (.13, .0008, 1)
        ln.data.materials.append(simple('rule', (.35, .45, .6), .7)); adopt(ln, o)
    bpy.ops.mesh.primitive_cylinder_add(radius=.004, depth=.14, location=(.1, 0, .004), rotation=(math.radians(90), 0, math.radians(10))); p = bpy.context.active_object
    p.data.materials.append(simple('pencil', (.75, .45, .06), .5)); adopt(p, o)
    o.location = loc; o.rotation_euler.z = rot; return o

def thermometer(loc):
    bpy.ops.mesh.primitive_cylinder_add(radius=.003, depth=.12, location=(loc[0], loc[1], .003), rotation=(0, math.radians(90), 0)); o = bpy.context.active_object
    o.data.materials.append(simple('steel', (.8, .8, .8), .2, 1.))
    bpy.ops.mesh.primitive_cylinder_add(radius=.022, depth=.012, location=(loc[0] - .065, loc[1], .012)); d = bpy.context.active_object
    d.data.materials.append(simple('dial', (.95, .95, .93), .3)); return o

def oven_glow(c, strength):
    """Warm light from an open oven off to the right."""
    bpy.ops.object.light_add(type='AREA', location=(.5, -.1, .12)); o = bpy.context.active_object; o.data.size = .4; o.data.color = (1, .55, .25)
    o.data.energy = strength; o.rotation_euler = (Vector((0, 0, .05)) - o.location).to_track_quat('-Z', 'Y').to_euler(); return o

def bowl(x, y, flour=True):
    """An open stoneware bowl, with flour in it."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.075, segments=64, ring_count=32, location=(0, 0, 0)); o = bpy.context.active_object
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > .012], context='VERTS'); bm.to_mesh(o.data); bm.free()
    o.scale.z = .75; o.location = (x, y, .075 * .75)
    sl = o.modifiers.new('s', 'SOLIDIFY'); sl.thickness = .005
    o.data.materials.append(simple('bowl', (.8, .76, .68), .3)); bpy.ops.object.shade_smooth()
    if flour:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.06, segments=48, ring_count=24, location=(x, y, .026)); f = bpy.context.active_object; f.scale.z = .4
        f.data.materials.append(S.flour_mat()); bpy.ops.object.shade_smooth()
    return o

def slice_flat(loc, r=.075, t=.012, rot=0.):
    """A slice of country sourdough lying flat: open crumb inside a dark crust edge."""
    bpy.ops.mesh.primitive_cylinder_add(radius=1, depth=1, vertices=64, location=(0, 0, 0)); c = bpy.context.active_object
    c.scale = (r + .005, (r + .005) * .72, t - .001); c.data.materials.append(crust_mat('slice crust', 1, 0))
    bpy.ops.mesh.primitive_cylinder_add(radius=1, depth=1, vertices=64, location=(0, 0, .0006)); o = bpy.context.active_object
    o.scale = (r, r * .72, t); o.data.materials.append(crumb_mat())
    g = group([c, o], (loc[0], loc[1], loc[2] + t / 2)); g.rotation_euler.z = rot; return g
