"""Generate five static, metre-scale GLBs. Blender -Y is the nose (glTF +Z)."""
import math
from pathlib import Path
import bpy
import bmesh

ROOT = Path(__file__).resolve().parent
PI = math.pi
sin, cos = math.sin, math.cos


def material(name, hexcode, metal=0, rough=.35, glow=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    shader=m.node_tree.nodes.get('Principled BSDF')
    srgb=[int(hexcode[i:i+2],16)/255 for i in (0,2,4)]
    color=tuple((v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4) for v in srgb)+(1,)
    for key,value in [('Base Color',color),('Metallic',metal),('Roughness',rough),
                      ('Emission Color',color),('Emission Strength',glow)]:
        shader.inputs[key].default_value=value
    m.diffuse_color=color
    return m


bpy.ops.wm.read_factory_settings(use_empty=True)
gold=material('Satin champagne','dcad65',.65,.29)
red=material('Flerskiktslack rubin','bc2338',.52,.23)
steel=material('Borstat stål','a8b3bf',.83,.34)
pearl=material('Pärlvit keramik','e5e9e9',.28,.25)
glass=material('Rökblått panoramaglas','223748',.59,.16)
graphite=material('Grafit','28303a',.52)
rubber=material('Däckgummi','1a2027',.03,.76)
led=material('Opalvit LED','ddf8ff',.1,.20,2.4)
tail=material('Röd optik','ff3043',.1,.20,1.3)
ion=material('Isblå jonmotor','60e8ff',.18,.21,2.5)
visor=material('Guldvisir','dca453',.88,.15)


def mesh(name,verts,faces,mat,smooth=False):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    bm=bmesh.new();bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
    bm.to_mesh(data);bm.free()
    obj=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(obj)
    data.materials.append(mat)
    for p in data.polygons:p.use_smooth=smooth
    return obj


def loft(name,stations,mat,smooth=True):
    # Each cross section has a flat floor, tumblehome and a crowned upper surface.
    verts=[]
    profile=[(-.83,0),(.83,0),(.98,.16),(1,.49),(.96,.72),(.82,.92),
             (.49,.987),(0,1),(-.49,.987),(-.82,.92),(-.96,.72),(-1,.49),(-.98,.16)]
    for y,width,low,high in stations:
        verts.extend((x*width,y,low+h*(high-low)) for x,h in profile)
    return skin(name,verts,len(profile),mat,smooth)


def skin(name,verts,n,mat,smooth):
    faces=[tuple(range(n)),tuple(range(len(verts)-n,len(verts)))]
    for k in range(0,len(verts)-n,n):
        for j in range(n):
            a=k+j;b=k+(j+1)%n
            faces.append((a,b,b+n,a+n))
    return mesh(name,verts,faces,mat,smooth)


def cut(name,points,r,mat):
    data=bpy.data.curves.new(name,'CURVE');data.dimensions='3D';data.bevel_depth=r
    data.bevel_resolution=2;data.use_fill_caps=True
    path=data.splines.new('POLY');path.points.add(len(points)-1)
    for p,co in zip(path.points,points):p.co=(*co,1)
    obj=bpy.data.objects.new(name,data);data.materials.append(mat);bpy.context.collection.objects.link(obj)


def box(name,loc,dimensions,mat,r=.035):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    ob=bpy.context.object;ob.name=name;ob.dimensions=dimensions
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    mod=ob.modifiers.new('Kantljus','BEVEL');mod.width=r;mod.segments=3
    ob.modifiers.new('Normaler','WEIGHTED_NORMAL');ob.data.materials.append(mat)
    return ob


def oval(name,loc,scale,mat,segments=28,rings=14):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments,ring_count=rings,location=loc)
    ob=bpy.context.object;ob.name=name;ob.scale=scale;ob.data.materials.append(mat)
    for f in ob.data.polygons:f.use_smooth=True
    return ob


def subtract(body, cutter):
    bpy.context.view_layer.objects.active=body
    mod=body.modifiers.new('Infällning','BOOLEAN')
    mod.operation='DIFFERENCE';mod.object=cutter
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter,do_unlink=True)


def wheelhouses(body,axles,r,track):
    # Recess the tyre into the bodywork; leave a real gap around the tread.
    for y in axles:
        for side in (-1,1):
            bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=r+.042,depth=.68,
                location=(side*track,y,r),rotation=(0,PI/2,0))
            subtract(body,bpy.context.object)


