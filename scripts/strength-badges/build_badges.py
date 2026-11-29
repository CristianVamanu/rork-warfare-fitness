"""Warfare Strength Ranks: generates the nine 3D rank badges with Blender.

  python build_badges.py <outdir> [rank ...]     (Blender as a module, or blender -b -P build_badges.py -- <outdir>)

For each rank it builds the geometry, materials, lights and camera from code,
then writes  <outdir>/blend/wf_rank_<n>_<key>.blend,
             <outdir>/glb/wf_rank_<n>_<key>.glb,
             <outdir>/png/wf_rank_<n>_<key>.png   (transparent, 1024 px)
Add a rank by adding a row to RANKS and a symbol function.
"""
import bpy, bmesh, math, sys, os
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
OUT = argv[0] if argv else './out'
ONLY = set(argv[1:])
RES = int(os.environ.get('RES', 1024)); SAMPLES = int(os.environ.get('SAMPLES', 96))
PRINT = [None]
ORANGE = (0.90, 0.21, 0.004)  # close to #F5A623 in linear, a touch deeper so the glow stays orange

def hexc(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)

# ── materials ────────────────────────────────────────────────────────────
def metal(name, color, rough=0.3, brushed=0.0, coat=0.0, metallic=1.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metallic
    b.inputs['Roughness'].default_value = rough
    if coat: b.inputs['Coat Weight'].default_value = coat
    if brushed:
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 60, 1)
        nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 9; nz.inputs['Detail'].default_value = 6
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = brushed
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], nz.inputs['Vector'])
        nt.links.new(nz.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs['Normal'], b.inputs['Normal'])
    return m

def glow(name, color=ORANGE, strength=6.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0, 0, 0, 1); b.inputs['Specular IOR Level'].default_value = 0.0; b.inputs['Emission Color'].default_value = (*color, 1)
    b.inputs['Emission Strength'].default_value = strength; b.inputs['Roughness'].default_value = 0.4
    return m

def crystal(name, color):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = 0.85
    b.inputs['Roughness'].default_value = 0.06; b.inputs['Coat Weight'].default_value = 1.0
    return m

# ── geometry helpers ─────────────────────────────────────────────────────
def finish(o, mat, bevel=0.012, z=0.0, smooth=False):
    o.location.z += z
    if bevel:
        bv = o.modifiers.new('bevel', 'BEVEL'); bv.width = bevel; bv.segments = 4; bv.limit_method = 'ANGLE'; bv.angle_limit = math.radians(40)
    o.data.materials.append(mat)
    if smooth:
        for p in o.data.polygons: p.use_smooth = True
    return o

def extrude(name, pts, depth, mat, z=0.0, bevel=0.012):
    """Flat polygon (list of (x, y)) extruded along +z by depth."""
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    vs = [bm.verts.new((x, y, 0)) for x, y in pts]; f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, vec=(0, 0, depth), verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return finish(o, mat, bevel, z)

def ngon(n, r, rot=0.0): return [(r * math.cos(rot + i * 2 * math.pi / n), r * math.sin(rot + i * 2 * math.pi / n)) for i in range(n)]
def star(n, ro, ri, rot=math.pi / 2): return [((ro if i % 2 == 0 else ri) * math.cos(rot + i * math.pi / n), (ro if i % 2 == 0 else ri) * math.sin(rot + i * math.pi / n)) for i in range(2 * n)]
def mv(pts, dx=0, dy=0, s=1.0): return [(x * s + dx, y * s + dy) for x, y in pts]

def ring(name, n, r_out, r_in, depth, mat, z=0.0, rot=0.0, bevel=0.01):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    o_ = [bm.verts.new((x, y, 0)) for x, y in ngon(n, r_out, rot)]; i_ = [bm.verts.new((x, y, 0)) for x, y in ngon(n, r_in, rot)]
    faces = [bm.faces.new((o_[k], o_[(k + 1) % n], i_[(k + 1) % n], i_[k])) for k in range(n)]
    r = bmesh.ops.extrude_face_region(bm, geom=faces); bmesh.ops.translate(bm, vec=(0, 0, depth), verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return finish(o, mat, bevel, z)

def cyl(name, r, depth, mat, loc=(0, 0, 0), rot=(0, 0, 0), verts=48, bevel=0.01):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=rot)
    o = bpy.context.object; o.name = name
    return finish(o, mat, bevel, smooth=False)

