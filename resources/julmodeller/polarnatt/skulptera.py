"""Skapa Polarnatts sex fristående modeller med Blender i bakgrundsläge."""
import bpy
import math
import numpy as np
from pathlib import Path
from math import sin, cos, pi
from mathutils import Vector
OUT=Path(__file__).resolve().parent/'modeller'
OUT.mkdir(exist_ok=True)
if not bpy.app.background:
    raise RuntimeError("Kör i en separat Blender-process enligt README.")
def paint(name, hexcode, rough=.42, metal=0, glow=0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bs = m.node_tree.nodes.get("Principled BSDF")
    rgb = [int(hexcode[i:i+2], 16)/255 for i in (0, 2, 4)]
    color = tuple(((c+.055)/1.055)**2.4 if c>.04045 else c/12.92 for c in rgb)+(1,)
    for key, val in [('Base Color',color),('Metallic',metal),('Roughness',rough)]:
        bs.inputs[key].default_value=val
    if glow:
        bs.inputs['Emission Color'].default_value=color
        bs.inputs['Emission Strength'].default_value=glow
    return m

snow=paint('Pärlemorsnö','eef4ff',.56)
shade=paint('Snö i skugga','b6d2e1',.54)
fir=paint('Grankrans','285446',.71)
wood=paint('Valnöt','704639',.61)
gold=paint('Borstad mässing','e9ad57',.30,.55)
copper=paint('Koppar','97674f',.42,.48)
red=paint('Lingonlack','a62742',.25,.26)
lake=paint('Isblå emalj','337081',.27,.34)
sage=paint('Salviaputs','9da987',.76)
cream=paint('Mandelputs','e8bd95',.72)
blue=paint('Skymningsblå','485575',.62)
amber=paint('Honungsglas','ffbb56',.22,.06,.55)
ivory=paint('Varmt opalglas','ffe8b2',.28,.04,.65)
glass=paint('Midnattsglas','284959',.17,.32)
rubber=paint('Vintergummi','222833',.72)
velvet=paint('Bärnstenssammet','84354c',.81)

def painted_surface(material, palette, amplitude):
    """Bake tileable pigment into glTF-friendly UV colour rather than engine shaders."""
    size=256
    y,x=np.mgrid[:size,:size]*(2*pi/size)
    rng=np.random.default_rng(1924)
    wash=.45*np.sin(2*x+np.sin(y))+.30*np.cos(3*y+np.sin(2*x))+.16*np.sin(7*x-5*y)
    grain=rng.normal(0,.16,(size,size))
    rgb=np.array([int(palette[i:i+2],16)/255 for i in (0,2,4)])
    pixels=np.ones((size,size,4),dtype=np.float32)
    pixels[:,:,:3]=np.clip(rgb+(wash+grain)[:,:,None]*amplitude,0,1)
    image=bpy.data.images.new(material.name+' · pigment',size,size,alpha=False)
    image.pixels.foreach_set(pixels.ravel());image.pack()
    texture=material.node_tree.nodes.new('ShaderNodeTexImage');texture.image=image
    material.node_tree.links.new(texture.outputs['Color'],material.node_tree.nodes.get('Principled BSDF').inputs['Base Color'])

for mat,tint,amplitude in [(snow,'edf2fa',.035),(cream,'e8b997',.064),(sage,'a5ac86',.064),
                           (blue,'556282',.052),(wood,'714b3f',.055)]:
    painted_surface(mat,tint,amplitude)

def obj(name, geo, mat):
    o=bpy.data.objects.new(name,geo); bpy.context.collection.objects.link(o)
    geo.materials.append(mat)
    return o

def mesh(name,verts,faces,mat):
    geo=bpy.data.meshes.new(name);geo.from_pydata(verts,[],faces);geo.update()
    o=obj(name,geo,mat)
    # Planar projections in metres keep the pigment scale consistent across extensions.
    uv=geo.uv_layers.new(name='Pigment')
    for face in geo.polygons:
        axis=max(range(3),key=lambda i:abs(face.normal[i]))
        pair=[i for i in range(3) if i!=axis]
        for k in face.loop_indices:
            pt=geo.vertices[geo.loops[k].vertex_index].co
            uv.data[k].uv=(pt[pair[0]]*.43,pt[pair[1]]*.43)
        face.use_smooth=True
    return o

def orb(name,loc,radii,mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=14,location=loc)
    o=bpy.context.object;o.name=name;o.scale=radii;o.data.materials.append(mat)
    for p in o.data.polygons:p.use_smooth=True
    return o

def cord(name,points,r,mat,loop=False,linear=False):
    geo=bpy.data.curves.new(name,'CURVE');geo.dimensions='3D';geo.resolution_u=7
    geo.bevel_depth=r;geo.bevel_resolution=2;geo.use_fill_caps=True
    path=geo.splines.new('BEZIER');path.bezier_points.add(len(points)-1)
    for p,v in zip(path.bezier_points,points):
        p.co=v;p.handle_left_type=p.handle_right_type='AUTO'
    if linear:
        for p in path.bezier_points:p.handle_left_type=p.handle_right_type='VECTOR'
    path.use_cyclic_u=loop
    return obj(name,geo,mat)

def power(v,e):return math.copysign(abs(v)**e,v)

def shell(name, rings, mat, exponent=1, drift=0):
    # Closed smooth ring loft. Each station gives height, radii and centre offset.
    n=48;v=[]
    for j,(z,rx,ry,x,y) in enumerate(rings):
        for i in range(n):
            a=i*2*pi/n
            ripple=drift*(sin(5*a+.8)+.48*cos(9*a))*(1-j/(len(rings)-1))**2
            v.append((x+rx*power(cos(a),exponent),y+ry*power(sin(a),exponent),z+ripple))
    f=[tuple(reversed(range(n)))]
    for j in range(len(rings)-1):
        for i in range(n):
            k=j*n+i;l=j*n+(i+1)%n;f.append((k,l,l+n,k+n))
    f.append(tuple(range(len(v)-n,len(v))))
    return mesh(name,v,f,mat)

def port(x,y,z,w,h,angle=0,door=False):
    # Local XY outline in the vertical plane, positive depth points out of the wall.
    def P(u,d,v):return (x+u*cos(angle)+d*sin(angle),y+u*sin(angle)-d*cos(angle),z+v)
    shape=[(-w/2,0), (w/2,0),(w/2,h-w/2)]
    for i in range(1,17):
        a=pi*i/16;shape.append((w*cos(a)/2,h-w/2+w*sin(a)/2))
    vs=[P(u,d,v) for d in [0,.095] for u,v in shape];n=len(shape)
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    mesh('Välvd dörr' if door else 'Ljusfönster',vs,faces,red if door else amber)
    cord('Snidad karm',[P(u,.12,v) for u,v in shape],.066,wood,True)
    cord('Övre mässingsbåge',[P(u,.15,v) for u,v in shape[2:]],.027,gold)
    if door:
        orb('Handtag',P(w*.29,.18,h*.43),(.07,.065,.07),gold)
        wreath(P(0,.19,h*.67),angle,w*.24)
    else:
        cord('Spröjs',[P(0,.15,.03),P(0,.15,h-.04)],.035,wood)
        cord('Tvärpost',[P(-w*.49,.15,h*.53),P(w*.49,.15,h*.53)],.032,wood)
        orb('Snö på fönsterbleck',P(0,.13,0),(w*.58,.19,.09),snow).rotation_euler.z=angle

def wreath(center,a,r):
    x,y,z=center
    def p(t):return (x+cos(a)*r*cos(t),y+sin(a)*r*cos(t),z+r*sin(t))
    cord('Vinterkrans',[p(i*pi/6) for i in range(12)],r*.19,fir,True)
    for i in [1,4,5,8,10]:orb('Julbär',p(i*pi/6),(.047,.047,.047),red)

def star(x,y,z,r):
    vs=[(x,y-.10,z),(x,y+.10,z)]
    for i in range(10):
        a=pi/2+i*pi/5;rr=r*(.43 if i%2 else 1)
        vs.append((x+rr*cos(a),y,z+rr*sin(a)))
    faces=[f for i in range(10) for f in [(0,2+i,2+(i+1)%10),(1,2+(i+1)%10,2+i)]]
    return mesh('Hamrad julstjärna',vs,faces,gold)

def coachbody(name,stations,mat,e=.60):
    # Sculpt a longitudinal hull with independently shaped waist, shoulders and ends.
    n=40;v=[]
    for y,w,z,h in stations:
        for i in range(n):
            a=2*pi*i/n;v.append((w*power(cos(a),e),y,z+h*power(sin(a),e)))
    f=[tuple(range(n))]
    for j in range(len(stations)-1):
        for i in range(n):
            k=j*n+i;l=j*n+(i+1)%n;f.append((k,k+n,l+n,l))
    f.append(tuple(reversed(range(len(v)-n,len(v)))))
    return mesh(name,v,f,mat)

def save(name):
    for o in list(bpy.context.scene.objects):
        if o.type=='CURVE':
            bpy.context.view_layer.objects.active=o;o.select_set(True)
            bpy.ops.object.convert(target='MESH');o.select_set(False)
    bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB',export_yup=True,export_animations=False)
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()

steel=paint('Satinborstat stål','b6c5ce',.28,.69)
pearl=paint('Pärlvit lack','ece4d2',.24,.26)
teal=paint('Vintergrönt trä','39645f',.55)
brick=paint('Kanelrött tegel','a95c48',.68)
slate=paint('Blåsvart skiffer','39445b',.57)
signal=paint('Rubinglas','fb4a45',.24,.12,.55)

def block(name,loc,dimensions,mat,r=.04):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc)
    o=bpy.context.object;o.name=name;o.dimensions=dimensions
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    mod=o.modifiers.new('Mjuka gjutkanter','BEVEL');mod.width=min(r,min(dimensions)*.46);mod.segments=3
    o.modifiers.new('Ytnormaler','WEIGHTED_NORMAL');o.data.materials.append(mat)
    return o

