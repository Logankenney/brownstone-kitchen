# One picture per product: the thing itself, alone on a warm oat backdrop, built here from simple shapes and rendered in
# Cycles (open source bpy, nothing from another site). Same approach as street-render.py.
# Run: bpyenv/bin/python product-render.py OUTDIR WIDTH HEIGHT SAMPLES [slug ...]
#   With no slugs it renders every product in PRODUCTS. Writes OUTDIR/<slug>.png; pack them with scripts/pack-products.sh OUTDIR.
import bpy, bmesh, math, sys, random
import numpy as np
from mathutils import Vector, noise

OUT, W, H, SAMPLES = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4])
ONLY = sys.argv[5:]

# ---------------------------------------------------------------- helpers
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def mat(name, base=(.5, .5, .5), rough=.5, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*base, 1); p.inputs['Roughness'].default_value = rough
    for k, v in kw.items(): p.inputs[k].default_value = v
    return m

def nodes(m):
    nt = m.node_tree; return nt, nt.nodes, nt.nodes['Principled BSDF']

def tex_ramp(m, cols, scale=6, detail=8, coord='Object', pos=None, bump=0., bump_dist=.02, rough=None):
    """Base colour from a noise texture through a colour ramp; optional bump from the same noise."""
    nt, n, p = nodes(m)
    tc = n.new('ShaderNodeTexCoord'); nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = scale; nz.inputs['Detail'].default_value = detail
    nz.inputs['Roughness'].default_value = .6; nt.links.new(tc.outputs[coord], nz.inputs['Vector'])
    r = n.new('ShaderNodeValToRGB'); el = r.color_ramp.elements
    pos = pos or [i / (len(cols) - 1) for i in range(len(cols))]
    el[0].position, el[0].color = pos[0], (*cols[0], 1); el[1].position, el[1].color = pos[-1], (*cols[-1], 1)
    for c, q in zip(cols[1:-1], pos[1:-1]): e = el.new(q); e.color = (*c, 1)
    nt.links.new(nz.outputs['Fac'], r.inputs[0]); nt.links.new(r.outputs[0], p.inputs['Base Color'])
    if bump:
        b = n.new('ShaderNodeBump'); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = bump_dist
        nt.links.new(nz.outputs['Fac'], b.inputs['Height']); nt.links.new(b.outputs[0], p.inputs['Normal'])
    if rough is not None: p.inputs['Roughness'].default_value = rough
    return r

def crust(name, light=(.4, .17, .045), dark=(.08, .028, .01), flour=.0, ear=(.62, .36, .12), fleck=None):
    """Bread crust: golden to dark by noise, the 'score' attribute paler (the opened ear), flour dusted on top."""
    m = mat(name, rough=.72); nt, n, p = nodes(m)
    tc = n.new('ShaderNodeTexCoord')
    nz = n.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 4.5; nz.inputs['Detail'].default_value = 12; nt.links.new(tc.outputs['Object'], nz.inputs['Vector'])
    ramp = n.new('ShaderNodeValToRGB'); e = ramp.color_ramp.elements
    e[0].position, e[0].color = .28, (*dark, 1); e[1].position, e[1].color = .7, (*light, 1)
    mid = e.new(.48); mid.color = (light[0] * .6, light[1] * .55, light[2] * .5, 1)
    nt.links.new(nz.outputs['Fac'], ramp.inputs[0])
    col = ramp.outputs[0]
    sc = n.new('ShaderNodeAttribute'); sc.attribute_name = 'score'
    mix = n.new('ShaderNodeMix'); mix.data_type = 'RGBA'; nt.links.new(sc.outputs['Fac'], mix.inputs['Factor'])
    nt.links.new(col, mix.inputs[6]); mix.inputs[7].default_value = (*ear, 1); col = mix.outputs[2]
    if fleck:   # bits folded through the dough (scallion, chili)
        for fc, fs, th in fleck:
            v = n.new('ShaderNodeTexVoronoi'); v.inputs['Scale'].default_value = fs; nt.links.new(tc.outputs['Object'], v.inputs['Vector'])
            v.inputs['Randomness'].default_value = 1
            mr = n.new('ShaderNodeMapRange'); mr.inputs[1].default_value = th; mr.inputs[2].default_value = th - .02
            nt.links.new(v.outputs['Distance'], mr.inputs[0])
            fm = n.new('ShaderNodeMix'); fm.data_type = 'RGBA'; nt.links.new(mr.outputs[0], fm.inputs['Factor'])
            nt.links.new(col, fm.inputs[6]); fm.inputs[7].default_value = (*fc, 1); col = fm.outputs[2]
    if flour:
        geo = n.new('ShaderNodeNewGeometry'); sep = n.new('ShaderNodeSeparateXYZ'); nt.links.new(geo.outputs['Normal'], sep.inputs[0])
        up = n.new('ShaderNodeMapRange'); up.inputs[1].default_value = .25; up.inputs[2].default_value = .85; nt.links.new(sep.outputs[2], up.inputs[0])
        fz = n.new('ShaderNodeTexNoise'); fz.inputs['Scale'].default_value = 9; fz.inputs['Detail'].default_value = 14; nt.links.new(tc.outputs['Object'], fz.inputs['Vector'])
        fr = n.new('ShaderNodeMapRange'); fr.inputs[1].default_value = .48; fr.inputs[2].default_value = .7; nt.links.new(fz.outputs['Fac'], fr.inputs[0])
        a = n.new('ShaderNodeMath'); a.operation = 'MULTIPLY'; nt.links.new(up.outputs[0], a.inputs[0]); nt.links.new(fr.outputs[0], a.inputs[1])
        notear = n.new('ShaderNodeMath'); notear.operation = 'SUBTRACT'; notear.inputs[0].default_value = 1; nt.links.new(sc.outputs['Fac'], notear.inputs[1])
        b = n.new('ShaderNodeMath'); b.operation = 'MULTIPLY'; nt.links.new(a.outputs[0], b.inputs[0]); nt.links.new(notear.outputs[0], b.inputs[1])
        c = n.new('ShaderNodeMath'); c.operation = 'MULTIPLY'; c.inputs[1].default_value = flour; nt.links.new(b.outputs[0], c.inputs[0])
        fm = n.new('ShaderNodeMix'); fm.data_type = 'RGBA'; nt.links.new(c.outputs[0], fm.inputs['Factor'])
        nt.links.new(col, fm.inputs[6]); fm.inputs[7].default_value = (.62, .55, .46, 1); col = fm.outputs[2]
    nt.links.new(col, p.inputs['Base Color'])
    bz = n.new('ShaderNodeTexNoise'); bz.inputs['Scale'].default_value = 40; bz.inputs['Detail'].default_value = 6; nt.links.new(tc.outputs['Object'], bz.inputs['Vector'])
    b = n.new('ShaderNodeBump'); b.inputs['Strength'].default_value = .35; b.inputs['Distance'].default_value = .01
    nt.links.new(bz.outputs['Fac'], b.inputs['Height']); nt.links.new(b.outputs[0], p.inputs['Normal'])
    return m