FONT = os.environ.get('BADGE_FONT', '/usr/share/fonts/opentype/inter/Inter-BlackItalic.otf')

def text(name, s, size, mat, y, z, depth=0.014):
    """Crisp lettering: a heavy italic face, lightly raised, in a flat bright material so it reads like print."""
    bpy.ops.object.text_add(location=(0, y, z)); o = bpy.context.object; o.name = name
    if os.path.exists(FONT): o.data.font = bpy.data.fonts.load(FONT)
    o.data.body = s; o.data.align_x = 'CENTER'; o.data.align_y = 'CENTER'; o.data.size = size
    o.data.extrude = depth; o.data.bevel_depth = 0.0015; o.data.bevel_resolution = 2; o.data.resolution_u = 24; o.data.space_character = 1.04
    bpy.ops.object.convert(target='MESH'); o = bpy.context.object; o.data.materials.append(mat)
    return o

def print_mat():
    """Flat white lettering, evenly lit from within so no letter falls into shadow."""
    m = bpy.data.materials.new('print'); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.95, 0.94, 0.9, 1); b.inputs['Roughness'].default_value = 0.5; b.inputs['Metallic'].default_value = 0.0
    b.inputs['Emission Color'].default_value = (1, 0.98, 0.94, 1); b.inputs['Emission Strength'].default_value = 0.55
    return m

def chevron(w, h, t, dy=0.0):  # a "V" pointing up
    return [(-w, dy - h), (0, dy), (w, dy - h), (w, dy - h - t), (0, dy - t), (-w, dy - h - t)]

def spikes(n, r0, r1, half, depth, mat, z, rot=0.0):
    for i in range(n):
        a = rot + i * 2 * math.pi / n; c, s = math.cos(a), math.sin(a)
        pts = [(r0 * c - half * s, r0 * s + half * c), (r1 * c, r1 * s), (r0 * c + half * s, r0 * s - half * c)]
        extrude(f'spike{i}', pts, depth, mat, z, bevel=0.006)

def banner(label, plate_mat, text_mat, y=-0.60, w=0.66, z=0.11):
    """Name plate across the lower third. The lettering is always the flat white print material."""
    extrude('banner', [(-w, y - 0.135), (-w - 0.10, y), (-w, y + 0.135), (w, y + 0.135), (w + 0.10, y), (w, y - 0.135)], 0.06, plate_mat, z, bevel=0.012)
    size = min(0.235, (2 * w * 0.93) / (max(len(label), 4) * 0.66))
    text('label', label, size, PRINT[0], y - 0.004, z + 0.06)

# ── the nine badges ──────────────────────────────────────────────────────
def recruit(M):
    extrude('plate', ngon(6, 1.0, math.pi / 2), 0.10, M['base'])
    ring('rim', 6, 1.0, 0.88, 0.05, M['trim'], 0.10, math.pi / 2)
    extrude('chev', chevron(0.42, 0.30, 0.16, 0.36), 0.07, M['hi'], 0.10)
    banner('RECRUIT', M['dark'], M['hi'])

def bronze(M):
    extrude('plate', ngon(6, 1.0, math.pi / 2), 0.10, M['dark'])
    ring('rim', 6, 1.0, 0.86, 0.06, M['base'], 0.10, math.pi / 2)
    shield = [(-0.42, 0.50), (0.42, 0.50), (0.42, 0.02), (0.30, -0.20), (0, -0.36), (-0.30, -0.20), (-0.42, 0.02)]
    extrude('shield', shield, 0.07, M['base'], 0.10)
    extrude('shield_in', mv(shield, 0, 0.05, 0.62), 0.04, M['hi'], 0.17)
    banner('BRONZE', M['dark'], M['hi'])

def silver(M):
    extrude('plate', ngon(8, 1.0, math.pi / 8), 0.10, M['dark'])
    ring('rim', 8, 1.0, 0.87, 0.06, M['base'], 0.10, math.pi / 8)
    ring('rim2', 8, 0.80, 0.76, 0.03, M['hi'], 0.10, math.pi / 8)
    # dumbbell
    cyl('bar', 0.045, 0.80, M['hi'], (0, 0.12, 0.21), (0, math.pi / 2, 0), bevel=0)
    for sx in (-1, 1):
        cyl('w1', 0.24, 0.10, M['base'], (sx * 0.36, 0.12, 0.21), (0, math.pi / 2, 0), 8)
        cyl('w2', 0.18, 0.08, M['hi'], (sx * 0.46, 0.12, 0.21), (0, math.pi / 2, 0), 8)
    banner('SILVER', M['dark'], M['hi'])

