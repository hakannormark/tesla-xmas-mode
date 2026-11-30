"""Bygg Adventshamns fem GLB-resurser med Blender i bakgrundsläge."""
import bpy
import math
import numpy as np
from pathlib import Path
from math import sin, cos, pi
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
fir=paint('Grankrans','285446',.71)
wood=paint('Valnöt','704639',.61)
gold=paint('Borstad mässing','e9ad57',.30,.55)
copper=paint('Koppar','97674f',.42,.48)
red=paint('Lingonlack','a62742',.25,.26)
sage=paint('Salviaputs','9da987',.76)
cream=paint('Mandelputs','e8bd95',.72)
blue=paint('Skymningsblå','485575',.62)
amber=paint('Honungsglas','ffbb56',.22,.06,.55)
ivory=paint('Varmt opalglas','ffe8b2',.28,.04,.65)
glass=paint('Midnattsglas','284959',.17,.32)
rubber=paint('Vintergummi','222833',.72)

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


def lettering(name,words,loc,size,mat):
    data=bpy.data.curves.new(name,'FONT');data.body=words;data.size=size
    data.align_x='CENTER';data.align_y='CENTER';data.extrude=size*.018;data.bevel_depth=size*.005
    o=obj(name,data,mat);o.location=loc;o.rotation_euler.x=pi/2
    bpy.ops.object.select_all(action='DESELECT')
    o.select_set(True);bpy.context.view_layer.objects.active=o
    bpy.ops.object.convert(target='MESH')

def windowbox(x,y,z):
    block('Låda i oljad ek',(x,y,z),(1.19,.33,.24),wood)
    orb('Granris',(x,y-.045,z+.13),(.62,.19,.15),fir)
    for dx in [-.32,.12,.24]:
        orb('Lingon',(x+dx,y-.20,z+.18),(.065,.059,.063),red)

def chimney(x,y,bottom,top):
    shell('Murad skorsten',[(bottom,.34,.37,x,y),(top-.26,.32,.35,x+.09,y),
          (top-.20,.42,.44,x+.09,y),(top,.40,.42,x+.09,y)],brick,.34)
    orb('Snökrage',(x+.09,y,top),(.45,.45,.11),snow)
    orb('Mynning',(x+.09,y,top+.10),(.21,.23,.035),rubber)

def clock(x,y,z,r):
    orb('Förgylld klockkrans',(x,y,z),(r,.12,r),gold)
    orb('Opaltavla',(x,y-.095,z),(r*.86,.06,r*.86),ivory)
    for i in range(12):
        a=pi*i/6
        dot=block('Timstreck',(x+r*.71*sin(a),y-.15,z+r*.71*cos(a)),(.040,.030,.10),wood,.008)
        dot.rotation_euler.y=a
    for a,k in [(-1.05,.49),(.87,.67)]:
        cord('Visare',[(x,y-.17,z),(x+r*k*sin(a),y-.18,z+r*k*cos(a))],.027,wood)

def clockhouse():
    gable(0,0,2.35,1.94,2.69,1.61,cream)
    port(-.92,-1.96,.05,1.0,2.04,door=True);port(.75,-1.96,.81,.97,1.38)
    windowbox(.75,-2.12,.73)
    x,y=1.92,-1.02
    shell('Urmakeriets hörntorn',[(0,.91,.87,x,y),(.26,.98,.95,x,y),(3.70,.85,.84,x,y),
          (4.11,.97,.93,x,y),(4.47,.97,.93,x,y)],teal,.53)
    clock(x,y-.93,3.85,.47)
    crown=[(4.48,1.15),(4.68,1.17),(4.96,.68),(5.36,.62),(5.72,.32),(5.98,.09)]
    shell('Löktak',[(z,r,r,x,y) for z,r in crown],copper,.83)
    shell('Snö över tornhuven',[(z+.12,r*.99,r*.99,x,y) for z,r in crown],snow,.83,.085)
    star(x,y,6.31,.29)
    port(x,y-.89,.89,.68,1.32)
    for yy in [.23,1.25]:port(2.36,yy,.74,.70,1.28,pi/2)
    chimney(-1.24,.76,3.14,4.59)

def bookshop():
    gable(-.76,.12,1.93,1.75,3.19,2.08,red)
    gable(1.67,.32,1.05,1.51,2.47,1.32,sage)
    port(1.66,-1.20,.06,.86,1.92,door=True)
    for x in [-1.63,-.18]:
        block('Djup skyltfönsternisch',(x,-1.73,1.45),(1.31,.26,1.67),wood,.11)
        block('Upplyst skyltfönster',(x,-1.89,1.45),(1.13,.045,1.46),amber,.075)
        for i,h in enumerate([.33,.42,.28,.38,.32]):
            block('Bokrygg',(x-.42+i*.19,-1.94,.77+h/2),(.15,.07,h),[blue,teal,red][i%3],.018).rotation_euler.y=.075*cos(i)
        block('Skyltfönstrets överljus',(x,-1.93,1.88),(1.14,.05,.039),gold)
    block('Bokhandelns fris',(-.88,-1.74,2.60),(3.15,.20,.42),teal)
    lettering('Gyllene bokstäver','JULBÖCKER',(-.88,-1.85,2.61),.29,ivory)
    port(-.76,-1.65,3.26,.83,1.09)
    chimney(-1.6,.84,3.78,5.22)
    for yy in [-.45,.84]:port(2.73,yy,.83,.77,1.16,pi/2)
    cord('Girland',[(-2.48,-1.86,2.43),(-1.66,-1.88,2.25),(-.87,-1.86,2.43),(-.07,-1.88,2.25),(.66,-1.86,2.43)],.074,fir)

