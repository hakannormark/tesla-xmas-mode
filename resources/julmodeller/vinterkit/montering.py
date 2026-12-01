"""Rebuild the assembly previews from the shipped GLB files in Blender."""
import math
from pathlib import Path
import bpy
from mathutils import Vector

ROOT=Path(__file__).resolve().parent
PI=math.pi
SCENES=[
    ('vinkelhuset','nordic_timber',[(-8,-5),(0,-5),(0,1),(8,1),(8,7),(-8,7)],2,(1.05,-1.55,1.03)),
    ('radhuslangan','stone_townhouse',[(-14,-4),(14,-4),(14,4),(-14,4)],3,(.65,-1.65,.82)),
    ('stadshornet','stone_townhouse',[(-7,-5),(2,-5),(7,-1),(7,6),(-7,6)],2,(1.12,-1.65,.88)),
    ('almgarden','alpine_frame',[(-7,-6),(1,-6),(1,-1),(7,-1),(7,5),(-7,5)],2,(.99,-1.62,.92)),
    ('kanallangan','canal_brick',[(-10,-4),(10,-4),(10,4),(-10,4)],3,(.65,-1.60,.71)),
    ('kajhornet','canal_brick',[(-6,-4),(2,-4),(5,-1),(5,5),(-6,5)],2,(1.10,-1.60,.86)),
    ('vinterateljen','snowdrop_jugend',[(-6,-5),(0,-5),(0,-1),(6,-1),(6,5),(-6,5)],2,(.98,-1.62,.91)),
    ('snodroppslangan','snowdrop_jugend',[(-10,-4),(10,-4),(10,4),(-10,4)],3,(.66,-1.62,.75)),
    ('kopparhornet','snowdrop_jugend',[(-5,-4),(2,-4),(5,-1),(5,5),(-5,5)],2,(1.02,-1.65,.80)),
]


def asset(cache,style,name):
    if name not in cache:
        before=set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(ROOT/'modeller'/style/(name+'.glb')))
        collection=bpy.data.collections.new(name)
        for obj in set(bpy.data.objects)-before:
            for owner in list(obj.users_collection):owner.objects.unlink(obj)
            collection.objects.link(obj)
        cache[name]=collection
    return cache[name]


def place(cache,style,name,p,h,angle=0,scale=1,collection=None):
    obj=bpy.data.objects.new(name,None)
    bpy.context.collection.objects.link(obj)
    obj.instance_type='COLLECTION'
    obj.instance_collection=collection or asset(cache,style,name)
    obj.location=(p.x,p.y,h)
    obj.rotation_euler.z=angle
    obj.scale.x=scale


def miter_eave(original,width,scale,start,end):
    """Shear the two end sections up to the bisectors; keep the lamp spacing continuous."""
    result=bpy.data.collections.new(original.name+' · gerad')
    for source in original.objects:
        obj=source.copy()
        obj.data=source.data.copy()
        transform=source.matrix_world
        inverse=transform.inverted()
        for vertex in obj.data.vertices:
            p=transform @ vertex.co
            t=min(1,max(0,p.x/width+.5))
            # The asset's Blender -Y is the outward direction.
            p.x+=(-p.y/scale)*(t*end-(1-t)*start)
            vertex.co=inverse @ p
        obj.data.update()
        result.objects.link(obj)
    return result


def offset(poly,dist):
    result=[]
    for i,p in enumerate(poly):
        u=(p-poly[i-1]).normalized()
        v=(poly[(i+1)%len(poly)]-p).normalized()
        n=Vector((-u.y,u.x));m=Vector((-v.y,v.x))
        result.append(p+(n+m)*dist/(1+n.dot(m)))
    return result


def surface(name,verts,faces,rgb):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    mat=bpy.data.materials.new(name)
    mat.diffuse_color=(*rgb,1)
    mesh.materials.append(mat)
    return obj