def gold(M):
    extrude('plate', ngon(8, 1.0, math.pi / 8), 0.10, M['dark'])
    ring('rim', 8, 1.0, 0.86, 0.07, M['base'], 0.10, math.pi / 8)
    spikes(8, 0.95, 1.13, 0.10, 0.07, M['base'], 0.02, math.pi / 8 + math.pi / 8)
    extrude('star', mv(star(5, 0.50, 0.21), 0, 0.12), 0.09, M['base'], 0.10)
    extrude('star_in', mv(star(5, 0.27, 0.115), 0, 0.12), 0.05, M['hi'], 0.19)
    banner('GOLD', M['dark'], M['hi'])

def platinum(M):
    extrude('plate', star(12, 1.06, 0.94), 0.10, M['dark'])
    ring('rim', 48, 0.90, 0.80, 0.06, M['base'], 0.10)
    ring('glow', 48, 0.78, 0.755, 0.02, M['glow'], 0.10)
    bolt = [(0.10, 0.62), (-0.30, 0.02), (-0.04, 0.02), (-0.16, -0.38), (0.30, 0.20), (0.04, 0.20), (0.20, 0.62)]
    extrude('bolt', mv(bolt, 0, 0.02), 0.09, M['base'], 0.10)
    for sx in (-1, 1): extrude('wing', [(sx * 0.36, 0.34), (sx * 0.70, 0.40), (sx * 0.56, 0.18), (sx * 0.64, 0.06), (sx * 0.38, 0.02)], 0.05, M['hi'], 0.10)
    banner('PLATINUM', M['dark'], M['hi'])

def diamond(M):
    extrude('plate', star(8, 1.08, 0.90, math.pi / 8), 0.10, M['dark'])
    ring('rim', 8, 0.92, 0.80, 0.06, M['base'], 0.10, math.pi / 8)
    ring('glow', 8, 0.78, 0.75, 0.02, M['glow'], 0.10, math.pi / 8)
    # faceted gem: table + crown + pavilion
    me = bpy.data.meshes.new('gem'); bm = bmesh.new(); n = 8
    top = [bm.verts.new((0.20 * math.cos(i * 2 * math.pi / n), 0.44 + 0.0 * i, 0.0)) for i in range(n)]
    for i, v in enumerate(top): v.co = Vector((0.22 * math.cos(i * 2 * math.pi / n + math.pi / 8), 0.14 + 0.22 * math.sin(i * 2 * math.pi / n + math.pi / 8), 0.22))
    gird = [bm.verts.new((0.46 * math.cos(i * 2 * math.pi / n), 0.14 + 0.46 * math.sin(i * 2 * math.pi / n), 0.10)) for i in range(n)]
    bm.faces.new(top)
    for i in range(n):
        bm.faces.new((top[i], gird[i], gird[(i + 1) % n]))
        bm.faces.new((top[i], gird[(i + 1) % n], top[(i + 1) % n]))
    bot = bm.verts.new((0, 0.14, -0.02))
    for i in range(n): bm.faces.new((gird[(i + 1) % n], gird[i], bot))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    g = bpy.data.objects.new('gem', me); bpy.context.collection.objects.link(g); g.location.z = 0.10; g.data.materials.append(M['hi'])
    banner('DIAMOND', M['dark'], M['base'])

def elite(M):
    extrude('plate', ngon(6, 1.04, 0), 0.11, M['dark'])
    ring('rim', 6, 1.04, 0.90, 0.07, M['base'], 0.11, 0)
    ring('glow', 6, 0.88, 0.84, 0.03, M['glow'], 0.11, 0)
    spikes(6, 0.98, 1.20, 0.13, 0.08, M['base'], 0.02, math.pi / 6)
    blade = [(0, 0.72), (0.085, 0.50), (0.085, -0.02), (-0.085, -0.02), (-0.085, 0.50)]
    extrude('blade', blade, 0.07, M['hi'], 0.11)
    extrude('fuller', [(0, 0.56), (0.022, 0.46), (0.022, 0.04), (-0.022, 0.04), (-0.022, 0.46)], 0.02, M['glow'], 0.18, bevel=0)
    extrude('guard', [(-0.34, -0.02), (0.34, -0.02), (0.28, -0.10), (-0.28, -0.10)], 0.09, M['base'], 0.11)
    extrude('grip', [(-0.05, -0.10), (0.05, -0.10), (0.05, -0.30), (-0.05, -0.30)], 0.07, M['dark'], 0.11)
    for sx in (-1, 1): extrude('chev', mv(chevron(0.16, 0.12, 0.07), sx * 0.52, 0.30), 0.05, M['glow'], 0.11, bevel=0.004)
    banner('ELITE', M['dark'], M['glowtext'])

