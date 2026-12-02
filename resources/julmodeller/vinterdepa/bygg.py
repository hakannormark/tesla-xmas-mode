"""Blender 4.3: three optional metre-scale assets. -Y faces the street."""
import sys
from pathlib import Path
from math import sin, cos, pi
import bpy
from mathutils import Vector

ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT.parent/'omloppsbanan'))
from modellera import material, mesh, box as rounded_box, subtract, loft, wheels, wheelhouses, cut, oval, graphite, pearl, steel, glass, led, red, tail

fir=material('Grönlack','235347',.22,.47)
snow=material('Snow','eaf2ff',0,.86)
warm=material('WindowGlow','ffbe66',0,.36,2)
amber=material('Frostat bärnstensglas','d79b59',.10,.47,.35)
stone=material('Granit','646876',.05,.82)
wood=material('Oljad ek','76513d',.02,.66)


def box(name,loc,dimensions,mat,r=.035):
    obj=rounded_box(name,loc,dimensions,mat,r)
    if min(dimensions)<.25:obj.modifiers[0].segments=1
    return obj


def door_panel(name,lower,upper,mat):
    # The long axis of every leaf stays parallel to the car, including at the hinge.
    verts=[(x,y,h+dz) for dz in (-.034,.034) for x,h in (lower,upper) for y in (.04,1.26)]
    mesh(name,verts,[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)],mat)


def beam(name,a,b,width,depth,mat):
    a,b=Vector(a),Vector(b)
    obj=box(name,(a+b)/2,(width,depth,(b-a).length),mat,.023)
    obj.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler()
    return obj


def bake_parts():
    bpy.ops.object.select_all(action='SELECT')
    bpy.context.view_layer.objects.active=bpy.context.selected_objects[0]
    bpy.ops.object.convert(target='MESH')
    groups={}
    for o in bpy.context.selected_objects:groups.setdefault(o.data.materials[0].name,[]).append(o)
    result=[]
    for mat,objects in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in objects:o.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        if len(objects)>1:bpy.ops.object.join()
        ob=objects[0];ob.name=mat
        result.append(ob)
    return result


def charger():
    # A recessed red ring leaves a genuine opening through the white pedestal.
    outer=[(-.36,.34),(.36,.34),(.36,1.66),(.28,1.78),(-.28,1.78),(-.36,1.66)]
    inner=[(-.20,.71),(.19,.71),(.19,1.49),(.13,1.58),(-.14,1.58),(-.20,1.49)]
    def ring(name,front,back,inside,outside,mat):
        v=[(x,y,h) for y in (front,back) for loop in (outside,inside) for x,h in loop]
        n=len(inside);f=[]
        for i in range(n):
            j=(i+1)%n
            for quad in [(i,j,n+j,n+i),(2*n+i,3*n+i,3*n+j,2*n+j),(i,2*n+i,2*n+j,j),(n+i,n+j,3*n+j,3*n+i)]:f.append(quad)
        mesh(name,v,f,mat)
    rim=[(x*1.28,(h-1.14)*1.21+1.14) for x,h in inner]
    ring('Porslinsskal',-.13,.13,rim,outer,pearl)
    ring('Röd laddbåge',-.14,.13,inner,rim,red)
    box('Sockel',(0,0,.18),(.74,.37,.36),stone)
    cut('Laddkabel',[(.31,-.15,1.46),(.43,-.18,.88),(.42,-.19,.44),(.33,-.20,.41),(.31,-.17,.82)],.023,graphite)
    pieces=bake_parts()
    holder=bpy.data.objects.new('Tre laddplatser',None);bpy.context.collection.objects.link(holder)
    for ob in pieces:
        ob.parent=holder
        for offset in (-4.2,4.2):
            copy=ob.copy();copy.data=ob.data
            bpy.context.collection.objects.link(copy);copy.parent=holder;copy.location.x+=offset
    return set(bpy.context.scene.objects)


def station():
    arches=charger()
    box('Stationshus',(0,3.52,1.46),(5.4,2.50,2.92),wood,.14)
    for x in (-1.63,1.60):
        box('Karm',(x,2.25,1.62),(1.72,.12,1.40),fir)
        box('Ljusfönster',(x,2.17,1.62),(1.49,.08,1.21),warm)
        box('Mittpost',(x,2.11,1.62),(.075,.08,1.25),fir)
    box('Dörr',(0,2.23,1.09),(.99,.16,2.18),fir)
    box('Dörrglas',(0,2.12,1.55),(.71,.09,.91),amber)
    box('Snöhuv',(0,3.52,3.00),(5.8,2.90,.32),snow,.15)
    for x in (-4.8,4.8):
        box('Takstöd',(x,1.1,1.62),(.20,.20,3.24),fir)
        for side in (-1,1):
            beam('Konsol',(x,1.1,2.57),(x,1.1+side*.88,3.34),.14,.14,fir)
    box('Skärmtak',(0,.82,3.41),(11.3,4.45,.29),fir,.13)
    box('Snötäcke',(0,.82,3.58),(11.4,4.56,.19),snow,.09)
    box('Varm taklist',(0,-1.37,3.38),(10.96,.07,.07),warm)
    # Merge the stationary structure only. Preserve linked charger meshes for GPU instancing.
    fixed=[o for o in bpy.context.scene.objects if o not in arches]
    bpy.ops.object.select_all(action='DESELECT')
    for o in fixed:o.select_set(True)
    bpy.context.view_layer.objects.active=fixed[0]
    bpy.ops.object.convert(target='MESH')
    for mat in {o.data.materials[0] for o in fixed}:
        group=[o for o in fixed if o.data.materials[0]==mat]
        bpy.ops.object.select_all(action='DESELECT')
        for o in group:o.select_set(True)
        bpy.context.view_layer.objects.active=group[0];bpy.ops.object.join()
        fixed=[o for o in fixed if o not in group]