def ring(name,loc,r,t,mat,axis='X'):
    bpy.ops.mesh.primitive_torus_add(major_segments=48,minor_segments=12,major_radius=r,minor_radius=t,location=loc,
        rotation=(0,pi/2,0) if axis=='X' else (pi/2,0,0))
    o=bpy.context.object;o.name=name;o.data.materials.append(mat)
    for f in o.data.polygons:f.use_smooth=True
    return o

def gable(cx,cy,w,d,eave,rise,wall):
    block('Putsad huskropp',(cx,cy,eave/2),(2*w,2*d,eave),wall,.17)
    def roofline(t):
        return rise*(1-abs(t)**.76)+.17*cos(t*pi*2)
    for name,width,depth,thick,offset,mat in [('Takstol',w,d,eave,0,wall),('Takfot',w+.28,d+.31,.18,.12,wood),
                                                ('Vindslipad snö',w+.36,d+.37,.18,.29,snow)]:
        v=[];f=[];n=24;rows=8
        for bottom in [False,True]:
            for j in range(rows+1):
                y=j/rows*2-1
                for i in range(n+1):
                    t=i/n*2-1
                    z=eave+roofline(t)+.09*sin(y*pi*.9+t*2)+offset
                    if bottom:z=eave-.11 if name=='Takstol' else z-thick
                    v.append((cx+t*width+.12*(1-abs(t)),cy+y*depth,z))
        layer=(rows+1)*(n+1)
        for j in range(rows):
            for i in range(n):
                a=j*(n+1)+i;q=(a,a+1,a+n+2,a+n+1)
                f.extend([q,tuple(layer+k for k in reversed(q))])
        edge=list(range(n+1))+[j*(n+1)+n for j in range(1,rows+1)]+list(range(layer-2,layer-n-2,-1))+[j*(n+1) for j in reversed(range(1,rows))]
        for i,a in enumerate(edge):
            b=edge[(i+1)%len(edge)];f.append((a,a+layer,b+layer,b))
        mesh(name,v,f,mat)

