import bpy, math
from pathlib import Path
from mathutils import Vector
P=Path(__file__).resolve().parent
def load(p):
    bpy.ops.import_scene.gltf(filepath=str(p))
    return [o for o in bpy.context.selected_objects if o.type=='MESH']
def make_material(rgb):
    mat=bpy.data.materials.new('Satin snow');mat.diffuse_color=(*rgb,1);mat.use_nodes=True
    b=mat.node_tree.nodes.get('Principled BSDF');b.inputs['Base Color'].default_value=(*rgb,1);b.inputs['Roughness'].default_value=.86
    return mat
def look(o,point):
    o.rotation_euler=(point-o.location).to_track_quat('-Z','Y').to_euler()
def render(p):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene
    meshes=load(p);bpy.context.view_layer.update()
    coords=[o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    mn=Vector([min(c[i] for c in coords) for i in range(3)]);mx=Vector([max(c[i] for c in coords) for i in range(3)])
    center=(mn+mx)/2; span=max(mx-mn)
    bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,mn.z-(.72 if p.stem=="flying-roadster" else .006)))
    ground=bpy.context.object;ground.data.materials.append(make_material((.30,.38,.48)))
    world=bpy.data.worlds.new('Winter studio');s.world=world;world.use_nodes=True
    bg=world.node_tree.nodes.get('Background');bg.inputs[0].default_value=(.29,.38,.56,1);bg.inputs[1].default_value=.48
    def area(name,direction,color,energy,size):
        bpy.ops.object.light_add(type='AREA',location=center+Vector(direction)*span)
        o=bpy.context.object;o.name=name;o.data.energy=energy*span**2;o.data.color=color;o.data.shape='DISK';o.data.size=size*span;look(o,center)
    area('Mjuk huvudbelysning',(-.7,-1.1,1.5),(1,.78,.60),73,1.05)
    area('Blå timmen',(1.2,.8,1.4),(.58,.77,1),104,.83)
    area('Främre reflex',(1.3,-1.1,.68),(1,.89,.76),37,1.12)
    camera_dir=(1.34,-1.23,.54)
    if p.stem in ('coca-cola-julslap','tesla-semi-julkaravan'):camera_dir=(1.68,-.93,.48)
    if p.stem=='flying-roadster':camera_dir=(1.20,-.94,.83)
    bpy.ops.object.camera_add(location=center+Vector(camera_dir)*span)
    cam=bpy.context.object;s.camera=cam;look(cam,center);cam.data.type='ORTHO'
    s.render.resolution_x=850;s.render.resolution_y=620;s.render.resolution_percentage=100
    inv=cam.rotation_euler.to_matrix().transposed();projected=[inv@(c-center) for c in coords]
    cam.data.ortho_scale=1.07*max(max(c.x for c in projected)-min(c.x for c in projected),(max(c.y for c in projected)-min(c.y for c in projected))*850/620)
    s.render.engine='CYCLES';s.cycles.samples=24;s.cycles.use_denoising=False
    s.view_settings.view_transform='AgX'
    s.render.image_settings.file_format='JPEG';s.render.image_settings.quality=92
    s.render.filepath=str(P/'bilder'/(p.stem+'.jpg'));bpy.ops.render.render(write_still=True)
for p in sorted((P/'modeller').glob('*.glb')):render(p)
