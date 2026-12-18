# Baker's Education pilot film: "The first grow". A glass jar of new sourdough starter on a butcher-block counter,
# rising and falling over the days. Built entirely here with bpy (no outside assets). render(shot, frames) writes PNGs.
import bpy, bmesh, math, sys, os, random
from mathutils import Vector

R_OUT, H_JAR, T = 0.040, 0.125, 0.0028   # jar radius, height, glass thickness (m)
R_IN = R_OUT - T
BASE = 0.006                              # glass bottom thickness

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = int(os.environ.get('SAMPLES', 28))
    sc.cycles.use_denoising = True
    sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.cycles.max_bounces = 6; sc.cycles.transmission_bounces = 6; sc.render.use_persistent_data = True; sc.cycles.adaptive_threshold = .02; sc.cycles.glossy_bounces = 3; sc.cycles.diffuse_bounces = 2
    sc.cycles.caustics_reflective = False; sc.cycles.caustics_refractive = False
    sc.cycles.blur_glossy = 1.0
    sc.render.resolution_x, sc.render.resolution_y = int(os.environ.get('W', 1280)), int(os.environ.get('H', 720))
    sc.render.image_settings.file_format = 'PNG'
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = -.35
    sc.render.film_transparent = False
    return sc

def mat(name):
    m = bpy.data.materials.new(name); m.use_nodes = True; return m, m.node_tree.nodes, m.node_tree.links