def side_lights(w,d,z):
    for side in [-1,1]:
        points=[(side*w,-d+j*d/4,z-.16*abs(sin(j*pi/4))) for j in range(9)]
        cord('Bunden granrislängd',points,.065,fir)
        for i,(x,y,h) in enumerate(points):
            orb('Honungslykta',(x,y,h-.10),(.076,.076,.11),ivory if i%2 else amber)

def inn():
    gable(0,0,2.85,2.55,3.0,2.6,teal)
    port(0,-2.56,.05,1.12,2.22,door=True)
    for x in [-1.64,1.64]:
        port(x,-2.56,.71,1.08,1.56)
        block('Blomlåda',(x,-2.70,.65),(1.23,.34,.19),wood)
        orb('Vintergrönt',(x,-2.75,.78),(.63,.19,.13),fir)
    port(.10,-2.59,3.35,.90,1.42)
    block('Balkonggolv',(.10,-2.85,3.18),(2.42,.77,.17),wood)
    for i in range(9):
        x=-1.02+.28*i
        cord('Svarvad balkongdocka',[(x,-3.16,3.24),(x,-3.15,3.65),(x,-3.16,3.9)],.046,cream)
    block('Snö på räcket',(.1,-3.16,3.93),(2.46,.15,.12),snow)
    for y in [-1.3,1.15]:port(2.86,y,.76,1.13,1.6,pi/2)
    block('Murstock',(-1.66,1.14,4.47),(.67,.76,2.8),brick,.11)
    block('Skorstenskrage',(-1.66,1.14,5.82),(.87,.94,.22),snow)
    cord('Skyltens smidesarm',[(2.31,-2.55,2.34),(2.32,-2.83,2.42),(2.32,-3.17,2.56),(2.32,-3.30,2.47)],.038,copper)
    cord('Skyltögla',[(2.32,-3.16,2.5),(2.32,-3.16,2.29)],.022,gold)
    orb('Värdshusets skylt',(2.32,-3.16,2.05),(.31,.058,.29),blue)
    star(2.32,-3.23,2.06,.19)
    side_lights(2.94,2.55,2.93)
    star(.11,-2.92,5.51,.28)