def titan(M):
    extrude('plate', ngon(8, 1.06, math.pi / 8), 0.14, M['dark'])
    ring('rim', 8, 1.06, 0.88, 0.09, M['base'], 0.14, math.pi / 8)
    spikes(8, 1.0, 1.24, 0.17, 0.12, M['base'], 0.01, 0)
    for i in range(8):  # rivets
        a = i * math.pi / 4; cyl('rivet', 0.045, 0.05, M['hi'], (0.97 * math.cos(a), 0.97 * math.sin(a), 0.24), verts=6, bevel=0.004)
    ring('glow', 8, 0.86, 0.82, 0.03, M['glow'], 0.14, math.pi / 8)
    # weight plate + crossed heavy bar
    ring('disc', 40, 0.50, 0.17, 0.10, M['hi'], 0.14); 
    for o in bpy.data.objects:
        if o.name == 'disc': o.location.y = 0.14
    ring('disc_in', 40, 0.36, 0.30, 0.03, M['glow'], 0.24)
    for o in bpy.data.objects:
        if o.name == 'disc_in': o.location.y = 0.14
    extrude('bar', [(-0.74, 0.085), (0.74, 0.085), (0.74, 0.195), (-0.74, 0.195)], 0.08, M['base'], 0.26, bevel=0.01)
    for sx in (-1, 1): extrude('collar', [(sx * 0.56, 0.03), (sx * 0.68, 0.03), (sx * 0.68, 0.25), (sx * 0.56, 0.25)], 0.11, M['dark'], 0.26)
    banner('TITAN', M['dark'], M['glowtext'], w=0.60)

def apex(M):
    extrude('plate', star(16, 1.16, 0.98), 0.10, M['base'])
    extrude('plate2', ngon(8, 0.98, math.pi / 8), 0.14, M['dark'])
    ring('rim', 8, 0.98, 0.86, 0.08, M['base'], 0.14, math.pi / 8)
    ring('glow', 8, 0.84, 0.80, 0.03, M['glow'], 0.14, math.pi / 8)
    ring('rim3', 48, 0.76, 0.72, 0.04, M['base'], 0.14)
    crown = [(-0.42, -0.06), (-0.50, 0.34), (-0.25, 0.14), (0, 0.50), (0.25, 0.14), (0.50, 0.34), (0.42, -0.06)]
    extrude('crown', mv(crown, 0, 0.10), 0.10, M['base'], 0.14)
    extrude('crown_band', [(-0.44, 0.0), (0.44, 0.0), (0.44, 0.09), (-0.44, 0.09)], 0.13, M['hi'], 0.14)
    for x, y in ((-0.50, 0.46), (0, 0.62), (0.50, 0.46)): cyl('jewel', 0.055, 0.14, M['glow'], (x, y, 0.21), verts=8, bevel=0.004)
    extrude('star', mv(star(5, 0.13, 0.055), 0, 0.26), 0.05, M['glow'], 0.24, bevel=0.003)
    for sx in (-1, 1):  # laurel: leaves follow the arc, tips pointing up the wreath
        for k in range(5):
            a = math.radians(-58 + k * 24); r = 0.64
            cx, cy = sx * r * math.cos(a), 0.12 + r * math.sin(a)
            tx, ty = -sx * math.sin(a), math.cos(a)          # along the arc
            nx, ny = sx * math.cos(a), math.sin(a)           # outward
            L, W = 0.20, 0.075
            pts = [(cx - tx * L * .5 + nx * 0, cy - ty * L * .5), (cx + nx * W, cy + ny * W), (cx + tx * L * .6, cy + ty * L * .6), (cx - nx * W * .5, cy - ny * W * .5)]
            if sx > 0: pts = pts[::-1]
            extrude('leaf', pts, 0.05, M['base'], 0.14, bevel=0.004)
    banner('APEX', M['dark'], M['glowtext'], w=0.56)