def tidehouse():
    # Reversed boat hull: elliptical transverse frames taper into raised stem posts.
    block('Sjöbod på granitfot',(0,0,1.23),(4.12,5.45,2.46),teal,.14)
    def hull(name,offset,material):
        verts=[];faces=[];nx=20;ny=24
        for layer in range(2):
            for j in range(ny+1):
                u=j/ny*2-1
                for i in range(nx+1):
                    a=pi*i/nx
                    verts.append(((2.35+offset)*cos(a)*(1-.11*abs(u)**6),u*(3.01+offset),
                        2.50+1.77*sin(a)**.86+.46*u**4+offset-layer*.14))
        stride=(nx+1)*(ny+1)
        for j in range(ny):
            for i in range(nx):
                k=j*(nx+1)+i;q=(k,k+nx+1,k+nx+2,k+1)
                faces.extend([q,tuple(v+stride for v in reversed(q))])
        edge=list(range(nx+1))+[j*(nx+1)+nx for j in range(1,ny+1)]+list(range(stride-2,stride-nx-2,-1))+[j*(nx+1) for j in reversed(range(1,ny))]
        for i,a in enumerate(edge):
            b=edge[(i+1)%len(edge)];faces.append((a,a+stride,b+stride,b))
        mesh(name,verts,faces,material)
    hull('Välvt båttak',0,wood);hull('Vindformad snömantel',.13,snow)
    for end in [-1,1]:
        y=end*2.73
        u=y/3.01
        crown=[(2.35*cos(pi*i/24)*(1-.11*abs(u)**6),y,
                2.50+1.77*sin(pi*i/24)**.86+.46*u**4-.11) for i in range(25)]
        verts=crown+[(x,y,2.40) for x,y,z in crown]
        faces=[(i,i+1,i+26,i+25) for i in range(24)]
        mesh('Bågformad gavel',verts,faces if end<0 else [f[::-1] for f in faces],teal)
        cord('Böjd stävlist',[(x,y+.03*end,z) for x,y,z in crown],.058,copper)
    port(0,-2.86,.04,1.06,2.05,door=True)
    for x in [-1.28,1.28]:port(x,-2.77,.72,.78,1.18)
    orb('Hyttventil',(0,-2.77,3.12),(.47,.057,.47),amber);ring('Ventilring',(0,-2.81,3.12),.43,.051,gold,'Y')
    for y in [-1.31,.64]:port(2.07,y,.78,.94,1.34,pi/2)
    chimney(-1.34,1.16,3.18,4.68)
    for x in [-1.97,1.97]:
        cord('Förtöjningspåle',[(x,-2.92,0),(x,-2.94,1.15)],.12,wood)
        orb('Snöhätta',(x,-2.94,1.15),(.16,.16,.11),snow)

def pilot():
    gable(0,.15,2.39,1.87,2.68,1.32,blue)
    port(.36,-1.74,.045,.95,1.97,door=True)
    for x in [-1.24,1.52]:port(x,-1.74,.77,.73,1.31)
    x,y=-1.95,.85
    shell('Lotsens koniska fyrtorn',[(0,.98,.98,x,y),(.36,1.05,1.05,x,y),
          (1.58,.90,.90,x,y),(4.85,.64,.64,x,y),(5.07,.70,.70,x,y)],cream)
    for z,r in [(2.32,.86),(3.79,.745)]:
        shell('Rött sjömärke',[(z,r,r,x,y),(z+.46,r-.027,r-.027,x,y)],red)
    shell('Galleri',[(5.01,.71,.71,x,y),(5.14,1.01,1.01,x,y),(5.26,1.01,1.01,x,y)],wood)
    shell('Fyrlykta',[(5.25,.58,.58,x,y),(6.13,.58,.58,x,y)],amber)
    for i in range(12):
        a=i*pi/6
        cord('Räckesståndare',[(x+.92*cos(a),y+.92*sin(a),z) for z in [5.22,5.66]],.031,gold)
        if i%2==0:cord('Lyktstolpe',[(x+.59*cos(a),y+.59*sin(a),z) for z in [5.27,6.15]],.047,copper)
    cord('Handledare',[(x+.92*cos(i*pi/12),y+.92*sin(i*pi/12),5.66) for i in range(24)],.043,gold,True)
    shell('Snötäckt kupol',[(6.12,.81,.81,x,y),(6.26,.83,.83,x,y),(6.57,.56,.56,x,y),(6.75,.08,.08,x,y)],snow)
    star(x,y,7,.24)
    for yy in [-.77,.63]:port(2.40,yy,.83,.79,1.23,pi/2)
    wreath((1.01,-1.77,2.20),0,.22)