def wheel(side,y,r,width,x,cap,design):
    # Lathe profiles around the axle give the sidewall and hub different highlights.
    def lathe(name,profile,mat,n=40):
        v=[(side*(x+offset),y+rad*cos(j*2*PI/n),r+rad*sin(j*2*PI/n))
           for offset,rad in profile for j in range(n)]
        skin(name,v,n,mat,True)
    t=width/2
    lathe('Däcksida',[(-t,.67*r),(-t,.87*r),(-t*.70,.98*r),
          (-t*.47,r),(t*.48,r),(t*.84,.98*r),(t,.89*r),(t,.69*r)],rubber)
    lathe('Fälgkant',[(t-.02,.72*r),(t+.008,.755*r),(t+.022,.69*r)],graphite)
    if design=='disc':
        lathe('Slät aerokåpa',[(t+.022,.70*r),(t+.038,.65*r),(t+.050,.42*r),(t+.055,.06*r)],cap)
    else:
        n=6 if design=='truck' else 9
        for j in range(n):
            a=j*2*PI/n
            pts=[(side*(x+t+.030),y+k*r*cos(a+b),r+k*r*sin(a+b))
                 for k,b in [(.15,-.24),(.64,-.17),(.69,.10),(.29,.29)]]
            mesh('Turbinblad',pts,[(0,1,2,3)],cap)
        lathe('Nav',[(t+.01,.23*r),(t+.048,.19*r)],cap)


def wheels(axles,r,width,x,mat,design):
    for y in axles:
        for side in (-1,1):wheel(side,y,r,width,x,mat,design)


def belt(name,y,w,h,mat):
    cut(name,[(-w,y+.05,h-.035),(-.84*w,y,h),(0,y-.012,h+.009),(.84*w,y,h),(w,y+.05,h-.035)],.022,mat)


def sports(flying=False):
    body=loft('Skulpterad sportkaross',[(-2.27,.64,.27,.54),(-2.15,.88,.22,.59),
        (-1.70,.96,.20,.71),(-1.38,1.01,.22,.78),(-.68,.94,.18,.72),
        (.35,.92,.17,.72),(1.29,1.035,.21,.89),(1.78,1.00,.24,.84),(2.15,.92,.29,.80)],red)
    wheelhouses(body,[-1.38,1.35],.348,.99)
    box('Nedre luftintag',(0,-2.272,.348),(1.05,.035,.075),graphite,.034)
    loft('Frontsplitter',[(-2.30,.72,.21,.25),(-2.20,.91,.20,.27),(-1.85,.89,.21,.26)],graphite)
    for side in (-1,1):
        cut('Infälld strålkastare',[(side*.82,-1.69,.675),(side*.78,-1.97,.609),
            (side*.70,-2.14,.563),(side*.54,-2.16,.578)],.023,led)
        cut('Skulpterad tröskel',[(side*.98,-.91,.29),(side*.965,-.52,.24),
            (side*.953,.58,.25),(side*.999,.98,.46)],.041,graphite)
    if not flying:
        loft('Panoramatak',[(-.92,.74,.68,.73),(-.55,.76,.70,1.03),(-.13,.73,.71,1.19),
            (.45,.70,.72,1.205),(.86,.69,.74,1.13),(1.48,.68,.77,.84)],glass)
        for side in (-1,1):
            cut('Takbåge',[(side*.73,-.84,.74),(side*.66,-.49,1.02),
                (side*.57,-.1,1.15),(side*.57,.49,1.16),(side*.69,1.38,.83)],.025,red)
            oval('Spegel',(side*.92,-.38,.88),(.12,.095,.048),red)
    else:
        well=oval('Sittbrunnsurfräsning',(0,.09,.86),(.73,.81,.41),graphite)
        subtract(body,well)
        oval('Sittbrunnsgolv',(0,.09,.57),(.60,.66,.085),graphite)
        for side in (-1,1):
            oval('Stolens rygg',(side*.34,.37,.76),(.215,.15,.25),graphite)
        oval('Instrumentbräda',(0,-.50,.74),(.63,.13,.11),graphite)
        for side in (-1,1):
            oval('Pilotens ärm',(-.34+side*.16,.015,.887),(.07,.14,.10),pearl)
            oval('Handske',(-.34+side*.16,-.10,.88),(.063,.075,.061),graphite)
        loft('Vindruta',[(-.88,.74,.70,.73),(-.51,.71,.72,1.035),(-.46,.70,.75,1.04)],glass)
        for side in (-1,1):
            oval('Sittbrunnens nackstöd',(side*.35,.49,.87),(.19,.13,.22),graphite)
        oval('Pilotens dräkt',(-.34,.12,.87),(.197,.155,.235),pearl)
        oval('Hjälm',(-.34,.09,1.168),(.158,.157,.174),pearl)
        oval('Visir',(-.34,-.037,1.18),(.138,.054,.107),visor)
        for side in (-1,1):
            box('Motorfäste',(side*.93,.53,.35),(.44,.55,.13),graphite)
            oval('Sidomonterad flygmotor',(side*1.14,.58,.36),(.19,.65,.16),steel)
            oval('Jonmunstycke',(side*1.14,1.17,.36),(.143,.086,.117),ion)
    belt('Bakljus',2.153,.81,.72,tail)
    wheels([-1.38,1.35],.348,.22,.917,steel,'turbine')