def challenge(M, label):
    """Challenge medal: same plates, rings and banner as the ranks, with a trophy cup."""
    extrude('plate', star(20, 1.14, 1.0), 0.10, M['base'])
    extrude('plate2', ngon(48, 0.96, 0), 0.14, M['dark'])
    ring('rim', 48, 0.96, 0.86, 0.08, M['base'], 0.14)
    ring('glow', 48, 0.84, 0.805, 0.03, M['glow'], 0.14)
    cup = [(-0.34, 0.56), (0.34, 0.56), (0.30, 0.26), (0.16, 0.06), (0.07, 0.0), (0.07, -0.14), (0.24, -0.20), (0.24, -0.28), (-0.24, -0.28), (-0.24, -0.20), (-0.07, -0.14), (-0.07, 0.0), (-0.16, 0.06), (-0.30, 0.26)]
    extrude('cup', mv(cup, 0, 0.10), 0.10, M['base'], 0.14)
    extrude('cup_band', [(-0.345, 0.60), (0.345, 0.60), (0.345, 0.68), (-0.345, 0.68)], 0.12, M['hi'], 0.14)
    for sx in (-1, 1):
        ring('handle', 20, 0.17, 0.12, 0.05, M['base'], 0.14)
        h = [o for o in bpy.data.objects if o.name.startswith('handle')][-1]; h.location.x = sx * 0.37; h.location.y = 0.48
    extrude('star', mv(star(5, 0.13, 0.055), 0, 0.46), 0.05, M['glow'], 0.24, bevel=0.003)
    banner(label, M['dark'], M['glowtext'], w=0.66)