def link(ob):
    bpy.context.scene.collection.objects.link(ob); return ob

def from_bm(name, bm, m=None, smooth=True):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if smooth:
        for f in me.polygons: f.use_smooth = True
    ob = link(bpy.data.objects.new(name, me))
    if m: ob.data.materials.append(m)
    return ob

def sphere(name, r=1., seg=64, rings=32, m=None):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r); return from_bm(name, bm, m)

def cyl(name, r, h, seg=48, m=None, r2=None):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h); return from_bm(name, bm, m)

def box(name, sx, sy, sz, m=None, bevel=0., seg=3):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    ob = from_bm(name, bm, m)
    if bevel:
        mod = ob.modifiers.new('b', 'BEVEL'); mod.width = bevel; mod.segments = seg
    return ob

def verts(ob):
    a = np.empty(len(ob.data.vertices) * 3); ob.data.vertices.foreach_get('co', a); return a.reshape(-1, 3)

def set_verts(ob, a):
    ob.data.vertices.foreach_set('co', a.ravel()); ob.data.update()

def lump(ob, amt=.03, scale=1.6, seed=0):
    a = verts(ob); off = Vector((seed * 7.1, seed * 3.3, seed * 1.7))
    for i, v in enumerate(a):
        k = noise.noise(Vector(v) * scale + off); a[i] = v * (1 + amt * k)
    set_verts(ob, a)

def score_attr(ob, vals):
    at = ob.data.attributes.new('score', 'FLOAT', 'POINT'); at.data.foreach_set('value', np.asarray(vals, dtype=np.float32))

def subsurf(ob, lv=2):
    mod = ob.modifiers.new('s', 'SUBSURF'); mod.levels = mod.render_levels = lv; return ob

def place(ob, loc=(0, 0, 0), rot=(0, 0, 0), sc=1.):
    ob.location = loc; ob.rotation_euler = rot; ob.scale = (sc, sc, sc) if isinstance(sc, (int, float)) else sc; return ob

def scatter(proto_fn, n, where, rng, rot_any=True):
    """Little bits (salt, seeds, herbs): copies of one mesh, each placed by where(rng) -> (loc, normal-ish z rot)."""
    base = proto_fn()
    for i in range(n):
        o = base if i == 0 else link(base.copy())
        loc = where(rng)
        if loc is None: continue
        o.location = loc
        o.rotation_euler = (rng.uniform(0, 6.3), rng.uniform(0, 6.3), rng.uniform(0, 6.3)) if rot_any else (rng.uniform(-.3, .3), rng.uniform(-.3, .3), rng.uniform(0, 6.3))
        s = rng.uniform(.7, 1.3); o.scale = (s, s, s)

# ---------------------------------------------------------------- studio
def studio(target=(0, 0, .35), dist=7.2, elev=30, lens=62, az=0, backdrop=(.34, .25, .17)):
    S = bpy.context.scene
    # a seamless sweep of oat linen: flat under the product, curving up behind it
    bm = bmesh.new()
    nx, ny = 40, 60
    for j in range(ny + 1):
        for i in range(nx + 1):
            x = -10 + 20 * i / nx; y = -8 + 20 * j / ny
            z = 0 if y < 2 else (1 - math.cos(min(1, (y - 2) / 6) * math.pi / 2)) * 6 + max(0, y - 8)
            yy = y if y < 2 else 2 + math.sin(min(1, (y - 2) / 6) * math.pi / 2) * 6
            bm.verts.new((x, yy, z))
    bm.verts.ensure_lookup_table()
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i; bm.faces.new([bm.verts[a], bm.verts[a + 1], bm.verts[a + nx + 2], bm.verts[a + nx + 1]])
    m = mat('backdrop', rough=.9)
    tex_ramp(m, [tuple(c * .9 for c in backdrop), backdrop, tuple(min(1, c * 1.06) for c in backdrop)], scale=2.2, detail=4, bump=.08)
    # linen weave in the bump
    nt, n, p = nodes(m); tc = n.new('ShaderNodeTexCoord'); wv = n.new('ShaderNodeTexWave'); wv.inputs['Scale'].default_value = 90
    nt.links.new(tc.outputs['Object'], wv.inputs['Vector'])
    b = n.new('ShaderNodeBump'); b.inputs['Strength'].default_value = .05; nt.links.new(wv.outputs['Fac'], b.inputs['Height'])
    from_bm('sweep', bm, m)
    # light: a big soft window from the left, a little fill from the right, a warm rim from behind
    def area(name, loc, size, energy, col, look=target):
        L = bpy.data.lights.new(name, 'AREA'); L.size = size; L.energy = energy; L.color = col
        o = link(bpy.data.objects.new(name, L)); o.location = loc
        d = Vector(look) - Vector(loc); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); return o
    area('key', (-4.2, -3.2, 4.6), 4.5, 420, (1, .92, .82))
    area('fill', (4.5, -2.5, 2.2), 5, 60, (.92, .95, 1))
    area('rim', (1.5, 5.5, 3.2), 3, 260, (1, .84, .66))
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.06, .05, .045, 1)
    cam = bpy.data.cameras.new('cam'); cam.lens = lens; co = link(bpy.data.objects.new('cam', cam)); S.camera = co
    e, a = math.radians(elev), math.radians(az)
    co.location = (target[0] + dist * math.cos(e) * math.sin(a), target[1] - dist * math.cos(e) * math.cos(a), target[2] + dist * math.sin(e))
    co.rotation_euler = (Vector(target) - co.location).to_track_quat('-Z', 'Y').to_euler()
    cam.dof.use_dof = True; cam.dof.focus_distance = (Vector(target) - co.location).length; cam.dof.aperture_fstop = 5.6

def render(slug):
    S = bpy.context.scene
    S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = SAMPLES; S.cycles.use_adaptive_sampling = True
    S.cycles.use_denoising = True; S.cycles.max_bounces = 8; S.cycles.transmission_bounces = 8; S.cycles.sample_clamp_indirect = 6
    S.render.resolution_x, S.render.resolution_y = W, H; S.render.resolution_percentage = 100
    S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'
    S.render.filepath = f'{OUT}/{slug}.png'; S.render.image_settings.file_format = 'PNG'
    bpy.ops.render.render(write_still=True)