def mill():
    gable(-.55,.20,2.25,2.03,2.56,1.73,cream)
    gable(1.72,.56,1.20,1.50,2.00,1.19,brick)
    for x in [-2.64,1.48]:
        block('Knuttimmer',(x,-1.84,1.3),(.16,.16,2.52),wood)
    cord('Snedsträva',[(-2.59,-1.93,1.95),(-2.00,-1.93,2.52)],.074,wood)
    port(-.82,-1.84,.04,.97,1.84,door=True)
    for x in [-2.03,.54]:port(x,-1.84,.70,.72,1.05)
    port(1.75,-.95,.63,.90,1.06)
    # The two wooden rims, axle, radial spokes and broad paddles form an undershot wheel.
    x,y,z=2.94,.30,1.57
    for xx in [x,x+.50]:ring('Kvarnhjulsring',(xx,y,z),1.35,.104,wood)
    orb('Nav',(x+.25,y,z),(.45,.24,.24),copper)
    for i in range(12):
        a=2*pi*i/12
        yy=y+1.34*cos(a);zz=z+1.34*sin(a)
        cord('Eker',[(x+.51,y,z),(x+.51,yy,zz)],.074,wood)
        o=block('Skovel',(x+.25,yy,zz),(.69,.30,.11),wood);o.rotation_euler.x=a+pi/2
        if sin(a)>.35:orb('Snö på skovel',(x+.25,yy,zz+.109),(.40,.18,.10),snow)
    side_lights(1.78,1.45,2.52)
    ring('Mjölnarens drev',(-.45,-1.89,3.07),.34,.074,copper,'Y')
    star(-.45,-1.92,3.07,.22)