def preview(spec):
    title,style,points,stories,camera=spec
    bpy.ops.wm.read_factory_settings(use_empty=True)
    poly=[Vector(p) for p in points]
    cache={}
    height=3.2*stories
    for i,p in enumerate(poly):
        edge=poly[(i+1)%len(poly)]-p
        length=edge.length
        angle=math.atan2(edge.y,edge.x)
        count=max(1,round(length/2))
        widths=[4]*(count//2)+[2]*(count%2)
        scale=length/sum(widths)
        for floor in range(stories):
            place(cache,style,'corner_upper' if floor else 'corner_ground',p,floor*3.2,angle)
            pos=0
            for j,w in enumerate(widths):
                center=p+edge.normalized()*((pos+w/2)*scale)
                pos+=w
                if w==2:name='filler_upper_2m' if floor else 'filler_ground_2m'
                elif floor:name=['upper_window_4m','upper_balcony_4m','upper_bay_4m'][(i+j+floor)%3]
                else:name=['ground_entrance_4m','ground_window_4m','ground_shop_4m'][(i+j)%3]
                place(cache,style,name,center,floor*3.2,angle,scale)
                if floor==stories-1:
                    name='eave_'+str(w)+'m'
                    previous=p-poly[i-1]
                    following=poly[(i+2)%len(poly)]-poly[(i+1)%len(poly)]
                    def half_turn(a,b):
                        return math.tan(.5*math.atan2(a.x*b.y-a.y*b.x,a.dot(b)))
                    start=half_turn(previous,edge) if j==0 else 0
                    end=half_turn(edge,following) if j==len(widths)-1 else 0
                    source=asset(cache,style,name)
                    fitted=miter_eave(source,w,scale,start,end) if start or end else source
                    place(cache,style,name,center,height,angle,scale,fitted)
    # A polygon roof belongs to the assembly, outside the facade kit.
    base=offset(poly,-.52)
    inner=offset(poly,2.1)
    n=len(poly)
    verts=[(*p,height+z) for ring,z in [(base,.47),(inner,2.62)] for p in ring]
    faces=[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]+[tuple(range(n,2*n))]
    surface('Snötak',verts,faces,(.78,.85,.96))
    front=poly[1]-poly[0]
    for i in range(max(1,round(front.length/6))):
        pt=poly[0]+front*((i+.5)/max(1,round(front.length/6)))+Vector((0,.93))
        place(cache,style,'dormer',pt,height+.99)
    place(cache,style,'chimney',inner[-1],height+2.42)
    if title!='radhuslangan':place(cache,style,'roof_cupola',inner[1],height+2.60)
    surface('Snömark',[(-150,-150,-.04),(150,-150,-.04),(150,150,-.04),(-150,150,-.04)],[(0,1,2,3)],(.48,.58,.73))
    outer=offset(poly,-1.28)
    surface('Skottad gång',[(*p,-.012) for p in outer],[tuple(range(n))],(.28,.29,.34))
    scene=bpy.context.scene
    world=bpy.data.worlds.new('Blå timmen')
    scene.world=world
    world.use_nodes=True
    world.node_tree.nodes['Background'].inputs[0].default_value=(.24,.32,.50,1)
    world.node_tree.nodes['Background'].inputs[1].default_value=.55
    def point(obj,focus):obj.rotation_euler=(focus-obj.location).to_track_quat('-Z','Y').to_euler()
    focus=Vector(((min(p.x for p in poly)+max(p.x for p in poly))/2,
                  (min(p.y for p in poly)+max(p.y for p in poly))/2,height*.54))
    for pos,color,power,size in [((-8,-14,19),(1,.81,.62),4900,12),((7,13,16),(.60,.72,1),6300,9)]:
        bpy.ops.object.light_add(type='AREA',location=pos)
        light=bpy.context.object
        light.data.energy=power;light.data.color=color;light.data.shape='DISK';light.data.size=size
        point(light,focus)
    bpy.ops.object.camera_add(location=focus+Vector(camera)*24)
    cam=bpy.context.object;point(cam,focus)
    scene.camera=cam;cam.data.type='ORTHO'
    rot=cam.rotation_euler.to_matrix().transposed()
    projected=[rot@(Vector((*p,z))-focus) for p in outer for z in (0,height+4.4)]
    cam.data.ortho_scale=2.12*max(max(abs(p.x) for p in projected),max(abs(p.y) for p in projected)*1.5)
    scene.render.engine='CYCLES';scene.cycles.samples=32;scene.cycles.use_denoising=False
    scene.render.resolution_x=1200;scene.render.resolution_y=800;scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='JPEG';scene.render.image_settings.quality=93
    out=ROOT/'bilder';out.mkdir(exist_ok=True)
    scene.render.filepath=str(out/(title+'.jpg'))
    bpy.ops.render.render(write_still=True)


for spec in SCENES:preview(spec)