# ---------------------------------------------------------------- bread
def boule(name, m, r=.8, sx=1., sy=1., h=.75, pattern='ear', seed=0, rot=0.):
    """A round or oval loaf with its score opened: 'ear' (one curved slash), 'cross', 'wheat' (leaf cuts)."""
    ob = sphere(name, 1, 96, 48)
    a = verts(ob); sc = np.zeros(len(a))
    rng = random.Random(seed)
    for i, (x, y, z) in enumerate(a):
        z2 = z if z > -.25 else -.25 - (-.25 - z) * .15   # flat bottom
        top = max(0, z)
        def cut(d, w=.09, depth=.16, side=1, ear=.07):
            nonlocal top
            if abs(d) < w:
                t = 1 - (d / w) ** 2; return -depth * 1.6 * t * top, t
            if 0 < d * side < w * 2.2:
                t = 1 - (abs(d) - w) / (w * 1.2); return ear * max(0, t) * top, max(0, t) * .6
            return 0, 0
        dz, s = 0, 0
        if pattern == 'ear':
            d = x - (.12 + .35 * y * y - .05 * y); dz, s = cut(d, side=-1)
        elif pattern == 'cross':
            for d in (x - y * .05, y + x * .05):
                q, t = cut(d, .07, .14, ear=.04); dz += q; s = max(s, t)
        elif pattern == 'wheat':
            q, t = cut(x, .04, .08, ear=0); dz += q; s = max(s, t)
            for k in range(-3, 4):
                yy = k * .26; d = (y - yy) - .55 * abs(x)
                if abs(x) < .5: q, t = cut(d, .05, .09, ear=.03); dz += q; s = max(s, t)
        n = Vector((x, y, z2)).normalized()
        a[i] = np.array((x, y, z2)) + np.array(n) * dz * 1.0
        sc[i] = s
    a[:, 0] *= r * sx; a[:, 1] *= r * sy; a[:, 2] = (a[:, 2] + .25) * r * h
    set_verts(ob, a); lump(ob, .035, 1.3, seed); score_attr(ob, sc)
    ob.data.materials.append(m); ob.rotation_euler.z = rot
    return ob

def basket(rx=2.15, ry=1.65, h=.95, m_wick=None, liner=True):
    """An oval willow basket lined with a cream linen cloth whose corners hang over the rim."""
    wick = m_wick or mat('wicker', rough=.75)
    if not m_wick:
        nt, n, p = nodes(wick)
        tc = n.new('ShaderNodeTexCoord')
        w1 = n.new('ShaderNodeTexWave'); w1.wave_type = 'BANDS'; w1.bands_direction = 'Z'; w1.inputs['Scale'].default_value = 9; w1.inputs['Distortion'].default_value = 1.2
        nt.links.new(tc.outputs['Object'], w1.inputs['Vector'])
        w2 = n.new('ShaderNodeTexWave'); w2.wave_type = 'RINGS'; w2.inputs['Scale'].default_value = 1.4; nt.links.new(tc.outputs['Object'], w2.inputs['Vector'])
        mx = n.new('ShaderNodeMath'); mx.operation = 'MULTIPLY'; nt.links.new(w1.outputs['Fac'], mx.inputs[0]); nt.links.new(w2.outputs['Fac'], mx.inputs[1])
        r = n.new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].color = (.12, .07, .03, 1); e[1].color = (.55, .36, .16, 1); e[1].position = .5
        nt.links.new(mx.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], p.inputs['Base Color'])
        b = n.new('ShaderNodeBump'); b.inputs['Strength'].default_value = .9; b.inputs['Distance'].default_value = .03
        nt.links.new(mx.outputs[0], b.inputs['Height']); nt.links.new(b.outputs[0], p.inputs['Normal'])
    ob = sphere('basket', 1, 96, 48)
    a = verts(ob); keep = a[:, 2] <= .02
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > .02], context='VERTS'); bm.to_mesh(ob.data); bm.free()
    a = verts(ob); a[:, 0] *= rx; a[:, 1] *= ry; a[:, 2] = (a[:, 2] + 1) * h; a[:, 2] = np.maximum(a[:, 2], .04); set_verts(ob, a)
    sol = ob.modifiers.new('t', 'SOLIDIFY'); sol.thickness = .09
    ob.data.materials.append(wick)
    rim = bpy.data.objects.new('rim', bpy.data.meshes.new('rim')); link(rim)
    bm = bmesh.new(); bmesh.ops.create_circle(bm, segments=128, radius=1); bm.to_mesh(rim.data); bm.free()
    rim.scale = (rx + .03, ry + .03, 1); rim.location.z = h
    bpy.context.view_layer.objects.active = rim; rim.select_set(True)
    bpy.ops.object.convert(target='CURVE'); rim.data.bevel_depth = .07; rim.data.bevel_resolution = 4; rim.data.materials.append(wick)
    if liner:
        lin = mat('linen', rough=.85); tex_ramp(lin, [(.2, .17, .13), (.27, .23, .18)], scale=3, bump=.15)
        cl = sphere('cloth', 1, 96, 48)
        bm = bmesh.new(); bm.from_mesh(cl.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > .02], context='VERTS'); bm.to_mesh(cl.data); bm.free()
        a = verts(cl)
        for i, (x, y, z) in enumerate(a):
            ang = math.atan2(y, x); fold = .05 * math.sin(ang * 7) + .03 * noise.noise(Vector((x * 3, y * 3, z * 3)))
            a[i] = ((x * (rx - .1)) * (1 + fold), (y * (ry - .1)) * (1 + fold), (z + 1) * (h - .05) + .08)
        set_verts(cl, a); cl.modifiers.new('t', 'SOLIDIFY').thickness = .02; cl.data.materials.append(lin)
        # two corners of the cloth falling over the front and back of the rim
        for ang in ():
            fl = box('flap', .9, .02, .55, lin, .02)
            fl.location = (math.cos(ang) * (rx + .02), math.sin(ang) * (ry + .02), h - .18)
            fl.rotation_euler = (0, 0, ang + math.pi / 2); lump(fl, .08, 2.5, 3)
    return ob

def loaves_in_basket(slug, mk, n=3, pattern=('ear', 'wheat', 'cross'), sx=(1, 1, 1), seed=1):
    reset(); studio(target=(0, -.05, .5), dist=10.6, elev=36, lens=62)
    basket(); m = mk()
    spots = [(-.78, .28, .22), (.8, .32, -.3), (0, -.5, .1)] if n == 3 else [(-.62, .1, .3), (.66, .05, -.2)]
    for i, (x, y, rz) in enumerate(spots[:n]):
        lo = boule(f'loaf{i}', m, .8, sx[i % len(sx)], 1, .74, pattern[i % len(pattern)], seed + i, rz)
        lo.location = (x, y, .42); lo.rotation_euler.x = math.radians(random.Random(i).uniform(-8, 8))
        subsurf(lo, 1)
    render(slug)

