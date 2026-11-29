"""Blender: blender -b --factory-startup -P skulptera.py. Rebuild the six standalone glTF models."""
import bpy
import math
import numpy as np
from pathlib import Path
from mathutils import Vector
from math import sin, cos, pi

OUT = Path(__file__).resolve().parent / "modeller"
OUT.mkdir(exist_ok=True)
if not bpy.app.background:
    raise RuntimeError("Kör skriptet i en separat Blender-process enligt README.")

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

def house(style):
    w,d,h,color,exp=[(2.9,2.12,2.9,cream,.52),(2.0,1.85,4.55,blue,.92),(2.75,2.0,2.85,sage,.62)][style]
    shell('Skräddad huskropp',[(0,w*.93,d*.95,0,0),(.22,w,d,0,0),(.60,w*.99,d,0,0),
        (h*.83,w*.96,d*.96,.04,.04),(h,w,d,.06,0)],color,exp)
    shell('Naturstenssockel',[(0,w*.94,d*.98,0,0),(.14,w*1.02,d*1.01,0,0),(.31,w,d*.99,0,0)],wood,exp)
    # The three crowns have different silhouettes: broad bonnet, leaning spire and scalloped mushroom.
    profiles=[
      [(0,1.12,0),(.17,1.17,0),(.48,1.04,.04),(1.0,.88,.09),(1.72,.77,.15),(2.05,.61,.18),(2.18,.06,.22)],
      [(0,1.21,0),(.19,1.24,0),(.52,1.03,.07),(1.27,.68,.23),(2.22,.40,.50),(3.08,.18,.80),(3.58,.018,.98)],
      [(0,1.10,0),(.15,1.21,.03),(.46,1.20,.06),(1.10,1.04,.24),(1.64,.69,.35),(1.96,.29,.42),(2.03,.025,.44)]]
    profile=profiles[style]
    shell('Takfot',[(h+zz,w*rr,d*rr,sx,0) for zz,rr,sx in profile],copper,exp,.075)
    shell('Skulpterad snömössa',[(h+zz+.15,w*rr*1.016,d*rr*1.02,sx,0) for zz,rr,sx in profile],snow,exp,.18)
    roof=profile[-1];star(roof[2],0,h+roof[0]+.44,.37)
    port(0,-d*.99,.09,1.0,2.04,door=True)
    for side in [-1,1]:
        x=w*.59*side
        # Place the window against the curved shell, facing its surface normal.
        a=side*(.48 if style==1 else .23)
        fy=-d*(1-abs(x/w)**(2/exp))**(exp/2)
        port(x,fy-.035,.82,.81,1.38,a)
        port(side*w*.99,0,1.0,1.01,1.55,side*pi/2)
    if style==1:
        port(0,-d*.94,2.76,1.05,1.35)
        for side in [-1,1]:port(side*w*.96,0,2.91,.78,1.11,side*pi/2)
    elif style==0:
        aw=[(-1.11,-d-.11,2.29),(-.79,-d-.47,2.48),(0,-d-.65,2.69),(.79,-d-.47,2.48),(1.11,-d-.11,2.29)]
        cord('Bageriets baldakin',aw,.22,red);cord('Snölist',[(x,y,z+.13) for x,y,z in aw],.14,snow)
        for side in [-1,1]:cord('Smideskonsol',[(side*.86,-d,1.65),(side*.91,-d-.41,1.98),(side*.91,-d-.42,2.38)],.055,gold)
    else:
        for side in [-1,1]:
            cord('Rotformad takstötta',[(side*1.10,-d,.12),(side*.95,-d-.15,.42),(side*.91,-d-.17,1.77),(side*1.15,-d,2.55)],.12,wood)
    if style==1:
        # An observatory gallery encircles the tower, following its elliptical wall.
        for z,r,mat in [(2.39,.10,wood),(2.49,.07,snow),(2.91,.038,gold)]:
            cord('Stjärnskådarens galleri',[(2.21*cos(i*pi/10),2.06*sin(i*pi/10),z) for i in range(20)],r,mat,True)
        for i in range(22):
            a=2*pi*i/22
            cord('Svarvad docka',[(2.21*cos(a),2.06*sin(a),z) for z in [2.47,2.90]],.037,copper)
        for i in range(5):
            a=i*2*pi/5
            cord('Kopparfals',[(sx+w*rr*1.023*cos(a+.11*j),d*rr*1.026*sin(a+.11*j),h+zz+.19)
                for j,(zz,rr,sx) in enumerate(profile[1:])],.040,gold)
    else:
        # The side oven and round garden room break up the main roofline at street level.
        ax=(1 if style==0 else -1)*w*.97; ay=-.29; ar=1.11 if style==0 else 1.32
        shell('Bakugn' if style==0 else 'Trädgårdsrum',[(.03,ar,1.18,ax,ay),(.30,ar*1.06,1.22,ax,ay),
            (1.72,ar,1.13,ax,ay),(2.02,ar*.97,1.11,ax,ay)],cream if style==0 else wood,.71)
        shell('Snölast på utbyggnad',[(1.98,ar*1.16,1.34,ax,ay),(2.16,ar*1.18,1.36,ax,ay),
            (2.58,ar*.85,1.00,ax+.1,ay),(2.91,ar*.28,.38,ax+.12,ay)],snow,.72,.11)
        port(ax,ay-1.16,.62,.89,.99)
        cx=ax+.17;cy=ay+.27
        shell('Murstock',[(2.55,.32,.33,cx,cy),(3.13,.33,.32,cx+.08,cy),
            (3.82,.26,.27,cx+.19,cy),(3.90,.36,.37,cx+.19,cy),(4.04,.35,.35,cx+.19,cy)],wood,.49)
        orb('Snökrage',(cx+.19,cy,4.03),(.39,.38,.105),snow)
        orb('Sotad mynning',(cx+.19,cy,4.138),(.21,.20,.018),rubber)
        # A dormer sits into the snowy slope, with a moulded hood and a honey-glass oculus.
        ox=(-1 if style==0 else 1)*.81;oy=-d*.83;oz=h+.77
        orb('Takkupans kind',(ox,oy,oz),(.69,.62,.82),color)
        orb('Kupans snöhuva',(ox,oy-.04,oz+.49),(.81,.75,.41),snow)
        orb('Oculus',(ox,oy-.59,oz),(.39,.095,.43),amber)
        cord('Oculusinfattning',[(ox+.41*cos(i*pi/8),oy-.64,oz+.44*sin(i*pi/8)) for i in range(16)],.048,copper,True)
        cord('Mittspröjs',[(ox,oy-.69,oz-.40),(ox,oy-.69,oz+.40)],.031,wood)
    # Hanging greenery connects the eave lamps into scalloped swags.
    garland=[]
    for i in range(80):
        a=i*2*pi/80;rr=profile[0][1]
        garland.append((w*rr*power(cos(a),exp),d*rr*power(sin(a),exp),h-.045-.135*(1-cos(10*a))))
    cord('Vintergirland',garland,.070,fir,True)
    for i in range(25):
        t=2*pi*i/25;rr=profile[0][1]
        x=w*rr*power(cos(t),exp);y=d*rr*power(sin(t),exp)
        orb('Lyktpärla',(x,y,h-.05+.05*sin(5*t)),(.076,.076,.115),ivory if i%4 else amber)
    for j in range(2):
        orb('Snöklätt trappsteg',(0,-d-.41+j*.29,.07+j*.1),(.83-j*.10,.39,.15),shade if j==0 else snow)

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