def gigafactory():
    block('Produktionshall',(0,0,4.04),(62,24,8.08),pearl,.32)
    block('Vintertak',(0,0,8.14),(62.46,24.4,.41),snow,.19)
    block('Sockel',(0,0,.46),(62.18,24.12,.92),slate,.1)
    for side in [-1,1]:
        y=side*12.07
        block('Långsmalt fönsterband',(0,y,5.88),(61.3,.14,1.75),glass,.12)
        for i in range(25):
            x=-30+i*2.5
            block('Fasadfog',(x,y,3.03),(.062,.09,4.15),steel,.01)
            block('Fönsterspröjs',(x,y+side*.09,5.88),(.085,.095,1.78),steel,.01)
        block('Röd taklinje',(0,y,7.78),(62,.18,.14),signal,.025)
    # A tall curved glazed lobby interrupts the long production facade.
    x,y=-13,-11.6
    for level,rx,ry in [(0.18,8.10,4.48),(8.78,8.26,4.61)]:
        shell('Atriets bjälklag',[(level,rx,ry,x,y),(level+.26,rx,ry,x,y)],slate,.70)
    shell('Atriets glas',[(.39,7.99,4.39,x,y),(8.8,7.99,4.39,x,y)],glass,.70)
    for i in range(17):
        a=pi+i*pi/16;xx=x+8.05*power(cos(a),.70);yy=y+4.45*power(sin(a),.70)
        cord('Fasadpelare',[(xx,yy,.40),(xx,yy,8.80)],.076,steel)
    for z in [3.40,6.39]:
        cord('Våningsband',[(x+8.06*power(cos(pi+i*pi/24),.70),y+4.47*power(sin(pi+i*pi/24),.70),z) for i in range(25)],.077,steel)
    shell('Snö på atriet',[(9.03,8.27,4.63,x,y),(9.20,8.25,4.60,x,y),(9.29,7.97,4.34,x,y)],snow,.70)
    for dx in [-1.10,1.10]:
        block('Entréblad',(x+dx,-16.12,1.46),(2.03,.16,2.86),steel)
        block('Dörrglas',(x+dx,-16.23,1.58),(1.82,.07,2.40),glass)
    block('Entrétak',(x,-16.42,3.22),(6.2,2.03,.23),snow,.10)
    lettering('Fasadskylt','T E S L A',(7,-12.19,7.0),1.58,red)
    for k in range(4):
        dx=.75+6.45*k
        block('Lastport',(dx,-12.15,2.37),(4.58,.34,4.5),slate,.15)
        for j in range(6):
            block('Rullportslamell',(dx,-12.38,.65+j*.63),(4.14,.14,.57),steel,.045)
        block('Snötak vid lastkaj',(dx,-12.71,4.72),(5.13,1.83,.22),snow)
        for sign in [-1,1]:
            cord('Påkörningsskydd',[(dx+sign*2.41,-13.08,.14),(dx+sign*2.41,-13.08,1.22)],.118,gold)
    for side in [-1,1]:
        xx=side*31.05
        block('Gavelns glasband',(xx,0,5.88),(.15,23.82,1.75),glass)
        for yy in range(-11,12,2):
            block('Gavelpost',(xx+side*.11,yy,5.88),(.10,.09,1.76),steel,.02)
        block('Röd gavelgesims',(xx,0,7.78),(.19,23.96,.14),signal)
    # A raised north-light monitor breaks the roofline over the assembly floor.
    for k in range(4):
        dx=-22+k*12
        block('Lanterninens sarg',(dx,8.65,8.81),(8.43,2.93,.89),pearl)
        block('Lanterninens norrglas',(dx,7.16,8.94),(7.99,.13,.62),glass)
        cap=block('Snö på lanternin',(dx,8.60,9.30),(8.66,3.12,.20),snow)
        cap.rotation_euler.x=-.088
    for i in range(6):
        dx=-24+i*9.1
        for j in range(3):
            dy=-7.6+j*5.7
            block('Solpanelsram',(dx,dy,8.58),(7.85,4.10,.29),steel)
            block('Solcellsglas',(dx,dy,8.75),(7.66,3.91,.085),glass)
            for k in range(1,5):
                block('Cellrad',(dx-3.86+k*1.54,dy,8.80),(.048,3.87,.035),steel,.01)
    wreath((x,-16.12,5.05),0,1.12)
    for i in range(9):
        a=pi*i/8
        orb('Ljus i entrékransen',(x+1.11*cos(a),-16.38,5.05+1.11*sin(a)),(.106,.106,.11),ivory)

if __name__ == '__main__':
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
    for builder,name in [(clockhouse,'urmakarvillan'),(bookshop,'julbokhandeln'),(tidehouse,'skepparstugan'),
                         (pilot,'lotshuset'),(gigafactory,'tesla-gigafactory-advent')]:
        builder();save(name)