# ---------------------------------------------------------------- products
def country_sourdough():
    loaves_in_basket('country-sourdough', lambda: crust('country', flour=.5), 3)

def scallion_chili():
    m = lambda: crust('scallion', light=(.58, .3, .09), flour=.5, fleck=[((.12, .3, .05), 14, .06), ((.55, .06, .02), 18, .045)])
    loaves_in_basket('scallion-chili-sourdough', m, 2, ('ear', 'ear'), (1.25, 1.25), seed=7)

def baguette_obj(name, m, L=3.3, r=.24, seed=0):
    ob = sphere(name, 1, 96, 32); a = verts(ob); sc = np.zeros(len(a))
    n_cuts = 5
    for i, (x, y, z) in enumerate(a):
        z2 = max(z, -.55)
        dz, s = 0, 0
        if z > 0:
            for k in range(n_cuts):
                cx = -.7 + 1.4 * (k + .5) / n_cuts
                # a slash at a slight angle to the loaf, a little longer than the gap between slashes
                u = (x - cx) * math.cos(.35) - y * math.sin(.35) * .25
                v = (x - cx) * math.sin(.35) + y * math.cos(.35)
                if abs(v) < .55 and abs(u) < .06:
                    t = 1 - (u / .06) ** 2; dz -= .22 * t * z; s = max(s, t)
                elif abs(v) < .55 and 0 < u < .14:
                    t = 1 - (u - .06) / .08; dz += .1 * t * z; s = max(s, t * .6)
        a[i] = (x, y, z2 + dz); sc[i] = s
    a[:, 0] *= L / 2; a[:, 1] *= r; a[:, 2] = (a[:, 2] + .55) * r * .9
    set_verts(ob, a); lump(ob, .03, 2.5, seed); score_attr(ob, sc); ob.data.materials.append(m); subsurf(ob, 1)
    return ob

def baguette():
    reset(); studio(target=(0, 0, .2), dist=8.4, elev=40, lens=62)
    m = crust('baguette', light=(.46, .22, .06), flour=.15, ear=(.55, .32, .1))
    towel = box('towel', 4.6, 1.9, .03, None, .01); towel.location.z = .02; towel.rotation_euler.z = 1.0
    lin = mat('linen2', rough=.85); tex_ramp(lin, [(.66, .6, .5), (.78, .73, .63)], scale=4, bump=.2)
    # a red stripe down each side of the kitchen towel
    nt, n, p = nodes(lin); tc = n.new('ShaderNodeTexCoord'); wv = n.new('ShaderNodeTexWave'); wv.bands_direction = 'Y'; wv.inputs['Scale'].default_value = .7
    nt.links.new(tc.outputs['Object'], wv.inputs['Vector']); towel.data.materials.append(lin)
    for k, (y, rz) in enumerate([(-.45, .08), (0, -.04), (.45, .05)]):
        b = baguette_obj(f'bag{k}', m, 3.4, .25, k); b.location = (k * .12 - .1 - y * .6, y * 1.2, .04); b.rotation_euler.z = rz + 1.0
    render('baguette')

def focaccia(slug, fresh=False):
    reset(); studio(target=(0, -.1, .2), dist=10.5, elev=46, lens=58)
    pan = box('pan', 3.7, 2.7, .18, mat('pan', (.08, .075, .07), .35, Metallic=.9), .12, 4); pan.location.z = .09
    inner = box('pan_in', 3.5, 2.5, .1, mat('pan2', (.05, .045, .04), .45, Metallic=.9), .08, 3); inner.location.z = .14
    m = mat('foc', rough=.32); tex_ramp(m, [(.24, .1, .02), (.6, .33, .08), (.78, .52, .18)], scale=4, pos=[.25, .5, .72], bump=.4, rough=.3)
    f = box('focaccia', 3.4, 2.4, .32, None, 0); f.location.z = .3
    bm = bmesh.new(); bm.from_mesh(f.data); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=40, use_grid_fill=True); bm.to_mesh(f.data); bm.free()
    a = verts(f); rng = random.Random(4)
    dimples = [(rng.uniform(-1.5, 1.5), rng.uniform(-1.05, 1.05)) for _ in range(46)]
    for i, (x, y, z) in enumerate(a):
        if z > 0:
            dz = .05 * noise.noise(Vector((x * 2, y * 2, 0)))
            for dx, dy in dimples:
                d2 = (x - dx) ** 2 + (y - dy) ** 2
                if d2 < .03: dz -= .09 * (1 - d2 / .03)
            a[i] = (x, y, z + dz)
    set_verts(f, a); f.data.materials.append(m)
    bv = f.modifiers.new('b', 'BEVEL'); bv.width = .14; bv.segments = 4; subsurf(f, 1)
    for p in f.data.polygons: p.use_smooth = True
    salt = mat('salt', (.9, .9, .88), .2, **{'Transmission Weight': .6})
    top = lambda r: (r.uniform(-1.55, 1.55), r.uniform(-1.08, 1.08), .47 + r.uniform(0, .03))
    scatter(lambda: box('flake', .05, .04, .012, salt), 70, top, random.Random(5))
    if fresh:
        needle = mat('rosemary', (.08, .2, .06), .45)
        stem = mat('stem', (.2, .16, .07), .6)
        rng = random.Random(9)
        for s in range(7):
            cx, cy, ang = rng.uniform(-1.2, 1.2), rng.uniform(-.8, .8), rng.uniform(0, 6.3)
            st = cyl('stem', .012, .7, 8, stem); st.rotation_euler = (0, math.pi / 2, ang); st.location = (cx, cy, .5)
            for k in range(22):
                t = -.33 + .66 * k / 21; side = 1 if k % 2 else -1
                nd = sphere('needle', 1, 8, 6, needle); nd.scale = (.11, .016, .01)
                nd.location = (cx + t * math.cos(ang) - side * .07 * math.sin(ang), cy + t * math.sin(ang) + side * .07 * math.cos(ang), .51)
                nd.rotation_euler = (0, 0, ang + side * .9)
    else:
        dried = mat('dried', (.12, .14, .05), .7)
        scatter(lambda: sphere('rbit', 1, 6, 4, dried), 90, lambda r: (r.uniform(-1.5, 1.5), r.uniform(-1.05, 1.05), .48), random.Random(6))
        for o in bpy.data.objects:
            if o.name.startswith('rbit'): o.scale = (.06, .008, .008)
    render(slug)