def conservatory():
    shell('Stensockel',[(0,3.03,2.07,0,0),(.16,3.12,2.14,0,0),(.48,3.01,2.03,0,0)],wood,.64)
    # A translucent-looking opal dome with structural ribs and coloured clerestory glazing.
    profile=[(.42,3,2.03),(.64,3.03,2.05),(2.12,3,2.03),(2.37,2.96,2.0),(2.83,2.77,1.92),(3.36,2.17,1.59),(3.88,1.16,.96),(4.04,.55,.51)]
    shell('Opalvalv',[(z,x,y,0,0) for z,x,y in profile],glass,.79)
    for i in range(20):
        a=2*pi*i/20
        pts=[(1.012*x*power(cos(a),.79),1.012*y*power(sin(a),.79),z) for z,x,y in profile]
        cord('Kopparbåge',pts,.043,copper)
        if i%2==0:cord('Snöstrimma',[(x*1.008,y*1.008,z+.045) for x,y,z in pts[-4:]],.081,snow)
        if i%2:
            x=3.035*power(cos(a),.79);y=2.07*power(sin(a),.79)
            angle=math.atan2(x/9.0,-y/4.1)
            # Leave the bay at the doorway open.
            if y> -1.85 or abs(x)>1:port(x,y,.77,.55,1.10,angle)
    for z,rx,ry in [(.58,3.04,2.07),(2.24,3.00,2.06)]:
        cord('Gesims',[(rx*power(cos(i*pi/20),.79),ry*power(sin(i*pi/20),.79),z) for i in range(40)],.082,gold,True)
    shell('Lanternin',[(3.91,.69,.60,0,0),(4.12,.54,.49,0,0),(4.62,.40,.37,0,0),(4.81,.05,.05,0,0)],amber)
    orb('Lanternintak',(0,0,4.64),(.62,.56,.20),snow);star(0,0,5.02,.27)
    port(0,-2.10,.12,1.18,2.05,door=True)
    for k in range(2):orb('Entrétrappa',(0,-2.43+k*.22,.12+k*.1),(.91-k*.08,.43,.145),shade if k==0 else snow)

def tyre(x,y,r,metal=steel):
    side=1 if x>0 else -1
    ring('Däcksida',(x,y,r),r*.79,r*.21,rubber)
    orb('Fälgbotten',(x,y,r),(.15,r*.68,r*.68),rubber)
    ring('Fälgkant',(x+side*.115,y,r),r*.65,.023,metal)
    for j in range(5):
        a=2*pi*j/5
        cord('Svept eker',[(x+side*.16,y,r),(x+side*.14,y+r*.39*cos(a),r+r*.39*sin(a)),
            (x+side*.115,y+r*.63*cos(a+.22),r+r*.63*sin(a+.22))],r*.065,metal)
    orb('Navkåpa',(x+side*.16,y,r),(.042,r*.18,r*.18),metal)

def badge(y,z,r):
    cord('T · krön',[(-r,y,z),(0,y-.012,z+r*.15),(r,y,z)],r*.09,steel)
    mesh('T · stam',[(-r*.72,y,z-r*.12),(r*.72,y,z-r*.12),(0,y-.008,z-r*.30),(0,y,z-r*1.17)],[(0,2,1),(0,3,2)],steel)