def greenhouse():
    box('Stenfot',(0,0,.21),(3.86,6.32,.42),stone,.08)
    profile=[(-1.85,.36),(1.85,.36),(1.85,2.29),(0,3.38),(-1.85,2.29)]
    verts=[(x,y,z) for y in (-3.10,3.10) for x,z in profile]
    mesh('Opaka frostade rutor',verts,[(4,3,2,1,0),(5,6,7,8,9)]+[(i,(i+1)%5,(i+1)%5+5,i+5) for i in range(5)],amber)
    # Two-tone planted beds, visible as soft colour silhouettes through the frosted panels.
    shadow=material('Växtskugga i frostglas','ab996c',.06,.54,.11)
    for side in (-1,1):
        edge=[(side*1.854,-3.08,.46),(side*1.854,3.08,.46)]
        for j in range(43):
            y=3.08-6.16*j/42
            h=.86+.19*cos(j*1.45)+.11*sin(j*2.52)
            edge.append((side*1.854,y,h))
        mesh('Vintergrön plantering',edge,[tuple(range(len(edge)))],shadow)
    for j in range(7):
        y=-3.13+j*6.26/6
        for side in (-1,1):
            x=side*1.88
            beam('Stolpe',(x,y,.34),(x,y,2.31),.075,.075,fir)
            beam('Takbåge',(x,y,2.31),(0,y,3.42),.095,.095,fir)
            if j in (0,6):
                beam('Gavelspröjs',(side*.97,y,.41),(side*.97,y,2.82),.065,.07,fir)
    for side in (-1,1):
        for h in (.48,1.23,2.29):
            box('Långspröjs',(side*1.884,0,h),(.084,6.30,.078),fir)
        bank=box('Snösträng',(side*1.67,0,2.47),(.53,6.42,.09),snow)
        bank.rotation_euler.y=side*.53
    box('Snö över nock',(0,0,3.42),(.19,6.45,.13),snow)
    box('Entré',(0,-3.15,1.13),(.96,.10,1.95),fir)
    box('Fönster i dörr',(0,-3.21,1.45),(.71,.04,.99),amber)
    bake_parts()


def service_x():
    shell=loft('Femmeters crossover',[(-2.51,.73,.32,.78),(-2.31,.92,.28,.87),(-1.49,1.0,.29,1.02),(-.73,.99,.27,1.10),(.62,.99,.27,1.12),(1.62,1.0,.29,1.14),(2.47,.86,.37,1.11)],pearl)
    wheelhouses(shell,[-1.49,1.48],.39,1.02)
    aperture=box('Öppningsverktyg',(.86,.64,1.20),(.85,1.19,1.10),graphite,.055)
    subtract(shell,aperture)
    box('Nedre luftintag',(0,-2.515,.47),(1.04,.05,.097),graphite)
    wheels([-1.49,1.48],.39,.23,.927,graphite,'turbine')
    loft('Välvd vindruta',[(-1.40,.79,.96,1.02),(-.90,.81,1.04,1.39),(-.32,.79,1.08,1.66),(.03,.78,1.07,1.71)],glass)
    loft('Fast bakruta',[(1.28,.72,1.08,1.59),(1.78,.74,1.10,1.43),(2.31,.73,1.07,1.14)],glass)
    box('Takrygg',(0,.66,1.63),(.82,1.43,.14),pearl,.065)
    # Open rear doorway on the +X side; the dark inset and seat read below the raised door.
    box('Tröskel och insteg',(.974,.65,.56),(.085,1.16,.33),graphite)
    box('Dörröppning',(.445,.65,.87),(.055,1.15,.45),graphite)
    box('Baksäte',(.59,.91,.98),(.37,.32,.55),graphite,.14)
    box('Vänster bakre sidoruta',(-.76,.66,1.36),(.079,1.30,.55),glass,.035)
    beam('Bakre dörrpost',(.85,1.30,1.06),(.62,1.27,1.62),.095,.11,pearl)
    beam('Främre dörrpost',(.91,.03,1.05),(.58,.02,1.68),.086,.12,pearl)
    door_panel('Inre dörrblad',(.36,1.68),(.84,2.28),pearl)
    door_panel('Lyft sidoruta',(.84,2.28),(1.44,2.47),glass)
    door_panel('Yttre dörrblad',(1.44,2.47),(1.91,2.40),pearl)
    for y in (.04,1.26):
        beam('Fönsterlist',(.84,y,2.28),(1.44,y,2.47),.064,.063,pearl)
    for side in (-1,1):
        cut('Lamphus',[(side*.50,-2.497,.774),(side*.71,-2.40,.815),(side*.86,-2.16,.863)],.038,graphite)
        cut('Framljus',[(side*.48,-2.46,.795),(side*.74,-2.37,.838),(side*.87,-2.16,.873)],.026,led)
        cut('Servicerand',[(side*.99,-.92,.56),(side*.994,-.46,.62),(side*.997,-.07,.72)],.047,red)
    cut('Bakljus',[(-.78,2.472,.96),(0,2.476,.99),(.78,2.472,.96)],.026,tail)
    bake_parts()


for name,build in [('vinterstation',station),('vintervaxthus',greenhouse),('model-x-service',service_x)]:
    build()
    bpy.ops.export_scene.gltf(filepath=str(ROOT/'modeller'/(name+'.glb')),export_format='GLB',export_gpu_instances=True,export_animations=False)
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
