"""Rebuild the Holiday Express semitrailer and its coupled Tesla Semi."""
from pathlib import Path
import sys
import bpy

ROOT = Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT))
from modellera import box, cut, wheels, mesh, material, steel, graphite, tail, export

FRONT, REAR = -1.26, 10.74
HITCH_Y, PLATE_Z = 2.20, 1.235
paint = material('Karavanröd metallic','b4112b',.48,.29)
snow = material('Snö på takkrönet','eef6ff',.06,.55)
lamp = material('Gyllene karavanljus','ffcc78',.06,.20,3)


def artwork(name):
    mat=material(name,'ffffff',.12,.34,.34)
    image=bpy.data.images.load(str(ROOT/'dekaler'/(name+'.png')))
    image.pack()
    tree=mat.node_tree
    tex=tree.nodes.new('ShaderNodeTexImage');tex.image=image
    shader=tree.nodes.get('Principled BSDF')
    for socket in ('Base Color','Emission Color'):
        tree.links.new(tex.outputs['Color'],shader.inputs[socket])
    return mat


def panel(name,points,mat):
    obj=mesh(name,points,[(0,1,2,3)],mat)
    uv=obj.data.uv_layers.new(name='Dekal')
    corners=[(0,0),(1,0),(1,1),(0,1)]
    for loop in obj.data.loops:uv.data[loop.index].uv=corners[loop.vertex_index]


def bulbs(points):
    # Share a single low-poly lens mesh across all marker lamps.
    verts=[];faces=[]
    for x,y,z in points:
        i=len(verts);r=.040
        verts.extend([(x+r,y,z),(x,y+r,z),(x-r,y,z),(x,y-r,z),(x,y,z+r),(x,y,z-r)])
        for k in range(4):
            a=i+k;b=i+(k+1)%4
            faces.extend([(a,b,i+4),(b,a,i+5)])
    mesh('Ljusram',verts,faces,lamp,True)


def trailer():
    mid=(FRONT+REAR)/2
    box('Skåp med rundade hörn',(0,mid,2.72),(2.54,12,2.80),paint,.13)
    box('Snökappa',(0,mid,4.115),(2.56,12.01,.095),snow,.045)
    box('Kopplingsplatta',(0,0,(PLATE_Z+1.33)/2),(1.24,1.42,1.33-PLATE_Z),steel)
    box('Kopplingstapp',(0,0,1.183),(.09,.09,.11),graphite)
    side=artwork('langskylt'); rear=artwork('bakdorr')
    lights=[]
    for s in (-1,1):
        x=s*1.272
        left,right=(FRONT+.16,REAR-.16) if s==1 else (REAR-.16,FRONT+.16)
        panel('Karavansida',[(x,left,1.51),(x,right,1.51),(x,right,3.98),(x,left,3.98)],side)
        for h in (1.42,4.025):
            cut('Kantlist',[(x,FRONT+.10,h),(x,REAR-.10,h)],.025,steel)
            lights.extend((x+s*.027,FRONT+.16+i*11.68/25,h) for i in range(26))
        for y in (FRONT+.065,REAR-.065):
            box('Hörnbeslag',(s*1.242,y,2.72),(.067,.098,2.72),steel)
        box('Kjol framför boggin',(s*1.16,4.50,1.04),(.13,4.7,.53),paint,.06)
        box('Infällt stödben',(s*.82,2.67,1.07),(.16,.18,.52),steel)
        box('Stödfot',(s*.82,2.67,.81),(.31,.28,.085),graphite)
        box('Stänkskydd',(s*1.04,9.95,.49),(.41,.069,.76),graphite)
    wheels([8.11,9.37],.485,.31,1.085,steel,'truck')
    box('Axelbalk',(0,8.7,1.12),(1.96,3,.44),graphite)
    panel('Bakdörrarnas julhälsning',[(1.18,REAR+.003,1.56),(-1.18,REAR+.003,1.56),
          (-1.18,REAR+.003,3.93),(1.18,REAR+.003,3.93)],rear)
    for x in (-.99,.99):
        cut('Låsstång',[(x,REAR+.028,1.54),(x,REAR+.028,3.96)],.022,steel)
        box('Bakljus',(x,REAR+.018,1.41),(.31,.055,.083),tail)
        box('Bakre tvärbalksfäste',(x,REAR-.20,1),(.12,.12,.74),steel)
    box('Underkörningsskydd',(0,REAR-.16,.64),(2.43,.19,.15),steel)
    for h in (1.43,4.025):
        lights.extend((x/5,REAR+.021,h) for x in range(-5,6))
    bulbs(lights)
    export('coca-cola-julslap')


def attach(name,model,offset):
    bpy.ops.import_scene.gltf(filepath=str(ROOT/'modeller'/(model+'.glb')))
    roots=[o for o in bpy.context.selected_objects if o.parent is None]
    pivot=bpy.data.objects.new(name,None)
    bpy.context.collection.objects.link(pivot)
    for o in roots:o.parent=pivot
    pivot.location.y=offset


trailer()
attach('Dragbil','tesla-semi',0)
attach('Släp','coca-cola-julslap',HITCH_Y)
bpy.ops.export_scene.gltf(filepath=str(ROOT/'modeller'/'tesla-semi-julkaravan.glb'),
                          export_format='GLB',export_animations=False)