def cracker_shard(name, m, rng, size=.55):
    """A thin rolled sourdough cracker: a long rectangle cut by hand, its edges a little rough."""
    lx, ly = size * rng.uniform(1.0, 1.15), size * rng.uniform(.5, .58); pts = []
    for (x0, y0, x1, y1) in ((-lx, -ly, lx, -ly), (lx, -ly, lx, ly), (lx, ly, -lx, ly), (-lx, ly, -lx, -ly)):
        for k in range(6):
            t = k / 6; j = .018
            pts.append((x0 + (x1 - x0) * t + rng.uniform(-j, j), y0 + (y1 - y0) * t + rng.uniform(-j, j)))
    bm = bmesh.new(); vs = [bm.verts.new((x, y, 0)) for x, y in pts]; f = bm.faces.new(vs)
    bmesh.ops.triangulate(bm, faces=[f]); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=4, use_grid_fill=True)
    ext = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:]); top = [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=top, vec=(0, 0, .03))
    ob = from_bm(name, bm, m)
    lump(ob, .0, 1, 0)
    a = verts(ob)
    for i, (x, y, z) in enumerate(a):   # blisters and a gentle warp
        a[i] = (x, y, z + .03 * noise.noise(Vector((x * 4 + rng.random(), y * 4, 0))) + .04 * (x * x) * rng.uniform(-.5, .5))
    set_verts(ob, a)
    return ob

TOPPINGS = {
    'salt': [('flake', (.92, .92, .9), (.03, .025, .008), 26)],
    'pepper': [('flake', (.92, .92, .9), (.025, .02, .008), 12), ('pep', (.05, .04, .03), (.014, .012, .01), 60)],
    'everything': [('ses', (.88, .8, .62), (.022, .012, .006), 40), ('pop', (.03, .03, .04), (.009, .009, .009), 60), ('onion', (.75, .6, .35), (.025, .02, .006), 10), ('flake', (.92, .92, .9), (.022, .02, .008), 10)],
    'herb': [('leaf', (.12, .22, .06), (.035, .01, .004), 36), ('flake', (.92, .92, .9), (.022, .02, .008), 12)],
    'zaatar': [('leaf', (.2, .22, .08), (.02, .008, .004), 50), ('ses', (.88, .8, .62), (.022, .012, .006), 30), ('sumac', (.3, .07, .05), (.01, .01, .006), 50)],
    'winter': [('zest', (.85, .35, .05), (.03, .008, .006), 22), ('fennel', (.45, .45, .22), (.03, .01, .008), 26), ('pep', (.03, .025, .02), (.015, .014, .01), 20)],
}

def crackers(slug, top='salt', tint=(0, 0, 0)):
    """Only crackers: thin rolled sourdough rectangles, a short stack leaning behind a loose fan of them."""
    reset(); studio(target=(0, -.05, .25), dist=5.0, elev=38, lens=58)
    base = (.5 + tint[0], .3 + tint[1], .12 + tint[2])
    m = mat('cracker', rough=.6); tex_ramp(m, [(.26, .13, .04), base, (.75, .58, .33)], scale=9, pos=[.28, .5, .75], bump=.5)
    rng = random.Random(hash(slug) % 1000)
    shards = []
    for i in range(5):   # a fan lying flat in front
        s = cracker_shard(f'fan{i}', m, rng, .62); a = -.5 + .25 * i
        s.location = (-.15 + .9 * math.sin(a), -.8 + .25 * math.cos(a), .02 + .035 * i); s.rotation_euler = (0, 0, a + rng.uniform(-.05, .05)); shards.append(s)
    for i in range(6):   # a stack behind, leaning back
        s = cracker_shard(f'st{i}', m, rng, .62)
        s.location = (.1 + rng.uniform(-.02, .02), .55 + i * .07, .2 + i * .02); s.rotation_euler = (math.radians(62), 0, rng.uniform(-.05, .05)); shards.append(s)
    bpy.context.view_layer.update()
    for name, col, size, n in TOPPINGS[top]:
        tm = mat('t_' + name, col, .35 if name in ('flake',) else .6, **({'Transmission Weight': .5} if name == 'flake' else {}))
        for s in shards:
            for _ in range(n):
                lx, ly = rng.uniform(-.6, .6), rng.uniform(-.3, .3)
                o = sphere(name, 1, 8, 6, tm) if name not in ('flake', 'zest') else box(name, 1, 1, 1, tm)
                o.parent = s; o.location = (lx, ly, .035); o.scale = tuple(v * 1.25 for v in size); o.rotation_euler = (rng.uniform(-.2, .2), rng.uniform(-.2, .2), rng.uniform(0, 6.3))
    render(slug)

def kraft_mat():
    m = mat('kraft', rough=.8); tex_ramp(m, [(.36, .22, .1), (.46, .3, .15)], scale=14, bump=.12); return m

def label(name, sx, sz, col=(.16, .27, .13)):
    m = mat(name, col, .7); return box(name, sx, .006, sz, m)

def pasta_kit():
    reset(); studio(target=(0, 0, .35), dist=7.2, elev=30, lens=60, az=-18)
    k = kraft_mat(); b = box('box', 2.2, 1.5, .7, k, .03); b.location.z = .35
    tw = mat('twine', (.6, .5, .35), .9)
    for (sx, sy) in ((2.24, .03), (.03, 1.54)):
        t = box('twine', sx, sy, .72, tw, .01); t.location.z = .35
    bow = sphere('knot', .06, 12, 8, tw); bow.location = (0, 0, .72)
    lb = box('lab', .9, .6, .01, mat('lab', (.82, .76, .64), .7), .01); lb.location = (-.55, -.32, .705)
    band = box('band', .9, .08, .012, mat('dill', (.16, .27, .13), .7)); band.location = (-.55, -.32, .712)
    render('pasta-night-kit')