def roadster():
    coachbody('Körsbärsröd kompositkaross',[(-1.98,.36,.46,.16),(-1.81,.75,.51,.24),(-1.42,.87,.56,.32),
        (-1.00,.86,.54,.29),(-.26,.77,.49,.25),(.49,.84,.51,.26),(1.07,.91,.56,.33),(1.63,.85,.55,.27),(1.91,.60,.55,.22)],red,.66)
    orb('Öppen sittbrunn',(0,.20,.76),(.65,.69,.08),rubber)
    for side in [-1,1]:
        orb('Sportsäte',(side*.32,.47,.90),(.245,.15,.29),velvet)
        orb('Nackstöd',(side*.32,.57,1.14),(.15,.10,.14),rubber)
        cord('Störtbåge',[(side*.52,.77,.79),(side*.43,.77,1.15),(side*.23,.77,1.15),(side*.16,.77,.80)],.042,steel)
        orb('Mandelformad lins',(side*.65,-1.60,.74),(.14,.27,.065),ivory)
        for y in [-1.19,1.17]:tyre(side*.81,y,.325)
        for off in [.43,.64]:orb('Runt bakljus',(side*off,1.83,.63),(.093,.077,.088),signal)
        cord('Sidointag',[(side*.83,.44,.63),(side*.89,.78,.68),(side*.88,.80,.43)],.029,rubber)
    v=[];f=[]
    for k in range(15):
        t=k/7-1;v.extend([(t*.70,-.73+.19*t*t,.75),(t*.60,-.28+.09*t*t,1.22-.052*t*t)])
        if k:f.append((2*k-2,2*k,2*k+1,2*k-1))
    mesh('Välvd vindruta',v,f,glass)
    cord('Rutbåge',[v[0]]+v[1::2]+[v[-2]],.028,rubber)
    orb('Infälld frontöppning',(0,-1.965,.40),(.31,.049,.074),rubber)
    cord('Kolfiberläpp',[(-.70,-1.78,.30),(-.41,-1.96,.28),(0,-2.01,.28),(.41,-1.96,.28),(.70,-1.78,.30)],.034,rubber)
    badge(-1.98,.55,.105)

def cyber():
    # Planar stainless facets with an apex above the front seats and descending vault sails.
    stations=[(-2.82,.91,.96,1.03),(-1.68,1.01,1.26,1.33),(-.29,1.02,1.30,1.84),
        (.60,1.02,1.31,1.65),(1.81,1.0,1.27,1.42),(2.79,.96,1.20,1.26)]
    v=[]
    for y,w,belt,top in stations:
        rw=w-.32*(top-belt)
        v.extend([(-w*.94,y,.43),(-w,y,belt),(-rw,y,top),(rw,y,top),(w,y,belt),(w*.94,y,.43)])
    faces=[tuple(range(6))]
    for j in range(len(stations)-1):
        for k in range(6):
            a=6*j+k;b=6*j+(k+1)%6;faces.append((a,b,b+6,a+6))
    faces.append(tuple(reversed(range(len(v)-6,len(v)))))
    o=mesh('Gängat stålskal',v,faces,steel)
    # Recalculate outward normals for the closed polygonal shell.
    bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.normals_make_consistent(inside=False);bpy.ops.object.mode_set(mode='OBJECT')
    for poly in o.data.polygons:poly.use_smooth=False
    mesh('Kilvindruta',[(-.94,-1.65,1.35),(.94,-1.65,1.35),(.81,-.29,1.851),(-.81,-.29,1.851)],[(0,1,2,3)],glass)
    for side in [-1,1]:
        pts=[(side*1.013,-1.50,1.331),(side*.876,-.29,1.79),(side*.928,.58,1.60),(side*1.022,.59,1.34)]
        mesh('Sidoruta',pts,[(0,1,2,3) if side>0 else (3,2,1,0)],glass)
        cord('B-stolpe',[(side*1.023,-.18,1.335),(side*.887,-.18,1.78)],.027,rubber)
        for y in [-1.59,1.70]:
            tyre(side*.99,y,.455)
            pts=[(side*1.07,y+dy,z) for dy,z in [(-.66,.43),(-.52,.83),(-.28,1.01),(.28,1.01),(.52,.83),(.66,.43)]]
            cord('Kantigt skärmbreddarpaket',pts,.083,rubber,linear=True)
        block('Tröskelskydd',(side*1.01,.03,.46),(.13,1.93,.13),rubber)
    for k in range(14):
        y=.74+k*.146;z=1.65-(y-.60)*.18
        o=block('Lamell över flak',(0,y,z+.016),(1.72,.13,.035),slate,.012);o.rotation_euler.x=-.18
    block('LED-ramp',(0,-2.825,.99),(1.84,.049,.055),ivory)
    block('Bakljusramp',(0,2.80,1.21),(1.85,.053,.061),signal)
    block('Stötfångare',(0,-2.80,.49),(1.93,.17,.22),rubber)
    # Survey equipment mounted over the closed vault.
    for x in [-.57,.57]:block('Instrumenträls',(x,1.50,1.55),(.07,1.36,.08),rubber).rotation_euler.x=-.18
    block('Mätkassett',(0,1.50,1.64),(1.38,.81,.25),lake,.09)
    orb('Norrskenssensorns kupol',(0,1.49,1.81),(.32,.30,.24),glass)

