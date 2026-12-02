"""Build irregular residential footprints from the winter kit. Run in Blender 4.3."""
from pathlib import Path
import math
import sys
import bpy
from mathutils import Vector

sys.path.insert(0,str(Path(__file__).resolve().parent))
from montering import asset, export_building, offset, place, render_preview

# CCW outlines. The lower wing replaces a stretch of the front (south) wall.
VILLAS=[
    dict(name='lingonflygeln',style='nordic_timber',main=(-7,7,-2,5),
         wing=[(-7,-2),(-7,-7),(-1,-7),(-1,-2)],door=3,
         ridge='y',rise=2.8,camera=(.88,-1.62,.76)),
    dict(name='stjarnudden',style='snowdrop_jugend',main=(-7,7,-2,5),
         wing=[(-4,-2),(-4,-4.5),(-1,-7),(3,-7),(5,-4),(5,-2)],door=0,
         ridge='x',rise=2.45,camera=(-.92,-1.70,.92)),
    dict(name='tallbacken',style='alpine_frame',main=(-6,6,-1,6),
         wing=[(-3,-1),(-3,-4),(.5,-4),(.5,-7),(6,-7),(6,-1)],door=2,
         ridge='y',rise=2.95,camera=(-.95,-1.65,.91)),
    dict(name='paronlunden',style='stone_townhouse',main=(-5,5,-1,5),
         wing=[(-5,-1),(-5,-4),(0,-5),(2,-3),(2,-1)],door=1,
         ridge='x',rise=2.1,camera=(.84,-1.62,.82)),
    dict(name='vinterkajen',style='canal_brick',main=(-5,5,-2,4),
         wing=[(-1,-2),(-1,-5),(3,-6),(5,-4),(5,-2)],door=0,
         ridge='y',rise=2.45,camera=(-.92,-1.62,.86)),
    dict(name='granbacken',style='nordic_timber',main=(-5,5,-1,5),
         wing=[(-4,-1),(-4,-4),(-2,-6),(1,-6),(1,-1)],door=2,
         ridge='x',rise=2.7,camera=(-.96,-1.65,.84)),
]


def polygon(points):
    # Fuse endpoints when a wing aligns with one side of the main house.
    vertices=[]
    for p in points:
        v=Vector(p)
        if not vertices or (v-vertices[-1]).length>.0001:vertices.append(v)
    if (vertices[0]-vertices[-1]).length<.0001:vertices.pop()
    return vertices


def face(name,vertices,faces,mat):
    data=bpy.data.meshes.new(name)
    data.from_pydata(vertices,[],faces);data.update()
    obj=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(obj)
    data.materials.append(bpy.data.materials[mat])


def roof_skin(label,ring,zfun,drifts=False):
    outline=[(*p,zfun(p)) for p in ring]
    n=len(ring)
    verts=outline+[(x,y,h+.15) for x,y,h in outline]
    face(label,verts,[tuple(reversed(range(n)))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)],'WoodTrim')
    if drifts:
        lip=[]
        for i,p in enumerate(ring):
            edge=ring[(i+1)%n]-p
            out=Vector((edge.y,-edge.x)).normalized()
            for fraction,overhang,drop in [(0,.028,.02),(.34,.064,.067),(.69,.038,.034)]:
                q=p+edge*fraction
                lip.append((*(q+out*overhang),zfun(q)+.15-drop))
        faces=[]
        for i in range(n):
            j=(i+1)%n
            faces.append((i,n+3*i,n+3*i+1,n+3*i+2,n+3*j,j))
        face('Snötäcke',verts[n:]+lip,[tuple(range(n))]+faces,'Snow')
    else:
        face('Snötäcke',verts[n:],[tuple(range(n))],'Snow')


def residential_wall(cache,style,a,b,h,door=False,balcony=False):
    edge=b-a
    angle=math.atan2(edge.y,edge.x)
    count=max(1,round(edge.length/3.65))
    for j in range(count):
        p=a+edge*((j+.5)/count)
        width=edge.length/count
        if door and j==count//2:name='ground_entrance_4m'
        elif balcony and j==count//2:name='upper_balcony_4m'
        elif width<3:name='filler_upper_2m' if h else 'filler_ground_2m'
        else:name='upper_window_4m' if h else 'ground_window_4m'
        place(cache,style,name,p,h,angle,width/(2 if name.endswith('2m') else 4))