def pouch(slug, band_col=(.16, .27, .13), spill=None):
    reset(); studio(target=(0, 0, .65), dist=6.6, elev=22, lens=60, az=-12)
    k = kraft_mat()
    p = box('pouch', 1.2, .55, 1.6, k); p.location.z = .8
    bm = bmesh.new(); bm.from_mesh(p.data); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=8, use_grid_fill=True); bm.to_mesh(p.data); bm.free()
    a = verts(p)
    for i, (x, y, z) in enumerate(a):
        f = (z + .8) / 1.6   # a stand-up pouch: fuller at the bottom, pinched flat at the folded top
        a[i] = (x * (1 + .04 * (1 - f)), y * (1.5 - .8 * f ** 1.5), z)
    set_verts(p, a); subsurf(p, 2); lump(p, .01, 3, 2)
    fold = box('fold', 1.22, .05, .18, k, .02); fold.location = (0, -.02, 1.55); fold.rotation_euler.x = -.25
    lb = box('lab', .82, .01, .62, mat('lab', (.82, .76, .64), .7), .01); lb.location = (0, -.37, .75)
    bd = box('band', .82, .012, .1, mat('band', band_col, .7)); bd.location = (0, -.375, .95)
    if spill:
        rng = random.Random(2)
        for col, size, n in spill:
            m = mat('seed', col, .55)
            for _ in range(n):
                s = sphere('sd', 1, 8, 6, m); s.scale = size
                r, a_ = rng.uniform(0, .5), rng.uniform(-1.2, 1.2)
                s.location = (.35 + r * math.sin(a_) * .6, -.62 - r * math.cos(a_) * .3, size[2]); s.rotation_euler.z = rng.uniform(0, 6)
    render(slug)

def nests(slug='egg-tagliatelle', cols=((.72, .52, .16), (.85, .68, .3)), ribbon=.012, count=26, flecks=None):
    """Three nests of ribbon pasta. ribbon = thickness (pappardelle is wider and fewer); flecks = what is in or on it."""
    reset(); studio(target=(0, 0, .2), dist=6.4, elev=40, lens=60)
    m = mat('egg', rough=.55); tex_ramp(m, list(cols), scale=8, bump=.1)
    rng = random.Random(8)
    for cx, cy in [(-.75, .15), (.7, .25), (0, -.55)]:
        for k in range(count):
            t = bpy.data.objects.new('rib', bpy.data.meshes.new('rib')); link(t)
            bm = bmesh.new(); bmesh.ops.create_circle(bm, segments=64, radius=1); bm.to_mesh(t.data); bm.free()
            bpy.context.view_layer.objects.active = t; t.select_set(True); bpy.ops.object.convert(target='CURVE')
            t.data.bevel_depth = ribbon; t.data.bevel_resolution = 1; t.data.materials.append(m)
            r = rng.uniform(.22, .48); t.scale = (r * rng.uniform(.9, 1.1), r, 1)
            t.location = (cx + rng.uniform(-.04, .04), cy + rng.uniform(-.04, .04), .05 + (.48 - r) * .35 + rng.uniform(0, .04))
            t.rotation_euler = (rng.uniform(-.25, .25), rng.uniform(-.25, .25), rng.uniform(0, 6.3))
            t.select_set(False)
    flour = mat('semolina', (.8, .72, .52), .9)
    scatter(lambda: sphere('sem', .012, 6, 4, flour), 140, lambda r: (r.uniform(-1.6, 1.6), r.uniform(-1.2, 1.1), .005), random.Random(1))
    if flecks == 'pepper':   # cracked pepper through the dough, and curls of lemon zest beside the nests
        pm = mat('pepper', (.05, .04, .035), .8)
        centres = [(-.75, .15), (.7, .25), (0, -.55)]
        def in_nest(r):
            cx, cy = r.choice(centres); a, d = r.uniform(0, 6.3), r.uniform(0, .45)
            return (cx + d * math.cos(a), cy + d * math.sin(a), .1 + r.uniform(0, .1))
        scatter(lambda: sphere('pep', .011, 6, 4, pm), 130, in_nest, random.Random(4))
        zm = mat('zest', (.95, .75, .08), .45)
        for k, (x, y, rz) in enumerate([(1.35, -.55, .4), (1.5, -.35, 1.9), (-1.45, -.6, 2.6)]):
            z = sphere('zest', 1, 16, 8, zm); z.scale = (.2, .035, .015); z.location = (x, y, .02); z.rotation_euler = (0, 0, rz)
    if flecks == 'saffron':  # a few saffron threads by the nests
        sm = mat('saffron', (.65, .08, .03), .5)
        rng2 = random.Random(6)
        for k in range(9):
            th = sphere('thread', 1, 10, 6, sm); th.scale = (.09, .008, .008)
            th.location = (rng2.uniform(1.1, 1.55), rng2.uniform(-.75, -.3), .01); th.rotation_euler.z = rng2.uniform(0, 3.1)
    render(slug)

def ravioli(slug='sage-ravioli', cols=((.75, .58, .25), (.86, .72, .42))):
    reset(); studio(target=(0, 0, .12), dist=8.0, elev=46, lens=60)
    m = mat('rav', rough=.5); tex_ramp(m, list(cols), scale=6, bump=.15, rough=.45)
    nt, n, p = nodes(m); p.inputs['Subsurface Weight'].default_value = .15
    rng = random.Random(2)
    for j in range(3):
        for i in range(4):
            r = box('rav', .62, .62, .12, None, 0)
            bm = bmesh.new(); bm.from_mesh(r.data); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=18, use_grid_fill=True); bm.to_mesh(r.data); bm.free()
            a = verts(r)
            for k, (x, y, z) in enumerate(a):
                e = max(abs(x), abs(y)) / .31
                bulge = max(0, 1 - (x * x + y * y) / .06) ** .7 * .09 if z > 0 else 0
                crimp = .012 * math.sin((x + y) * 90) if e > .78 else 0
                zz = z * (.35 if e > .75 else 1) + bulge + crimp
                a[k] = (x, y, zz)
            set_verts(r, a); r.data.materials.append(m); subsurf(r, 1)
            for p_ in r.data.polygons: p_.use_smooth = True
            r.location = (-1.05 + i * .7 + rng.uniform(-.03, .03), -.7 + j * .7 + rng.uniform(-.03, .03), .03); r.rotation_euler.z = rng.uniform(-.08, .08)
    sage = mat('sage', (.18, .26, .14), .6, **{'Sheen Weight': .6})
    for k, (x, y, rz) in enumerate([(1.1, .75, .6), (1.3, .5, 1.4)]):
        lf = sphere('sage', 1, 24, 12, sage); lf.scale = (.28, .1, .01); lf.location = (x, y, .02); lf.rotation_euler.z = rz
    flour = mat('semolina', (.8, .72, .52), .9)
    scatter(lambda: sphere('sem', .012, 6, 4, flour), 160, lambda r: (r.uniform(-1.6, 1.6), r.uniform(-1.1, 1.1), .005), random.Random(1))
    render(slug)