def wheel(x,y,r):
    z=r
    for name,R,r2,off,mat in [('Däck',r*.78,r*.22,0,rubber),('Fälgring',r*.60,r*.055,.12,gold)]:
        bpy.ops.mesh.primitive_torus_add(major_segments=36,minor_segments=12,major_radius=R,minor_radius=r2,location=(x+off*(1 if x>0 else -1),y,z),rotation=(0,pi/2,0))
        o=bpy.context.object;o.name=name;o.data.materials.append(mat)
        for f in o.data.polygons:f.use_smooth=True
    orb('Hjulsida',(x,y,z),(.12,r*.59,r*.59),lake)
    orb('Navkapsel',(x+(.13 if x>0 else -.13),y,z),(.065,r*.26,r*.26),gold)

def sleigh():
    coachbody('Lackerat slädskrov',[(-2.08,.06,1.25,.10),(-1.89,.51,1.09,.25),(-1.43,.88,.96,.30),(-.72,1.02,.91,.32),(.29,1.0,.92,.36),(1.13,.83,1.03,.44),(1.63,.42,1.24,.36),(1.82,.04,1.43,.12)],red)
    # Deep walnut passenger well and a rolled velvet coaming over the painted belly.
    orb('Nedsänkt sittbrunn',(0,-.16,1.24),(.81,1.22,.11),wood)
    cord('Sittbrunnssarg',[(.83*cos(i*pi/12),-.16+1.23*sin(i*pi/12),1.30+.045*sin(i*pi/12))
        for i in range(24)],.052,gold,True)
    for sign in [-1,1]:
        x=sign*.75
        cord('Uppsvängd mede',[(x,-1.87,.89),(x,-2.12,.92),(x,-2.31,.63),(x,-2.11,.31),(x,-1.43,.17),(x,.45,.14),(x,1.53,.2),(x,1.88,.40)],.073,gold)
        for y in [-.92,1.0]:cord('Fjädrande stag',[(x,y-.20,.19),(x,y,.39),(x,y+.07,.67)],.066,copper)
        pts=[(sign*.34,-1.97,1.37),(sign*.73,-1.68,1.34),(sign*.96,-.84,1.22),(sign*1.02,.02,1.27),(sign*.89,.76,1.49),(sign*.68,1.21,1.80),(sign*.45,1.45,1.62)]
        cord('Guldkant',pts,.057,gold)
        cord('Akanthusranka',[(sign*.96,-1.32,1.01),(sign*1.015,-.91,.84),
            (sign*1.027,-.39,.82),(sign*1.02,.01,1.04),(sign*.99,.31,1.13),
            (sign*1.01,.44,1.01),(sign*1.021,.29,.96)],.030,gold)
    orb('Knappad sits',(0,.36,1.34),(.82,.60,.16),velvet)
    orb('Hög rygg',(0,.88,1.59),(.79,.21,.49),velvet)
    for x in [-.43,0,.43]:orb('Mässingsknapp',(x,.68,1.64),(.043,.035,.043),gold)
    star(0,-1.93,1.52,.24)