def cybercab():
    body=loft('Guldfärgad tvådörrars fastback',[(-2.17,.61,.32,.61),(-2.09,.82,.26,.68),
        (-1.52,.91,.24,.78),(-.94,.925,.22,.82),(.22,.91,.22,.91),
        (1.34,.94,.24,.98),(1.88,.89,.28,.96),(2.12,.80,.35,.92)],gold)
    wheelhouses(body,[-1.36,1.34],.352,.92)
    box('Försänkt frontoptik',(0,-2.174,.615),(1.25,.025,.054),graphite,.022)
    box('Svart frontläpp',(0,-2.146,.334),(1.12,.073,.065),graphite,.029)
    loft('Sammanhängande glastak',[(-1.19,.77,.77,.80),(-.73,.79,.80,1.10),
        (-.23,.77,.83,1.35),(.19,.745,.86,1.405),(.66,.71,.88,1.38),
        (1.19,.66,.91,1.22),(1.86,.64,.92,.98)],glass)
    for side in (-1,1):
        cut('Guldfärgad taklist',[(side*.75,-1.12,.81),(side*.68,-.68,1.08),
            (side*.61,-.19,1.31),(side*.60,.23,1.37),(side*.58,.64,1.34),(side*.62,1.80,.98)],.028,gold)
        cut('Dörrens underkant',[(side*.922,-.92,.69),(side*.92,-.86,.42),
            (side*.915,-.65,.34),(side*.919,.76,.35),(side*.928,.93,.74)],.013,graphite)
    belt('Ljusband över nosen',-2.181,.72,.625,led)
    belt('Akterspegelns ljusband',2.121,.74,.84,tail)
    wheels([-1.36,1.34],.352,.198,.857,gold,'disc')


def cybertruck():
    # Flat folded panels continue the same shoulder line from nose to bed.
    sections=[(-2.82,.87,.40,.96,1.04),(-2.41,1.01,.35,1.01,1.15),
              (-.48,1.015,.34,1.16,1.85),(.03,1.015,.34,1.19,1.72),
              (1.06,1.02,.36,1.22,1.46),(2.75,.99,.42,1.19,1.23)]
    verts=[]
    for y,w,low,ledge,top in sections:
        verts.extend([(x,y,z) for x,z in [(-w*.93,low),(w*.93,low),(w,ledge),
            (.80*w,top),(-.80*w,top),(-w,ledge)]])
    body=skin('Vikt exoskelett',verts,6,steel,False)
    wheelhouses(body,[-1.77,1.72],.465,1.015)
    def roofz(y):
        for (a,wa,la,sa,ha),(b,wb,lb,sb,hb) in zip(sections,sections[1:]):
            if a<=y<=b:
                t=(y-a)/(b-a)
                return wa+(wb-wa)*t,sa+(sb-sa)*t,ha+(hb-ha)*t
    def top(name,y0,y1,mat):
        v=[]
        for y in (y0,y1):
            w,ledge,h=roofz(y);v.extend([(-.789*w,y,h+.008),(.789*w,y,h+.008)])
        mesh(name,v,[(0,1,3,2)],mat)
    top('Vindruta',-1.82,-.50,glass)
    for s in (-1,1):
        for a,b in [(-1.70,-.49),(-.47,.025),(.045,1.02)]:
            v=[]
            for y in (a,b):
                w,ledge,h=roofz(y)
                for k in (.13,.92):
                    v.append((s*(w*(1-.20*k)+.005),y,ledge+(h-ledge)*k))
            mesh('Sidoruta',v,[(0,1,3,2)],glass)
        for axle in (-1.77,1.72):
            cut('Kantigt skärmbreddarpaket',[(s*1.047,axle+dy,z) for dy,z in
                 [(-.59,.46),(-.48,.79),(-.26,.94),(.25,.94),(.48,.78),(.59,.46)]],.076,graphite)
        cut('Sidosteg',[(s*1.018,-1.12,.38),(s*1.018,1.09,.38)],.065,graphite)
    top('Infälld flakjalusi',1.09,2.69,graphite)
    for j in range(10):
        y=1.15+j*.15;w,_,h=roofz(y)
        cut('Jalusilamell',[(-w*.77,y,h+.014),(w*.77,y,h+.014)],.009,steel)
    box('Främre stötfångare',(0,-2.78,.53),(1.91,.17,.23),graphite)
    box('Ljuslist',(0,-2.828,.989),(1.73,.029,.045),led,.012)
    box('Bakljus',(0,2.755,1.16),(1.89,.028,.052),tail,.013)
    wheels([-1.77,1.72],.465,.28,.966,graphite,'truck')