def jar(slug, fill):
    """A glass pint jar with a kraft paper cap tied with twine, and what's inside."""
    reset(); studio(target=(0, 0, .75), dist=6.4, elev=16, lens=62)
    glass = mat('glass', (1, 1, 1), .04, **{'Transmission Weight': 1, 'IOR': 1.48})
    g = cyl('jar', .62, 1.3, 64, glass); g.location.z = .65
    bm = bmesh.new(); bm.from_mesh(g.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.z > .9], context='FACES'); bm.to_mesh(g.data); bm.free()
    g.modifiers.new('t', 'SOLIDIFY').thickness = .04; bv = g.modifiers.new('b', 'BEVEL'); bv.width = .05; bv.segments = 3; subsurf(g, 1)
    neck = cyl('neck', .5, .2, 64, glass); neck.location.z = 1.38
    k = kraft_mat(); cap = cyl('cap', .56, .14, 64, k); cap.location.z = 1.5
    paper = cyl('paper', .78, .02, 64, k); paper.location.z = 1.58
    a = verts(paper)
    for i, (x, y, z) in enumerate(a):
        r = math.hypot(x, y)
        if r > .52: f = (r - .52) / .26; a[i] = (x * (.52 + .1 * f) / r, y * (.52 + .1 * f) / r, z - .3 * f + .03 * math.sin(math.atan2(y, x) * 9))
    set_verts(paper, a)
    tw = mat('twine', (.6, .5, .35), .9)
    for dz in (1.36, 1.39):
        t = bpy.data.objects.new('tw', bpy.data.meshes.new('tw')); link(t); bm = bmesh.new(); bmesh.ops.create_circle(bm, segments=64, radius=.585); bm.to_mesh(t.data); bm.free()
        bpy.context.view_layer.objects.active = t; t.select_set(True); bpy.ops.object.convert(target='CURVE'); t.data.bevel_depth = .014; t.data.materials.append(tw); t.location.z = dz; t.select_set(False)
    fill()
    render(slug)

def brine(col=(.85, .8, .4)):
    m = mat('brine', col, .02, **{'Transmission Weight': 1, 'IOR': 1.34}); b = cyl('brine', .57, 1.1, 64, m); b.location.z = .6; return b

def pickles_fill():
    brine((.86, .84, .55))
    cu = mat('cuke', rough=.45); tex_ramp(cu, [(.05, .12, .02), (.18, .28, .06), (.35, .42, .12)], scale=14, pos=[.3, .5, .7], bump=.6)
    rng = random.Random(4)
    for i in range(9):
        a = 2 * math.pi * i / 9; r = .36 if i % 2 else .3
        c = cyl('spear', .1, 1.0, 16, cu); c.location = (r * math.cos(a), r * math.sin(a), .62); c.rotation_euler = (rng.uniform(-.06, .06), rng.uniform(-.06, .06), rng.uniform(0, 3)); lump(c, .08, 6, i)
    dill = mat('dill', (.06, .14, .04), .5)
    for i in range(14):
        d = cyl('dill', .006, .5, 6, dill); d.location = (rng.uniform(-.35, .35), -.4 + rng.uniform(-.1, .05), rng.uniform(.3, 1.0)); d.rotation_euler = (rng.uniform(-.6, .6), rng.uniform(-.6, .6), 0)
    gm = mat('garlic', (.9, .86, .74), .4)
    for i in range(3):
        g = sphere('clove', .07, 16, 10, gm); g.scale = (1, .7, 1.4); g.location = (rng.uniform(-.25, .25), -.42, rng.uniform(.25, .9))

def giardiniera_fill():
    brine((.9, .82, .5))
    rng = random.Random(5)
    kinds = [((.92, .9, .8), 'cauli'), ((.9, .38, .05), 'carrot'), ((.75, .08, .04), 'pepper'), ((.55, .7, .35), 'celery')]
    ms = {k: mat(k, c, .45) for c, k in kinds}
    for i in range(70):
        c, k = kinds[i % 4]
        if k == 'cauli': o = sphere(k, .09, 14, 10, ms[k]); lump(o, .25, 18, i)
        elif k == 'carrot': o = cyl(k, .08, .035, 16, ms[k])
        else: o = box(k, .14, .06, .03, ms[k], .01)
        r, a = math.sqrt(rng.random()) * .46, rng.uniform(0, 6.3)
        o.location = (r * math.cos(a), r * math.sin(a), .12 + 1.0 * i / 70); o.rotation_euler = (rng.uniform(0, 3), rng.uniform(0, 3), rng.uniform(0, 3))

def sauce_fill():
    m = mat('sauce', rough=.35); tex_ramp(m, [(.3, .02, .01), (.55, .06, .02), (.65, .14, .04)], scale=10, pos=[.3, .55, .8], bump=.25, rough=.3)
    s = cyl('sauce', .585, 1.1, 64, m); s.location.z = .6
    basil = mat('basil', (.05, .16, .03), .4)
    for k, (x, z) in enumerate([]):
        lf = sphere('bl', 1, 16, 8, basil); lf.scale = (.12, .006, .07); lf.location = (x, -.585, z); lf.rotation_euler.y = .5 * k

def pizza():
    reset(); studio(target=(0, 0, .1), dist=8.2, elev=48, lens=58)
    dough = mat('pz', rough=.6); tex_ramp(dough, [(.08, .03, .01), (.6, .34, .1), (.82, .62, .32)], scale=10, pos=[.18, .4, .75], bump=.5)
    base = cyl('base', 1.35, .06, 96, dough); base.location.z = .03
    rim = bpy.data.objects.new('rim', bpy.data.meshes.new('rim')); link(rim)
    bm = bmesh.new(); bmesh.ops.create_circle(bm, segments=128, radius=1.32); bm.to_mesh(rim.data); bm.free()
    bpy.context.view_layer.objects.active = rim; rim.select_set(True); bpy.ops.object.convert(target='CURVE'); rim.data.bevel_depth = .13; rim.data.bevel_resolution = 6
    rim.data.materials.append(dough); rim.location.z = .12; bpy.ops.object.convert(target='MESH'); lump(rim, .1, 3, 1); rim.select_set(False)
    sm = mat('sauce', rough=.4); tex_ramp(sm, [(.35, .03, .01), (.62, .1, .03)], scale=12, bump=.2)
    s = cyl('sauce', 1.2, .02, 96, sm); s.location.z = .07; lump(s, .02, 4, 2)
    mz = mat('mozz', (.74, .7, .6), .4, **{'Subsurface Weight': .4})
    rng = random.Random(7)
    for i in range(9):
        a, r = rng.uniform(0, 6.3), math.sqrt(rng.random()) * .85
        b = sphere('mozz', .24, 24, 12, mz); b.scale = (1.2, .9, .4); b.location = (r * math.cos(a), r * math.sin(a), .1); lump(b, .25, 4, i)
    basil = mat('basil', (.04, .15, .03), .35)
    for i in range(6):
        a, r = rng.uniform(0, 6.3), math.sqrt(rng.random()) * .8
        lf = sphere('basil', 1, 20, 10, basil); lf.scale = (.16, .1, .012); lf.location = (r * math.cos(a), r * math.sin(a), .17); lf.rotation_euler = (.15, .1, rng.uniform(0, 6.3))
        a_ = verts(lf); a_[:, 2] += .4 * a_[:, 1] ** 2; set_verts(lf, a_)
    oil = mat('oil', (.7, .55, .1), .05, **{'Transmission Weight': .8})
    render('margherita-pizza')