def wood():
    m, n, l = mat('butcher block'); b = n['Principled BSDF']
    tc = n.new('ShaderNodeTexCoord'); mp = n.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 14, 1)
    l.new(tc.outputs['Object'], mp.inputs['Vector'])
    wv = n.new('ShaderNodeTexWave'); wv.wave_type = 'BANDS'; wv.inputs['Scale'].default_value = 9; wv.inputs['Distortion'].default_value = 6; wv.inputs['Detail'].default_value = 4
    l.new(mp.outputs['Vector'], wv.inputs['Vector'])
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 40; l.new(mp.outputs['Vector'], nz.inputs['Vector'])
    strips = n.new('ShaderNodeTexBrick'); strips.inputs['Scale'].default_value = 6; strips.inputs['Mortar Size'].default_value = 0.002
    strips.inputs['Color1'].default_value = (.95, .95, .95, 1); strips.inputs['Color2'].default_value = (.75, .75, .75, 1); strips.offset = 0.37
    l.new(tc.outputs['Object'], strips.inputs['Vector'])
    ramp = n.new('ShaderNodeValToRGB'); e = ramp.color_ramp.elements
    e[0].color = (0.30, 0.16, 0.07, 1); e[1].color = (0.62, 0.40, 0.21, 1)
    mix = n.new('ShaderNodeMix'); mix.data_type = 'FLOAT'; mix.inputs['Factor'].default_value = .35
    l.new(wv.outputs['Fac'], mix.inputs['A']); l.new(nz.outputs['Fac'], mix.inputs['B']); l.new(mix.outputs['Result'], ramp.inputs['Fac'])
    tint = n.new('ShaderNodeMix'); tint.data_type = 'RGBA'; tint.blend_type = 'MULTIPLY'; tint.inputs['Factor'].default_value = 1
    l.new(ramp.outputs['Color'], tint.inputs[6]); l.new(strips.outputs['Color'], tint.inputs[7])
    l.new(tint.outputs[2], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = .48; b.inputs['Coat Weight'].default_value = .15
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .08; l.new(nz.outputs['Fac'], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m

def tiles():
    m, n, l = mat('wall tiles'); b = n['Principled BSDF']
    tc = n.new('ShaderNodeTexCoord'); br = n.new('ShaderNodeTexBrick'); br.inputs['Scale'].default_value = 9
    br.inputs['Mortar Size'].default_value = .012; br.inputs['Brick Width'].default_value = 1.0; br.inputs['Row Height'].default_value = .5
    br.inputs['Color1'].default_value = (.86, .82, .74, 1); br.inputs['Color2'].default_value = (.80, .76, .68, 1); br.inputs['Mortar'].default_value = (.55, .5, .44, 1)
    l.new(tc.outputs['Object'], br.inputs['Vector']); l.new(br.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = .18; return m

def glass():
    m, n, l = mat('glass'); n.remove(n['Principled BSDF'])
    g = n.new('ShaderNodeBsdfGlass'); g.inputs['IOR'].default_value = 1.5; g.inputs['Roughness'].default_value = .0; g.inputs['Color'].default_value = (.97, .99, .98, 1)
    lp = n.new('ShaderNodeLightPath'); tr = n.new('ShaderNodeBsdfTransparent'); mx = n.new('ShaderNodeMixShader')
    mx2 = n.new('ShaderNodeMath'); mx2.operation = 'MAXIMUM'
    l.new(lp.outputs['Is Shadow Ray'], mx2.inputs[0]); l.new(lp.outputs['Is Diffuse Ray'], mx2.inputs[1])
    l.new(mx2.outputs[0], mx.inputs['Fac']); l.new(g.outputs['BSDF'], mx.inputs[1]); l.new(tr.outputs['BSDF'], mx.inputs[2])
    l.new(mx.outputs['Shader'], n['Material Output'].inputs['Surface']); return m

def starter_mat():
    m, n, l = mat('starter'); b = n['Principled BSDF']
    tc = n.new('ShaderNodeTexCoord')
    act = n.new('ShaderNodeValue'); act.name = 'activity'; act.outputs[0].default_value = .2
    vor = n.new('ShaderNodeTexVoronoi'); vor.feature = 'F1'; vor.inputs['Scale'].default_value = 260; vor.inputs['Randomness'].default_value = 1
    l.new(tc.outputs['Object'], vor.inputs['Vector'])
    vor2 = n.new('ShaderNodeTexVoronoi'); vor2.inputs['Scale'].default_value = 110; l.new(tc.outputs['Object'], vor2.inputs['Vector'])
    # holes: where distance is small, a pit; the activity value widens and multiplies the pits
    pr = n.new('ShaderNodeMath'); pr.operation = 'MULTIPLY_ADD'; pr.inputs[1].default_value = .34
    l.new(act.outputs[0], pr.inputs[0]); pr.inputs[2].default_value = .02
    pit = n.new('ShaderNodeMath'); pit.operation = 'LESS_THAN'; l.new(vor.outputs['Distance'], pit.inputs[0]); l.new(pr.outputs[0], pit.inputs[1])
    pr2 = n.new('ShaderNodeMath'); pr2.operation = 'MULTIPLY'; pr2.inputs[1].default_value = .24; l.new(act.outputs[0], pr2.inputs[0])
    pit2 = n.new('ShaderNodeMath'); pit2.operation = 'LESS_THAN'; l.new(vor2.outputs['Distance'], pit2.inputs[0]); l.new(pr2.outputs[0], pit2.inputs[1])
    holes = n.new('ShaderNodeMath'); holes.operation = 'MAXIMUM'; l.new(pit.outputs[0], holes.inputs[0]); l.new(pit2.outputs[0], holes.inputs[1])
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 900; nz.inputs['Detail'].default_value = 2; l.new(tc.outputs['Object'], nz.inputs['Vector'])
    fl = n.new('ShaderNodeValToRGB'); fe = fl.color_ramp.elements; fe[0].position = .6; fe[0].color = (.64, .46, .28, 1); fe[1].position = .68; fe[1].color = (.36, .24, .14, 1)
    l.new(nz.outputs['Fac'], fl.inputs['Fac'])
    dark = n.new('ShaderNodeMix'); dark.data_type = 'RGBA'; l.new(holes.outputs[0], dark.inputs['Factor']); l.new(fl.outputs['Color'], dark.inputs[6]); dark.inputs[7].default_value = (.24, .16, .09, 1)
    l.new(dark.outputs[2], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = .32; b.inputs['Subsurface Weight'].default_value = .12; b.inputs['Subsurface Radius'].default_value = (.004, .003, .002)
    b.inputs['Specular IOR Level'].default_value = .45
    inv = n.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1; l.new(holes.outputs[0], inv.inputs[1])
    bh = n.new('ShaderNodeMath'); bh.operation = 'ADD'; l.new(inv.outputs[0], bh.inputs[0]); l.new(nz.outputs['Fac'], bh.inputs[1])
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .8; bump.inputs['Distance'].default_value = .002
    l.new(bh.outputs[0], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m

def simple(name, color, rough=.5, metal=0., **kw):
    m, n, l = mat(name); b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    for k, v in kw.items(): b.inputs[k].default_value = v
    return m

def link(o, m=None):
    bpy.context.scene.collection.objects.link(o)
    if m: o.data.materials.append(m)
    return o

def jar():
    bm = bmesh.new()
    # profile revolved: outer wall with rounded bottom edge and a rolled lip
    prof = [(0, 0), (R_OUT - .006, 0), (R_OUT - .0015, .0012), (R_OUT, .006), (R_OUT, H_JAR - .004), (R_OUT + .0015, H_JAR - .002),
            (R_OUT + .001, H_JAR), (R_IN - .0005, H_JAR), (R_IN, H_JAR - .003), (R_IN, BASE + .004), (R_IN - .004, BASE), (0, BASE)]
    seg = 96; rings = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for r, z in prof])
    for i in range(seg):
        A, B = rings[i], rings[(i + 1) % seg]
        for k in range(len(prof) - 1):
            bm.faces.new((A[k], B[k], B[k + 1], A[k + 1]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('jar'); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new('jar', me); link(o, glass())
    return o

def starter_obj():
    me = bpy.data.meshes.new('starter'); o = bpy.data.objects.new('starter', me); link(o, starter_mat())
    o['seed'] = 3
    return o

SEG, RINGS = 128, 24
def shape_starter(o, h, dome, lump, t):
    """Rebuild the starter: a column inside the glass up to height h with a domed, lumpy top."""
    bm = bmesh.new(); r = R_IN - .0003; z0 = BASE + .0002
    rnd = random.Random(7)
    bumps = [(rnd.uniform(-1, 1) * r * .8, rnd.uniform(-1, 1) * r * .8, rnd.uniform(.006, .016), rnd.uniform(.3, 1)) for _ in range(14)]
    def top(x, y):
        rr = min(1, math.hypot(x, y) / r)
        z = h + dome * (1 - rr ** 2.2) - .0025 * rr ** 8 + .0012 * (1 - rr)   # dome, plus the edge pulled up the glass slightly
        for bx, by, s, a in bumps:
            d2 = ((x - bx) ** 2 + (y - by) ** 2) / s ** 2
            z += lump * a * .0016 * math.exp(-d2) * math.sin(t * .7 + bx * 300)
        return z
    bottom = [bm.verts.new((r * math.cos(2 * math.pi * i / SEG), r * math.sin(2 * math.pi * i / SEG), z0)) for i in range(SEG)]
    side_n = 12; cols = [bottom]
    for k in range(1, side_n + 1):
        row = []
        for i in range(SEG):
            a = 2 * math.pi * i / SEG; x, y = r * math.cos(a), r * math.sin(a)
            row.append(bm.verts.new((x, y, z0 + (top(x, y) - z0) * k / side_n)))
        cols.append(row)
    for k in range(side_n):
        for i in range(SEG): bm.faces.new((cols[k][i], cols[k][(i + 1) % SEG], cols[k + 1][(i + 1) % SEG], cols[k + 1][i]))
    prev = cols[-1]
    for j in range(1, RINGS):
        rr = r * (1 - j / RINGS); row = []
        for i in range(SEG):
            a = 2 * math.pi * i / SEG; x, y = rr * math.cos(a), rr * math.sin(a); row.append(bm.verts.new((x, y, top(x, y))))
        for i in range(SEG): bm.faces.new((prev[i], prev[(i + 1) % SEG], row[(i + 1) % SEG], row[i]))
        prev = row
    c = bm.verts.new((0, 0, top(0, 0)))
    for i in range(SEG): bm.faces.new((prev[i], prev[(i + 1) % SEG], c))
    bm.faces.new(bottom[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = o.data; bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True

def band(z):
    bpy.ops.mesh.primitive_torus_add(major_radius=R_OUT + .0016, minor_radius=.0019, major_segments=96, minor_segments=12, location=(0, 0, z))
    o = bpy.context.active_object; o.scale.z = .55; o.name = 'band'
    o.data.materials.append(simple('rubber band', (.72, .16, .07), .55)); bpy.ops.object.shade_smooth(); return o

def lid():
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=R_OUT + .004, depth=.006, location=(.004, 0, H_JAR + .0045))
    o = bpy.context.active_object; o.rotation_euler = (math.radians(4), math.radians(-2), 0); o.name = 'lid'
    bev = o.modifiers.new('b', 'BEVEL'); bev.width = .0018; bev.segments = 3
    o.data.materials.append(wood_light()); bpy.ops.object.shade_smooth(); return o

def wood_light():
    m, n, l = mat('lid wood'); b = n['Principled BSDF']; tc = n.new('ShaderNodeTexCoord')
    wv = n.new('ShaderNodeTexWave'); wv.wave_type = 'RINGS'; wv.inputs['Scale'].default_value = 14; wv.inputs['Distortion'].default_value = 3
    l.new(tc.outputs['Object'], wv.inputs['Vector'])
    ramp = n.new('ShaderNodeValToRGB'); e = ramp.color_ramp.elements; e[0].color = (.55, .38, .2, 1); e[1].color = (.78, .6, .38, 1)
    l.new(wv.outputs['Fac'], ramp.inputs['Fac']); l.new(ramp.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .55
    return m

def bowl(x, y):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.075, segments=64, ring_count=32, location=(x, y, .075))
    o = bpy.context.active_object; o.scale.z = .62
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > .2], context='VERTS'); bm.to_mesh(o.data); bm.free()
    o.location.z = .075 * .62 - .004
    s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = .005
    o.data.materials.append(simple('bowl', (.93, .91, .86), .25)); bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.062, segments=48, ring_count=24, location=(x, y, .04))
    f = bpy.context.active_object; f.scale.z = .45
    f.data.materials.append(flour_mat()); bpy.ops.object.shade_smooth()

def flour_mat():
    m, n, l = mat('flour'); b = n['Principled BSDF']; b.inputs['Base Color'].default_value = (.83, .74, .6, 1)
    b.inputs['Roughness'].default_value = .95
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 600
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .4; l.new(nz.outputs['Fac'], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
    return m

def sack(x, y):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, .11)); o = bpy.context.active_object
    o.scale = (.13, .085, .22); o.rotation_euler.z = math.radians(-18)
    sub = o.modifiers.new('s', 'SUBSURF'); sub.levels = 2; sub.render_levels = 3
    bev = o.modifiers.new('b', 'BEVEL'); bev.width = .02; bev.segments = 4
    o.modifiers.move(1, 0)
    m, n, l = mat('paper sack'); b = n['Principled BSDF']
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 30; nz.inputs['Detail'].default_value = 8
    ramp = n.new('ShaderNodeValToRGB'); e = ramp.color_ramp.elements; e[0].color = (.6, .46, .3, 1); e[1].color = (.74, .6, .42, 1)
    l.new(nz.outputs['Fac'], ramp.inputs['Fac']); l.new(ramp.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .9
    bump = n.new('ShaderNodeBump'); bump.inputs['Strength'].default_value = .3; l.new(nz.outputs['Fac'], bump.inputs['Height']); l.new(bump.outputs['Normal'], b.inputs['Normal'])
    o.data.materials.append(m); bpy.ops.object.shade_smooth()

def scale_obj(x, y):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, .012)); o = bpy.context.active_object; o.scale = (.16, .16, .024)
    b = o.modifiers.new('b', 'BEVEL'); b.width = .008; b.segments = 4
    o.data.materials.append(simple('scale body', (.88, .88, .86), .3))
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, .0255)); p = bpy.context.active_object; p.scale = (.14, .14, .003)
    p.data.materials.append(simple('scale plate', (.8, .8, .8), .15, 1.))