def scene_setup():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.samples = SAMPLES; sc.cycles.use_denoising = True; sc.cycles.device = 'CPU'
    sc.render.film_transparent = True; sc.render.resolution_x = sc.render.resolution_y = RES
    sc.render.image_settings.file_format = 'PNG'; sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; gr = w.node_tree.nodes.new('ShaderNodeTexGradient'); tc = w.node_tree.nodes.new('ShaderNodeTexCoord')
    ramp = w.node_tree.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = (0.02, 0.02, 0.025, 1); ramp.color_ramp.elements[1].color = (0.55, 0.55, 0.6, 1)
    mp = w.node_tree.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, math.radians(-90), 0)
    w.node_tree.links.new(tc.outputs['Generated'], mp.inputs['Vector']); w.node_tree.links.new(mp.outputs['Vector'], gr.inputs['Vector'])
    w.node_tree.links.new(gr.outputs['Fac'], ramp.inputs['Fac']); w.node_tree.links.new(ramp.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 1.0
    def light(loc, energy, size, color=(1, 1, 1)):
        bpy.ops.object.light_add(type='AREA', location=loc); l = bpy.context.object; l.data.energy = energy; l.data.size = size; l.data.color = color
        l.rotation_euler = (Vector((0, 0, 0.1)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    light((-2.6, 2.4, 3.6), 520, 3.0); light((3.0, 0.6, 2.6), 260, 2.2, (1.0, 0.86, 0.7)); light((0.2, -3.0, 2.0), 150, 2.5, (1.0, 0.72, 0.42)); light((0, 3.2, 0.6), 220, 1.2)
    from mathutils import Euler
    rot = Euler((math.radians(9), math.radians(7), 0), 'XYZ')  # slight tilt so the depth reads; no roll
    bpy.ops.object.camera_add(location=rot.to_matrix() @ Vector((0, 0, 6.6)) + Vector((0, -0.04, 0.1))); cam = bpy.context.object; sc.camera = cam
    cam.rotation_euler = rot; cam.data.lens = 85; cam.data.sensor_width = 36
    cam.data.type = 'PERSP'

def build(n, key, fn, pal, base=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    # materials are rebuilt per file (factory reset drops the ones made at import)
    row = [r for r in make_ranks() + make_challenges() if r[1] == key][0]; pal = row[3]
    pal['glow'] = glow('glow', ORANGE, 1.9 + n * 0.08); pal['glowtext'] = glow('glowtext', ORANGE, 1.7); pal['ink'] = metal('ink', (0.004, 0.004, 0.005), .55, metallic=0.0); PRINT[0] = print_mat()
    if pal.get('trim') is None: pal['trim'] = pal['base']
    fn(pal); scene_setup()
    base = base or f'wf_rank_{n}_{key}'
    for d in ('blend', 'glb', 'png'): os.makedirs(os.path.join(OUT, d), exist_ok=True)
    bpy.context.scene.render.filepath = os.path.join(OUT, 'png', base + '.png'); bpy.ops.render.render(write_still=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.path.join(OUT, 'blend', base + '.blend')), compress=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.context.scene.objects: o.select_set(o.type == 'MESH')
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'glb', base + '.glb'), export_format='GLB', use_selection=True, export_apply=True, export_draco_mesh_compression_enable=False)
    print('DONE', base, flush=True)

def make_ranks():
    return [
        (1, 'recruit', recruit, dict(base=metal('steel', hexc('#3A3E45'), .42, .25), trim=metal('steel2', hexc('#565B63'), .35, .2), hi=metal('steelhi', hexc('#9AA0A8'), .28), dark=metal('d', hexc('#1B1C1F'), .5))),
        (2, 'bronze', bronze, dict(base=metal('bronze', hexc('#B4693A'), .3, .15), dark=metal('d', hexc('#1E1A18'), .45, .2), hi=metal('bronzehi', hexc('#E09A62'), .22), trim=None)),
        (3, 'silver', silver, dict(base=metal('silver', hexc('#C9CED6'), .3, .35), dark=metal('gun', hexc('#2A2E35'), .4, .25), hi=metal('silverhi', hexc('#EEF1F5'), .16), trim=None)),
        (4, 'gold', gold, dict(base=metal('gold', hexc('#F0B63C'), .2), dark=metal('d', hexc('#17171A'), .42, .15), hi=metal('goldhi', hexc('#FFD875'), .12), trim=None)),
        (5, 'platinum', platinum, dict(base=metal('plat', hexc('#DDE3EA'), .14, .12), dark=metal('ti', hexc('#3C4350'), .36, .3), hi=metal('plathi', hexc('#F6F8FB'), .08), trim=None)),
        (6, 'diamond', diamond, dict(base=metal('dm', hexc('#AEB9C8'), .16), dark=metal('d', hexc('#14161B'), .35, .15), hi=crystal('gem', hexc('#9ED6FF')), trim=None)),
        (7, 'elite', elite, dict(base=metal('em', hexc('#2B2D33'), .28, .2), dark=metal('d', hexc('#0E0E10'), .4, .1), hi=metal('blade', hexc('#D7DBE2'), .12), trim=None)),
        (8, 'titan', titan, dict(base=metal('tm', hexc('#4A4F58'), .45, .5), dark=metal('d', hexc('#111215'), .55, .4), hi=metal('iron', hexc('#8A9099'), .35, .3), trim=None)),
        (9, 'apex', apex, dict(base=metal('ag', hexc('#F2B233'), .14), dark=metal('d', hexc('#0A0A0C'), .3, .1, coat=.6), hi=metal('aghi', hexc('#FFE08A'), .08), trim=None)),
    ]

def make_challenges():
    """Challenge medals for 1st, 2nd and 3rd place. Written as wf_challenge_<place>."""
    return [
        (1, 'challenge_gold', lambda M: challenge(M, 'CHAMPION'), dict(base=metal('ag', hexc('#F2B233'), .14), dark=metal('d', hexc('#0A0A0C'), .3, .1, coat=.6), hi=metal('aghi', hexc('#FFE08A'), .08), trim=None)),
        (2, 'challenge_silver', lambda M: challenge(M, '2ND PLACE'), dict(base=metal('silver', hexc('#C9CED6'), .22, .2), dark=metal('d', hexc('#0E0F12'), .35, .1, coat=.4), hi=metal('silverhi', hexc('#EEF1F5'), .12), trim=None)),
        (3, 'challenge_bronze', lambda M: challenge(M, '3RD PLACE'), dict(base=metal('bronze', hexc('#B4693A'), .26, .12), dark=metal('d', hexc('#120E0C'), .38, .1, coat=.4), hi=metal('bronzehi', hexc('#E09A62'), .18), trim=None)),
    ]

for n, key, fn, pal in make_ranks():
    if ONLY and key not in ONLY: continue
    build(n, key, fn, pal)
for n, key, fn, pal in make_challenges():
    if ONLY and key not in ONLY: continue
    build(n, key, fn, pal, base=f'wf_challenge_{n}')