def build(spec,refined=False,exporter=export_building):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    name,style=spec['name'],spec['style']
    x0,x1,y0,y1=spec['main']
    wing=polygon(spec['wing'])
    base=polygon([(x0,y0),*spec['wing'],(x1,y0),(x1,y1),(x0,y1)])
    main=polygon([(x0,y0),(x1,y0),(x1,y1),(x0,y1)])
    cache={}
    door_a,door_b=wing[spec['door']%len(wing)],wing[(spec['door']+1)%len(wing)]
    # An L-shaped house has its front door in the sheltered return beside the wing.
    if name=='lingonflygeln':door_a,door_b=wing[-1],main[1]
    for ring,h in [(base,0),(main,3.2)]:
        for i,a in enumerate(ring):
            b=ring[(i+1)%len(ring)]
            residential_wall(cache,style,a,b,h,door=a==door_a and b==door_b and h==0,
                             balcony=h>0 and i==(1 if name=='lingonflygeln' else 3))
            # The wing may extend a straight side wall. Only use quoins at a turn.
            if abs((a-ring[i-1]).cross(b-a))>.001:
                place(cache,style,'corner_upper' if h else 'corner_ground',a,h)
    # Wing roof rises to a flashing line against the main block, below upstairs glazing.
    wing_eaves=offset(wing,-.28)
    for p in wing_eaves:p.y=min(p.y,y0+.018)
    depth=y0-min(p.y for p in wing)
    def wing_height(p):return 3.25+.39*(p.y-y0+depth)/depth
    if refined:
        # Keep the timber fascia straight. Use saved attic-window triangles for the snow lip.
        roof_skin('Flygeltak',wing_eaves,wing_height,drifts=True)
    else:
        roof_skin('Flygeltak',wing_eaves,wing_height)
    axis=0 if spec['ridge']=='y' else 1
    other=1-axis
    lo,hi=(x0,x1) if axis==0 else (y0,y1)
    ends=(y0,y1) if axis==0 else (x0,x1)
    center=(lo+hi)/2
    rise=spec['rise']
    def coord(across,along):
        return Vector((across,along) if axis==0 else (along,across))
    def height(p):
        return 6.40+rise*(1-abs(p[axis]-center)/((hi-lo)/2))
    for left,right in [(lo-.34,center),(center,hi+.34)]:
        ring=[coord(left,ends[0]-.36),coord(right,ends[0]-.36),
              coord(right,ends[1]+.36),coord(left,ends[1]+.36)]
        if axis==1:ring.reverse()
        roof_skin('Sadeltak',ring,height)
    for i,end in enumerate(ends):
        ring=[coord(lo,end),coord(hi,end),coord(center,end)]
        verts=[(*p,6.40) for p in ring[:2]]+[(*ring[2],6.40+rise)]
        face('Sluten villagavel',verts,[(0,1,2)],'WallTimber' if style=='nordic_timber' else 'WallPlaster')
        # Timber mouldings express the roof pitch on both solid gables.
        outer=end+(-.032 if i==0 else .032)
        # Attic oculus and a deep timber reveal facing the street and garden.
        segments=12 if refined else 32
        for radius,depth,mat in [(.51,.065,'WoodTrim'),(.395,.075,'WindowGlow')]:
            ring=[(*coord(center+radius*math.cos(j*math.tau/segments),
                          end+(-depth if i==0 else depth)),
                   6.40+rise*.42+radius*math.sin(j*math.tau/segments)) for j in range(segments)]
            face('Gavelöga',ring,[tuple(range(segments))],mat)
        mullion=end+(-.084 if i==0 else .084)
        z=6.40+rise*.42
        for w,h in [(.038,.389),(.389,.034)]:
            face('Spröjs',[(*coord(center+dx,mullion),z+dz)
                          for dx,dz in [(-w,-h),(w,-h),(w,h),(-w,h)]],[(0,1,2,3)],'WoodTrim')
        for side in (-1,1):
            points=[coord(center,outer),coord(center+side*(hi-lo)*.49,outer)]
            a,b=points
            face('Gavelband',[(*a,height(a)-.17),(*b,height(b)-.17),(*b,height(b)-.32),(*a,height(a)-.32)],[(0,1,2,3)],'WoodTrim')
    p=coord(center+.8,ends[1]-(ends[1]-ends[0])*.34)
    place(cache,style,'chimney',p,height(p)-.36)
    p=coord(center-(hi-lo)*.27,(ends[0]+ends[1])*.5)
    place(cache,style,'dormer',p,height(p)-.45,-math.pi/2 if axis==0 else 0)
    exporter(name)
    if refined:return
    render_preview(name,base,6.40,spec['camera'])


if __name__=='__main__':
    for villa in VILLAS:build(villa)