def build():
    sc = reset()
    bpy.ops.mesh.primitive_plane_add(size=3, location=(0, .3, 0)); c = bpy.context.active_object; c.data.materials.append(wood())
    bpy.ops.mesh.primitive_plane_add(size=3, location=(0, .62, 1.0), rotation=(math.radians(90), 0, 0)); w = bpy.context.active_object; w.data.materials.append(tiles())
    j = jar(); s = starter_obj()
    lid(); bowl(-.2, .2); sack(.24, .3); scale_obj(-.04, .34)
    # light: a big soft window to the left, a fill to the right, the room
    bpy.ops.object.light_add(type='AREA', location=(-.9, -.35, .7)); key = bpy.context.active_object; key.name = 'key'
    key.data.shape = 'RECTANGLE'; key.data.size = 1.2; key.data.size_y = .9; key.data.energy = 34; key.data.color = (1, .9, .78)
    key.rotation_euler = Vector((0, 0, 0)).to_track_quat('Z', 'Y').to_euler()
    d = Vector((0, 0, .06)) - key.location; key.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.ops.object.light_add(type='AREA', location=(.8, -.6, .4)); fill = bpy.context.active_object; fill.name = 'fill'
    fill.data.size = 1.0; fill.data.energy = 7; fill.data.color = (.9, .93, 1)
    d = Vector((0, 0, .06)) - fill.location; fill.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.ops.object.light_add(type='AREA', location=(.1, .2, .9)); rim = bpy.context.active_object; rim.name = 'rim'
    rim.data.size = .5; rim.data.energy = 5; rim.data.color = (1, .85, .7)
    d = Vector((0, 0, .05)) - rim.location; rim.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.ops.object.light_add(type='AREA', location=(-.15, -.9, .25)); fr = bpy.context.active_object; fr.name = 'front'
    fr.data.size = .8; fr.data.energy = 14; fr.data.color = (1, .95, .88)
    d = Vector((0, 0, .05)) - fr.location; fr.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    wd = bpy.data.worlds.new('room'); sc.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs['Color'].default_value = (.35, .3, .26, 1)
    wd.node_tree.nodes['Background'].inputs['Strength'].default_value = .12
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); link(cam); sc.camera = cam
    cam.data.lens = 70; cam.data.dof.use_dof = True; cam.data.dof.aperture_fstop = 2.4; cam.data.sensor_width = 36
    return sc, s, key, fill, cam

def aim(cam, pos, target):
    cam.location = Vector(pos); d = Vector(target) - cam.location; cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    cam.data.dof.focus_distance = d.length