def semi():
    block('Ram',(0,.69,.70),(1.45,5.25,.25),rubber)
    stations=[(-3.06,.61,1.06,.39),(-2.87,.97,1.13,.57),(-2.58,1.12,1.31,.81),
        (-2.38,1.17,1.41,.91),(-1.69,1.24,1.72,1.27),(-.87,1.24,1.95,1.53),(-.32,1.20,2.02,1.59)]
    # Glazing is part of the loft itself, so reflections flow across the curved corners.
    profiles=[]
    for first,last in zip(stations,stations[1:]):
        for k in range(6):
            t=k/6
            profiles.append(tuple(v*(1-t)+w*t for v,w in zip(first,last)))
    profiles.append(stations[-1])
    v=[];faces=[];panes=[]
    n=64
    for y,w,z,h in profiles:
        for i in range(n):
            a=2*pi*i/n;v.append((w*power(cos(a),.41),y,z+h*power(sin(a),.41)))
    for j in range(len(profiles)-1):
        y=(profiles[j][0]+profiles[j+1][0])/2
        for i in range(n):
            a=(i+.5)*2*pi/n
            k=j*n+i;l=j*n+(i+1)%n
            faces.append((k,k+n,l+n,l))
            front=-2.60<y<-1.35 and .035<sin(a)
            side=-1.35<=y<-.62 and .025<sin(a)<.58
            panes.append(front or side)
    faces.extend([tuple(range(n)),tuple(reversed(range(len(v)-n,len(v))))])
    cab=mesh('Panoramahytt med sammanhängande glasband',v,faces,pearl)
    cab.data.materials.append(glass)
    for face,isglass in zip(cab.data.polygons,panes):face.material_index=int(isglass)
    for side in [-1,1]:
        for y in [-2.01,1.04,2.28]:tyre(side*1.08,y,.51)
        cord('Spegelarm',[(side*1.15,-1.76,2.1),(side*1.44,-1.92,2.14)],.047,rubber)
        orb('Sidospegel',(side*1.43,-1.93,2.27),(.096,.115,.31),rubber)
        cord('Ljusblad',[(side*.67,-3.02,1.29),(side*.86,-2.96,1.33),(side*.96,-2.82,1.15)],.043,ivory)
        block('Batterikåpa',(side*.92,-.18,.76),(.49,1.67,.57),lake,.12)
        block('Insteg',(side*1.20,-1.14,.68),(.21,.75,.10),steel)
        for y in [1.04,2.28]:
            pts=[(side*1.08,y+.64*cos(i*pi/10),.52+.63*sin(i*pi/10)) for i in range(11)]
            cord('Stänkskärm',pts,.098,slate)
    orb('Vändskiva',(0,1.64,1.15),(.66,.63,.11),rubber)
    block('Kopplingsspår',(0,2.05,1.25),(.13,.40,.04),steel)
    block('Bakbalk',(0,2.96,.60),(2.17,.16,.22),rubber)
    for x in [-.86,.86]:block('Baklykta',(x,3.05,.62),(.32,.05,.12),signal)
    badge(-3.069,1.23,.16)
    wreath((0,-3.08,.98),0,.21)

bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
for builder,name in [(inn,'midnattsvardshuset'),(mill,'kanelkvarnen'),(conservatory,'frostorangeriet'),
                     (roadster,'tesla-roadster-julrod'),(cyber,'tesla-cybertruck-polarmatare'),(semi,'tesla-semi-vinterdragaren')]:
    builder();save(name)