def automobile(van):
    w=1.02 if van else .94
    color=lake if van else red
    stations=[(-2.55,.14,.71,.12),(-2.44,.66,.73,.29),(-2.14,.90,.78,.38),(-1.40,w,.82,.43),(-.42,w,.85,.40),(.62,w,.87,.41),(1.60,w*.98,.86,.40),(2.20,w*.89,.85,.33),(2.38,.58,.83,.23),(2.42,.06,.84,.055)]
    coachbody('Pressad kaross',stations,color,.61)
    cab=[(-1.36,.58,1.19,.07),(-1.14,.78,1.33,.24),(-.63,.85,1.53,.42),(-.05,.87,1.59,.48),(.47,.85,1.56,.44),(.93,.78,1.39,.29),(1.25,.63,1.22,.10)]
    coachbody('Kupéram',cab,color,.63)
    def pane(stations,angles):
        rows=[]
        for y,ww,zz,hh in stations:
            rows.append([((ww+.014)*power(cos(a),.63),y,zz+(hh+.013)*power(sin(a),.63)) for a in angles])
        cols=len(angles)
        faces=[(j*cols+i,(j+1)*cols+i,(j+1)*cols+i+1,j*cols+i+1)
              for j in range(len(rows)-1) for i in range(cols-1)]
        mesh('Välvt säkerhetsglas',[pt for row in rows for pt in row],faces,glass)
        perimeter=rows[0]+[row[-1] for row in rows[1:]]+rows[-1][-2::-1]+[row[0] for row in rows[-2:0:-1]]
        cord('Rutlist',perimeter,.012,copper,True,linear=True)
    # A broad front screen and separate door glass sit proud of the coachwork.
    pane(cab[0:3], [pi*(.10+k*.80/14) for k in range(15)])
    for side in [-1,1]:
        angles=[-.15+k*.92/8 for k in range(9)]
        if side<0:angles=[pi-a for a in reversed(angles)]
        pane(cab[2:4],angles)
        if not van:pane(cab[3:6],angles)
        # Follow the actual section at the sill so the panel seam hugs the body.
        def flank(y,z):
            for first,last in zip(stations,stations[1:]):
                if first[0]<=y<=last[0]:
                    t=(y-first[0])/(last[0]-first[0])
                    ww,zz,hh=[first[i]*(1-t)+last[i]*t for i in [1,2,3]]
                    x=ww*max(0,1-abs((z-zz)/hh)**(2/.61))**(.61/2)
                    return (side*(x+.004),y,z)
        seam=[(-.69,1.12),(-.67,.89),(-.62,.71),(-.51,.66),(-.28,.65),
              (.02,.65),(.22,.69),(.26,.80),(.26,1.08)]
        cord('Dörrfog',[flank(y,z) for y,z in seam],.009,wood)
        orb('Infällt handtag',flank(.14,1.09),(.022,.096,.028),gold)
        cord('Spegelfot',[(side*.84,-.89,1.30),(side*1.01,-.86,1.38)],.027,copper)
        orb('Backspegel',(side*1.03,-.85,1.41),(.085,.139,.082),color)
    for side in [-1,1]:
        cord('Huvpressning',[(side*.34,-2.35,1.01),(side*.42,-2.04,1.15),(side*.47,-1.48,1.23)],.019,copper)
    for k in range(5):
        z=.68+k*.055
        cord('Nosens ribba',[(-.39,-2.434,z),(0,-2.552,z+.018),(.39,-2.434,z)],.015,gold)

    if van:
        coachbody('Strömlinjeformat postskåp',[(-.32,.77,1.65,.41),(-.03,.94,1.68,.75),(.29,1.00,1.69,.84),(1.39,1.00,1.69,.83),(1.90,.93,1.63,.74),(2.18,.71,1.54,.60),(2.25,.24,1.52,.38)],lake,.45)
        for sign in [-1,1]:
            cord('Guldlinje',[(sign*.89,.03,1.39),(sign*1.01,.57,1.40),(sign*1.01,1.31,1.46),(sign*.94,1.87,1.62)],.028,gold)
            orb('Postmedaljong',(sign*1.01,.87,1.93),(.043,.39,.34),gold)
            orb('Emaljinlägg',(sign*1.05,.87,1.93),(.021,.32,.27),cream)
            pts=[(sign*1.08,.64,2.01),(sign*1.08,.87,1.89),(sign*1.08,1.10,2.01)]
            cord('Brevets sigill',pts,.025,red)
    else:
        coachbody('Flytande tak',[(-.74,.18,1.90,.025),(-.48,.66,1.96,.055),(0,.74,2.03,.07),(.40,.68,1.99,.06),(.75,.24,1.85,.04)],red)
        for sign in [-1,1]:
            cord('Fönsterbåge',[(sign*.77,-1.11,1.32),(sign*.69,-.52,1.88),(sign*.70,.03,2.0),(sign*.69,.53,1.84),(sign*.77,1.02,1.35)],.033,gold)
    for sign in [-1,1]:
        for y in [-1.52,1.43]:
            wheel(sign*w,y,.47)
            arch=[(sign*w*.99,y+.60*cos(t*pi/10),.48+.60*sin(t*pi/10)) for t in range(11)]
            cord('Välvd stänkskärm',arch,.093,color)
        orb('Strålkastarkåpa',(sign*.70,-2.26,.98),(.24,.27,.17),gold)
        orb('Ljuslins',(sign*.70,-2.46,.99),(.197,.092,.129),ivory)
        orb('Bakljus',(sign*.66,2.23,.94),(.14,.11,.09),red)
    cord('Stötfångare',[(-.86,-2.18,.53),(-.70,-2.49,.55),(0,-2.56,.58),(.70,-2.49,.55),(.86,-2.18,.53)],.055,copper)

def save(name):
    for o in list(bpy.context.scene.objects):
        if o.type=='CURVE':
            bpy.context.view_layer.objects.active=o;o.select_set(True)
            bpy.ops.object.convert(target='MESH');o.select_set(False)
    bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB',export_yup=True,export_animations=False)
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()

bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
for n,name in enumerate(['mandelbageriet','stjarnvaktarens-torn','mossglantan']):
    house(n);save(name)
sleigh();save('vinternatts-slade')
automobile(True);save('julpostens-stromlinje')
automobile(False);save('polarskenskupe')