def pinwheel(slug, filling=(.45, .06, .08), icing=False, sugar=False):
    reset(); studio(target=(0, 0, .15), dist=3.9, elev=40, lens=60)
    dough = mat('dough', rough=.38); tex_ramp(dough, [(.42, .18, .04), (.72, .45, .15), (.85, .66, .35)], scale=6, pos=[.25, .55, .8], bump=.3, rough=.35)
    fm = mat('fill', filling, .3)
    for nm, m, off, w in (('dough', dough, 0, .12), ('fill', fm, .5, .035)):
        cu = bpy.data.curves.new(nm, 'CURVE'); cu.dimensions = '3D'; sp = cu.splines.new('POLY')
        turns, pitch = 3.2 - off * 1.4, .155; npts = 260
        sp.points.add(npts - 1)
        for i in range(npts):
            t = (i / (npts - 1)) * turns * 2 * math.pi; r = .06 + pitch * (t / (2 * math.pi) + off)
            sp.points[i].co = (r * math.cos(t), r * math.sin(t), 0, 1)
        prof = bpy.data.curves.new(nm + 'p', 'CURVE'); ps = prof.splines.new('POLY'); ps.points.add(3)
        hh = .14 if nm == 'dough' else .12
        for i, (x, y) in enumerate([(-w / 2, -hh), (w / 2, -hh), (w / 2, hh), (-w / 2, hh)]): ps.points[i].co = (x, y, 0, 1)
        ps.use_cyclic_u = True
        po = link(bpy.data.objects.new(nm + 'p', prof)); po.hide_render = True
        cu.bevel_mode = 'OBJECT'; cu.bevel_object = po; cu.use_fill_caps = True
        ob = link(bpy.data.objects.new(nm, cu)); ob.data.materials.append(m); ob.location.z = .17
        bpy.context.view_layer.objects.active = ob; ob.select_set(True); bpy.ops.object.convert(target='MESH'); ob.select_set(False)
        a = verts(ob)
        for i, (x, y, z) in enumerate(a):   # a domed, puffed top
            r = math.hypot(x, y); a[i] = (x, y, z + (.1 * max(0, 1 - r / .7) if z > 0 else 0) + .015 * noise.noise(Vector((x * 9, y * 9, z))))
        set_verts(ob, a); subsurf(ob, 1)
        for p_ in ob.data.polygons: p_.use_smooth = True
    if icing:
        im = mat('icing', (.92, .9, .84), .3, **{'Subsurface Weight': .3})
        for k in range(4):
            c = bpy.data.curves.new('ic', 'CURVE'); c.dimensions = '3D'; s = c.splines.new('POLY'); s.points.add(19)
            for i in range(20):
                x = -.5 + 1.0 * i / 19; s.points[i].co = (x, .04 * math.sin(i * .9 + k) + (k - 1.5) * .2, .44 - .25 * x * x, 1)
            c.bevel_depth = .01; o = link(bpy.data.objects.new('ic', c)); o.data.materials.append(im)
    if sugar:
        sm = mat('sugar', (.95, .94, .9), .2, **{'Transmission Weight': .5})
        scatter(lambda: box('sug', .015, .015, .015, sm), 160, lambda r: (lambda x, y: (x, y, .4 - .2 * (x * x + y * y)) if x * x + y * y < .3 else None)(r.uniform(-.55, .55), r.uniform(-.55, .55)), random.Random(3))
    render(slug)

PRODUCTS = {
    'country-sourdough': country_sourdough,
    'scallion-chili-sourdough': scallion_chili,
    'baguette': baguette,
    'sea-salt-focaccia': lambda: focaccia('sea-salt-focaccia'),
    'rosemary-focaccia': lambda: focaccia('rosemary-focaccia', fresh=True),
    'olive-oil-crackers': lambda: crackers('olive-oil-crackers', 'salt'),
    'black-pepper-crackers': lambda: crackers('black-pepper-crackers', 'pepper'),
    'seeded-crackers': lambda: crackers('seeded-crackers', 'everything', (.02, .01, 0)),
    'rosemary-thyme-crackers': lambda: crackers('rosemary-thyme-crackers', 'herb', (-.03, -.01, -.03)),
    'seasonal-crackers': lambda: crackers('seasonal-crackers', 'winter', (.04, .0, -.03)),
    'zaatar-crackers': lambda: crackers('zaatar-crackers', 'zaatar', (.0, .0, -.02)),
    'pasta-night-kit': pasta_kit,
    'dill-brining-blend': lambda: pouch('dill-brining-blend'),
    'ancient-starter': lambda: pouch('ancient-starter', band_col=(.55, .32, .12), spill=[((.8, .72, .55), (.05, .035, .006), 14), ((.7, .6, .42), (.04, .03, .006), 10)]),
    'egg-tagliatelle': nests,
    'sage-ravioli': ravioli,
    'lemon-pepper-tagliatelle': lambda: nests('lemon-pepper-tagliatelle', ((.78, .6, .2), (.9, .76, .36)), flecks='pepper'),
    'saffron-pappardelle': lambda: nests('saffron-pappardelle', ((.82, .5, .06), (.93, .66, .14)), ribbon=.026, count=13, flecks='saffron'),
    'squash-ravioli': lambda: ravioli('squash-ravioli', ((.78, .36, .06), (.9, .5, .14))),
    'garlic-dill-pickles': lambda: jar('garlic-dill-pickles', pickles_fill),
    'giardiniera': lambda: jar('giardiniera', giardiniera_fill),
    'sunday-sauce': lambda: jar('sunday-sauce', sauce_fill),
    'margherita-pizza': pizza,
    'saturday-pinwheel': lambda: pinwheel('saturday-pinwheel', (.32, .12, .04), sugar=True),
    'special-pinwheel': lambda: pinwheel('special-pinwheel', (.5, .05, .1), icing=True),
}

for slug, fn in PRODUCTS.items():
    if ONLY and slug not in ONLY: continue
    fn(); print('rendered', slug, flush=True)