def roadster_white(refined=False):
    # The shoulders crest above the centre of the bonnet and flare again over the rear axle.
    # Stations run nose to tail: longitudinal position, half-width, shoulder and deck height.
    stations=[(-2.32,.68,.49,.48),(-2.21,.86,.54,.52),(-1.92,.94,.65,.56),
              (-1.47,1.008,.78,.62),(-1.12,.98,.79,.68),(-.74,.94,.73,.72),
              (.05,.92,.72,.72),(.67,.96,.78,.73),(1.32,1.04,.89,.76),
              (1.76,1.01,.86,.78),(2.07,.945,.81,.76),(2.24,.86,.775,.74)]
    if refined:
        stations.extend([(-1.69,.99,.788,.584),(1.54,1.04,.91,.765)])
        stations.sort()
    verts=[]
    for y,w,shoulder,deck in stations:
        half=[(0,.18),(.84*w,.18),(.96*w,.28),(w,shoulder-.105),
              (.965*w,shoulder),(.79*w,shoulder+.018),(.53*w,deck+.022),(0,deck)]
        ring=half+[(-x,h) for x,h in reversed(half[1:-1])]
        verts.extend((x,y,h) for x,h in ring)
    body=skin('Vit skulpterad kaross',verts,len(ring),pearl,True)
    wheelhouses(body,[-1.42,1.40],.354,1.15)
    loft('Mörk splitter',[(-2.345,.68,.177,.212),(-2.23,.86,.167,.223),(-1.85,.89,.166,.231)],graphite)
    mesh('Frontens trapetsintag',[(-.64,-2.323,.25),(.64,-2.323,.25),
                                 (.49,-2.324,.37),(-.49,-2.324,.37)],[(0,1,2,3)],graphite)
    for side in (-1,1):
        # Blade lamps lie on the fender ridge and narrow towards the windscreen.
        blade=[(side*.57,-2.222,.545),(side*.73,-2.15,.577),
               (side*.84,-1.92,.667),(side*.88,-1.70,.721)]
        cut('Infattning',blade,.037,graphite)
        cut('Ljusblad',[(x,y-.012,z+.024) for x,y,z in blade],.017,led)
        mesh('Sidointag',[(side*.954,.39,.30),(side*.973,.77,.62),
                          (side*.979,.89,.66),(side*.982,.76,.32)],[(0,1,2,3)],graphite)
        cut('Karossveck',[(side*.94,-.95,.32),(side*.94,-.59,.257),
                          (side*.94,.34,.25),(side*.972,.78,.57)],.028,graphite)
    loft('Panoramaglas',[(-.99,.74,.675,.715),(-.76,.75,.70,.87),(-.37,.755,.71,1.075),
        (-.08,.72,.72,1.157),(.36,.70,.72,1.17),(.73,.68,.73,1.11),
        (1.08,.69,.74,.98),(1.56,.64,.76,.81)],glass)
    for side in (-1,1):
        cut('Vit taksarg',[(side*.74,-.92,.743),(side*.65,-.66,.91),
            (side*.62,-.36,1.04),(side*.59,-.09,1.117),(side*.57,.36,1.128),
            (side*.59,.73,1.07),(side*.615,1.15,.924),(side*.64,1.49,.807)],.027,pearl)
        oval('Kameraspegel',(side*.93,-.50,.833),(.105,.077,.034),graphite,18 if refined else 28,9 if refined else 14)
    box('Diffusor',(0,2.218,.286),(1.43,.074,.18),graphite,.055)
    belt('Bakre ljusbåge',2.245,.77,.687,tail)
    wheels([-1.42,1.40],.354,.228,.93,graphite,'turbine')


def semi():
    box('Batterichassi',(0,.17,.63),(2.09,6.64,.65),graphite,.15)
    body=loft('Strömlinjeformad dragbil',[(-3.59,.96,.50,1.60),(-3.45,1.15,.46,1.90),
        (-2.85,1.21,.48,2.26),(-1.92,1.23,.48,2.54),(-.64,1.24,.49,2.58),(.04,1.21,.55,2.47)],pearl)
    wheelhouses(body,[-2.14],.512,1.19)
    box('Luftintag med mörk ram',(0,-3.597,.74),(1.17,.052,.26),graphite,.082)
    for h in (.68,.76,.84):
        box('Lamell',(0,-3.631,h),(1.01,.021,.018),steel,.008)
    loft('Omslutande vindruta',[(-3.16,1.02,1.88,2.11),(-2.74,1.13,2.03,2.71),
        (-1.76,1.14,2.12,3.56),(-1.26,1.13,2.16,3.76),(-.56,1.12,2.22,3.81)],glass)
    loft('Vindavvisare',[(-1.86,.90,3.47,3.52),(-1.29,1.06,3.61,3.84),
        (-.58,1.13,3.61,3.94),(-.19,1.18,2.15,3.99),(.05,1.18,2.12,3.90)],pearl)
    bar=[(-.91,-3.558,1.405),(-.80,-3.595,1.418),(0,-3.605,1.42),
         (.80,-3.595,1.418),(.91,-3.558,1.405)]
    cut('Ljusbandets infattning',bar,.052,graphite)
    cut('Horisontellt frontljus',[(x,y-.040,z) for x,y,z in bar],.025,led)
    for side in (-1,1):
        cut('Vindrutestolpe',[(side*1.03,-2.94,2.18),(side*1.03,-2.56,2.70),
                              (side*.98,-1.69,3.54)],.044,pearl)
        box('Lucka bakre hyttsteg',(side*1.202,-.81,1.39),(.035,.76,.60),pearl,.016)
        box('Infällt handtag',(side*1.232,-.65,1.66),(.035,.16,.038),graphite,.014)
        box('Insteg',(side*1.12,-.90,.69),(.36,1.21,.16),steel)
        oval('Bakre tandemskärm',(side*1.01,2.20,.99),(.29,1.37,.27),pearl)
        cut('Kamerastam',[(side*1.10,-2.03,2.60),(side*1.32,-2.0,2.63)],.046,graphite)
    oval('Vändskiva',(0,2.20,1.12),(.66,.68,.115),graphite)
    wheels([-2.14,1.57,2.87],.512,.32,1.095,steel,'truck')


def export(name):
    directory=ROOT/'modeller';directory.mkdir(exist_ok=True)
    bpy.ops.object.select_all(action='SELECT')
    bpy.context.view_layer.objects.active=bpy.context.selected_objects[0]
    bpy.ops.object.convert(target='MESH')
    # One primitive per material; these library studies are static.
    groups={}
    for o in bpy.context.scene.objects:groups.setdefault(o.data.materials[0].name,[]).append(o)
    for mat,objects in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in objects:o.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        if len(objects)>1:bpy.ops.object.join()
        objects[0].name=mat
    bpy.ops.export_scene.gltf(filepath=str(directory/(name+'.glb')),export_format='GLB',export_animations=False)
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()


if __name__ == '__main__':
    for name,build in [('tesla-semi',semi),('tesla-roadster',sports),('tesla-roadster-vit',roadster_white),('flying-roadster',lambda:sports(True)),
                       ('tesla-cybertruck',cybertruck),('tesla-cybercab',cybercab)]:
        build()
        export(name)
