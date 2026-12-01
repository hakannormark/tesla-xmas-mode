"""Generate the optional modular winter kit in Blender 4.3+. Units below are glTF X,Y,Z."""
import json
import math
from collections import defaultdict
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
TAU = math.tau
sin, cos = math.sin, math.cos
STYLES = {
    'alpine_frame': ['f6dfb4','ba7750','837579','563a32','faf4ed','505968','38414a','ffbe66','316859','e2ae61'],
    'canal_brick': ['85858a','4c697e','ba937f','ebcdaa','eef6ff','3d726e','393d4b','ffbe66','853e4c','dda85d'],
    'nordic_timber': ['d19b66','a74740','726d75','edd1a5','f0f5ff','415761','38424a','ffbe66','235749','cd9746'],
    'snowdrop_jugend': ['a5bba3','826458','8b8385','f5dec2','f6f7fc','477972','384750','ffbe66','3c6159','c18458'],
    'stone_townhouse': ['e7be99','8a5e55','aa8271','664654','f4f4ff','497276','393c50','ffbe66','305e51','d3a257'],
}
NAMES = ['WallPlaster','WallTimber','StoneBase','WoodTrim','Snow','RoofTile','DarkMetal','WindowGlow','Evergreen','Brass']
P,T,S,W,N,R,M,G,F,B = NAMES
ROLES = {
    'ground_entrance_4m':'ground_wall','ground_window_4m':'ground_wall','ground_shop_4m':'ground_wall',
    'upper_window_4m':'upper_wall','upper_balcony_4m':'upper_wall','upper_bay_4m':'upper_wall',
    'filler_ground_2m':'filler_ground','filler_upper_2m':'filler_upper','corner_ground':'corner_ground',
    'corner_upper':'corner_upper','eave_4m':'eave','eave_2m':'eave','dormer':'dormer','chimney':'chimney','roof_cupola':'cupola',
}


def linear(c):
    c = int(c, 16)/255
    return ((c+.055)/1.055)**2.4 if c>.04045 else c/12.92


def materials(style):
    result = {}
    for name, code in zip(NAMES, STYLES[style]):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        bs = mat.node_tree.nodes.get('Principled BSDF')
        color = tuple(linear(code[i:i+2]) for i in (0,2,4))+(1,)
        bs.inputs['Base Color'].default_value = color
        bs.inputs['Roughness'].default_value = .35 if name in (M,B,G) else .75
        bs.inputs['Metallic'].default_value = .62 if name in (M,B) else 0
        if name == G:
            bs.inputs['Emission Color'].default_value = color
            bs.inputs['Emission Strength'].default_value = 2
        result[name] = mat
    return result


class Module:
    def __init__(self, style):
        self.timber = style in ('nordic_timber','alpine_frame')
        self.parts = defaultdict(lambda: ([], []))

    def add(self, mat, verts, faces):
        v,f = self.parts[mat]
        k = len(v)
        v.extend((x,-d,h) for x,h,d in verts)
        f.extend(tuple(k+i for i in face) for face in faces)

    def extrusion(self, mat, outline, back, front, seamless=False):
        # Front elevation extruded in depth. Omit mating end faces on full-width courses.
        n = len(outline)
        faces = [tuple(reversed(range(n))),tuple(range(n,2*n))]
        for i in range(n):
            j = (i+1)%n
            if seamless and outline[i][0]==outline[j][0] and outline[i][0] in (min(x for x,h in outline),max(x for x,h in outline)):
                continue
            faces.append((i,j,n+j,n+i))
        self.add(mat, [(x,h,d) for d in (back,front) for x,h in outline], faces)

    def box(self, mat, x,h,d,w,height,depth, seamless=False):
        self.extrusion(mat,[(x-w/2,h),(x+w/2,h),(x+w/2,h+height),(x-w/2,h+height)],d,d+depth,seamless)

    def loft(self, mat, x,d, rings, sides=12, phase=0):
        v = [(x+rx*cos(i*TAU/sides+phase),h,d+rz*sin(i*TAU/sides+phase))
             for h,rx,rz in rings for i in range(sides)]
        f = [tuple(range(sides)),tuple(range(len(v)-sides,len(v)))]
        for k in range(len(rings)-1):
            for i in range(sides):
                a=k*sides+i; b=k*sides+(i+1)%sides
                f.append((a,b,b+sides,a+sides))
        self.add(mat,v,f)

    def bay_shell(self, mat, rings):
        # Five visible octagon facets terminate just inside the facade plane.
        angles=[i*math.pi/8 for i in (0,1,3,5,7,8)]
        vertices=[(rx*cos(a),h,.04+rz*sin(a)) for h,rx,rz in rings for a in angles]
        n=len(angles)
        faces=[tuple(range(n)),tuple(range(len(vertices)-n,len(vertices)))]
        for k in range(len(rings)-1):
            for i in range(n):
                j=(i+1)%n
                faces.append((k*n+i,k*n+j,(k+1)*n+j,(k+1)*n+i))
        self.add(mat,vertices,faces)

    def bead(self,mat,x,h,d,r):
        self.loft(mat,x,d,[(h-r,.18*r,.18*r),(h-.4*r,.9*r,.9*r),
                           (h+.4*r,.9*r,.9*r),(h+r,.18*r,.18*r)],6)

    def rod(self,mat,a,b,r,sides=6):
        a,b = Vector(a),Vector(b)
        axis=(b-a).normalized()
        u=axis.orthogonal().normalized()*r
        v=axis.cross(u)
        verts=[p+u*cos(i*TAU/sides)+v*sin(i*TAU/sides) for p in (a,b) for i in range(sides)]
        self.add(mat,verts,[tuple(range(sides)),tuple(range(sides,2*sides))]+
                 [(i,(i+1)%sides,(i+1)%sides+sides,i+sides) for i in range(sides)])

    def snow(self,x,h,d,w,depth,thick=.16,seamless=False):
        # Continuous eave ends share the same cross-section. Scallops stay below the crown.
        n=max(6,round(w*5))
        verts=[]
        for i in range(n+1):
            q=i/n
            wave=sin(q*math.pi)**2*(.035*cos(5*TAU*q)+.025*sin(3*TAU*q))
            for z,y in [(0,0),(.86,-.005),(1,wave+.035),(.97,wave+thick*.68),
                        (.76,thick),(0,thick*.92)]:
                verts.append((x+w*(q-.5),h+y,d+z*depth))
        faces=[(i*6+j,i*6+(j+1)%6,(i+1)*6+(j+1)%6,(i+1)*6+j) for i in range(n) for j in range(6)]
        if not seamless:
            faces += [tuple(range(6)),tuple(range(n*6,n*6+6))]
        self.add(N,verts,faces)

    def wreath(self,x,h,d,r):
        points=[(x+r*cos(i*TAU/12),h+r*sin(i*TAU/12),d) for i in range(12)]
        for i,p in enumerate(points):
            self.rod(F,p,points[(i+1)%12],r*.25,5)
            if i%4==1:self.bead(B,*p,r*.16)
        for side in (-1,1):
            self.extrusion(T,[(x,h+r),(x+side*.12,h+r+.07),(x+side*.10,h+r-.055)],d+.017,d+.060)

    def lantern(self,x,h,d):
        self.rod(M,(x,h+.35,d-.17),(x,h+.35,d),.026)
        self.rod(M,(x,h+.35,d),(x,h+.19,d),.024)
        self.loft(G,x,d,[(h-.13,.094,.094),(h+.12,.14,.14)],4,math.pi/4)
        for y in (h-.15,h+.12):
            self.loft(M,x,d,[(y,.16,.16),(y+.075,.084,.084)],4,math.pi/4)
        for i in range(4):
            a=(i+.5)*TAU/4
            self.rod(M,(x+.096*cos(a),h-.13,d+.096*sin(a)),(x+.14*cos(a),h+.12,d+.14*sin(a)),.013,4)

    def arch(self,mat,x,h,d,w,height,rise):
        y=h+height-rise
        shape=[(x-w/2,h),(x+w/2,h)]+[(x+w*.5*cos(i*math.pi/12),y+rise*sin(i*math.pi/12)) for i in range(13)]
        self.extrusion(mat,shape,d,d+.035)

    def window(self,x,h,w,height,d=0):
        rise=.13 if self.timber else min(w*.47,height*.29)
        self.arch(W,x,h,d,w,height,rise)
        self.arch(G,x,h+.09,d+.037,w-.17,height-.17,rise*.89)
        self.box(W,x,h+.09,d+.074,.046,height-.18,.04)
        self.box(W,x,h+height*.56,d+.074,w-.15,.05,.04)
        self.box(S,x,h-.074,d,w+.17,.077,.20)
        self.snow(x,h-.012,d,w+.23,.235,.079)

    def facade(self,w,ground):
        self.box(T if self.timber else P,0,0,-.24,w,3.2,.24,True)
        if self.timber:
            for i in range(round(w/.25)):
                self.box(T,-w/2+.125+i*.25,.12,.001,.038,2.94,.035)
        else:
            for h in (.48,2.78):
                self.box(P,0,h,0,w,.055,.056,True)
        if ground:
            self.box(S,0,0,0,w,.42,.068,True)
            n=round(w/.5)
            for i in range(n):
                x=-w/2+(i+.5)*w/n
                self.box(S,x,.025,.068,w/n-.018,.35+.025*cos(i),.04)
        self.box(W if self.timber else S,0,3.03,0,w,.15,.095,True)

    def lights(self,w,h,d):
        count=round(w*3)
        def point(i):
            q=i/count
            return (-w/2+q*w,h-.16*sin(2*math.pi*q)**2,d)
        for i in range(count):
            self.rod(M,point(i),point(i+1),.012,4)
            x,y,z=point(i+.5)
            self.bead(G,x,y-.044,z,.043)

    def wall(self,name,w):
        ground=name.startswith('ground') or 'filler_ground' in name
        self.facade(w,ground)
        if 'entrance' in name:
            self.arch(W,0,.03,.045,1.52,2.52,.38)
            self.arch(F,0,.07,.092,1.32,2.35,.33)
            for x in (-.34,.34):
                self.box(T,x,.29,.135,.48,1.06,.052)
            self.wreath(0,1.83,.20,.25)
            self.bead(B,.46,1.12,.19,.068)
            self.box(R,0,2.58,.01,2.12,.13,.86)
            self.snow(0,2.70,0,2.19,.90,.19)
            for x in (-.86,.86):
                self.rod(W,(x,2.13,.09),(x,2.59,.66),.063)
            self.lantern(1.33,1.96,.29)
        elif 'shop' in name:
            self.window(0,.62,3.24,1.93,.11)
            for x in (-.9,.9):
                self.box(W,x,.72,.224,.065,1.70,.052)
            for i in range(9):
                x=(i-4)*.38
                # Sloping fabric with an individual scalloped valance.
                mat=F if i%2==0 else W
                self.add(mat,[(x+a,y,z) for a,y,z in [(-.19,2.84,.045),(.19,2.84,.045),(.19,2.52,.78),(-.19,2.52,.78)]],[(0,1,2,3)])
                self.extrusion(mat,[(x-.19,2.53),(x+.19,2.53),(x+.19,2.43),(x+.13,2.37),(x,2.35),(x-.13,2.37),(x-.19,2.43)],.76,.79)
            self.snow(0,2.77,.01,3.47,.24,.13)
        elif 'balcony' in name:
            self.window(0,.22,1.52,2.44,.05)
            self.box(S,0,.34,0,2.72,.23,1.03)
            rail=M if not self.timber else W
            for i in range(11):
                x=-1.24+i*.248
                self.rod(rail,(x,.56,.94),(x,1.48,.94),.034)
                if i%2==0:self.bead(B,x,1.02,.94,.068)
            for x in (-1.24,1.24):
                self.rod(rail,(x,1.48,.94),(x,1.48,.04),.054)
                self.rod(rail,(x,.56,.49),(x,1.48,.49),.035)
            self.box(rail,0,1.46,.86,2.65,.095,.15)
            self.snow(0,1.545,.845,2.69,.19,.082)
            self.wreath(0,1.22,1.02,.235)
        elif 'bay' in name:
            profile=[(.48,.88,.40),(.76,1.32,.68),(2.49,1.32,.68),(2.6,1.40,.74)]
            self.bay_shell(W,profile)
            # Window seats follow the three street-facing facets of the octagon.
            for angle in (-math.pi/4,0,math.pi/4):
                first={m:len(v) for m,(v,f) in self.parts.items()}
                self.window(0,.91,.80 if angle else .91,1.42)
                for m,(vs,fs) in self.parts.items():
                    for i in range(first.get(m,0),len(vs)):
                        x,y,h=vs[i]; z=-y
                        dx=1.32*.924*sin(angle); dz=.68*.924*cos(angle)
                        rot=math.atan2(.68*sin(angle),1.32*cos(angle))
                        vs[i]=(dx+x*cos(rot)+z*sin(rot),-(.047+dz-x*sin(rot)+z*cos(rot)),h)
            self.bay_shell(N,[(2.56,1.42,.77),(2.72,1.45,.78),(2.95,.79,.43)])
        elif 'filler' in name:
            self.window(0,.95,.89,1.43,.045)
        else:
            for x in (-.95,.95):
                self.window(x,.78,1.12,1.65,.043)
                if not ground:
                    for side in (-1,1):
                        sx=x+side*.70
                        self.box(F,sx,.85,.047,.18,1.39,.068)
                        for j in range(4):
                            self.box(W,sx,1.0+j*.28,.115,.15,.035,.025)
            if not ground:self.lights(3.64,2.88,.18)

    def corner(self,ground):
        sides=8 if self.timber else 12
        mat=W if self.timber else S
        self.loft(mat,0,0,[(0,.30,.30),(.12,.32,.32),(.21,.29,.29),
                           (2.91,.29,.29),(3.02,.325,.325),(3.2,.32,.32)],sides)
        if ground:
            self.loft(N,0,0,[(0,.35,.35),(.11,.35,.35),(.23,.30,.30)],sides)
        if self.timber:
            for h in (.48,2.60):
                self.loft(F,0,0,[(h,.306,.306),(h+.085,.306,.306)],sides)
        else:
            for i in range(6):
                h=.35+i*.42
                self.loft(S,0,0,[(h,.294,.294),(h+.037,.309,.309),(h+.31,.309,.309),(h+.36,.294,.294)],sides)
        if not ground:
            for i in range(8):
                a=i*TAU/8
                self.bead(B,.295*cos(a),2.72,.295*sin(a),.045)

    def eave(self,w):
        self.box(W,0,0,-.21,w,.27,.63,True)
        self.box(R,0,.24,-.24,w,.10,.72,True)
        self.snow(0,.32,-.24,w,.81,.19,True)
        for i in range(round(w*4)):
            x=-w/2+(i+.5)*.25
            low=.05-.025*cos(i*2)
            self.loft(N,x,.49,[(low,.008,.008),(.28,.044,.038),(.36,.065,.051)],6)
        self.lights(w-.14,.263,.44)

    def roof(self,name):
        if name=='chimney':
            sides=8 if self.timber else 4
            phase=math.pi/4 if sides==4 else math.pi/8
            for i in range(6):
                h=i*.29
                self.loft(T if self.timber else S,0,0,[(h,.48,.43),(h+.036,.50,.45),
                          (h+.25,.50,.45),(h+.29,.48,.43)],sides,phase)
            self.loft(W,0,0,[(1.74,.51,.47),(1.83,.63,.54),(1.99,.63,.54)],sides,phase)
            self.loft(N,0,0,[(1.96,.65,.56),(2.09,.65,.56),(2.17,.54,.48)],sides,phase)
            self.loft(M,0,0,[(2.15,.29,.27),(2.18,.29,.27)],sides,phase)
        elif name=='dormer':
            self.extrusion(T if self.timber else P,[(-.86,0),(.86,0),(.86,1.15),(0,1.94),(-.86,1.15)],-.80,.61)
            self.window(0,.23,.88,1.13,.62)
            for mat,h in [(R,0),(N,.105)]:
                self.extrusion(mat,[(-1,1.13+h),(0,1.97+h),(1,1.13+h),(1,1.23+h),
                                    (0,2.10+h),(-1,1.23+h)],-.86,.86)
        else:
            sides=8 if self.timber else 12
            self.loft(W,0,0,[(0,.77,.77),(.17,.79,.79),(.28,.67,.67),(1.13,.67,.67)],sides)
            for i in range(8):
                a=i*TAU/8
                self.bead(G,.63*cos(a),.70,.63*sin(a),.125)
            curve=[(1.09,.87),(1.23,.90),(1.36,.74),(1.64,.52),(1.98,.25),(2.26,.08)]
            if not self.timber:curve=[(1.09,.86),(1.23,.88),(1.54,.80),(1.85,.58),(2.02,.30),(2.15,.09)]
            self.loft(R,0,0,[(h,r,r) for h,r in curve],sides)
            self.loft(N,0,0,[(h+.055,r*1.013,r*1.013) for h,r in curve[2:]],sides)
            h=curve[-1][0]
            self.rod(B,(0,h,0),(0,h+.42,0),.035)
            self.bead(B,0,h+.32,0,.105)

    def export(self, mats, path, wall):
        coords=[]
        for mat,(verts,faces) in self.parts.items():
            data=bpy.data.meshes.new(mat)
            data.from_pydata(verts,[],faces)
            bm=bmesh.new()
            bm.from_mesh(data)
            bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
            bm.to_mesh(data)
            bm.free()
            if mat==N:
                for p in data.polygons:p.use_smooth=True
            data.materials.append(mats[mat])
            obj=bpy.data.objects.new(mat+' geometry',data)
            bpy.context.collection.objects.link(obj)
            coords.extend(verts)
        path.parent.mkdir(parents=True,exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',export_yup=True,export_animations=False)
        # Read back the accessor bounds and triangle counts from the delivered binary.
        with path.open('rb') as f:
            f.seek(12)
            length=int.from_bytes(f.read(4),'little')
            f.read(4)
            gltf=json.loads(f.read(length))
        triangles=0
        for mesh in gltf['meshes']:
            assert len(mesh['primitives'])==1
            prim=mesh['primitives'][0]
            triangles+=gltf['accessors'][prim['indices']]['count']//3
        assert triangles<=2500,(path,triangles)
        lower=[min(p[i] for p in coords) for i in range(3)]
        upper=[max(p[i] for p in coords) for i in range(3)]
        assert abs(lower[2])<1e-6,(path,lower)
        if wall:
            expected=2 if '2m' in path.name else 4
            assert abs(lower[0]+expected/2)<1e-5 and abs(upper[0]-expected/2)<1e-5
            assert upper[1]<=.35001 and upper[2]==3.2
        return dict(widthM=round(upper[0]-lower[0],5),heightM=round(upper[2]-lower[2],5),
                    depthM=round(upper[1]-lower[1],5),triangles=triangles)


class AlpineFrame(Module):
    """Limewash panels, carved oak braces and leaded diamond lights."""

    def facade(self,w,ground):
        self.box(P,0,0,-.24,w,3.2,.24,True)
        self.box(S,0,0,0,w,.26,.085,True)
        for x in (-w/2+.085,w/2-.085):
            self.box(W,x,.23,0,.14,2.88,.085)
        for h in (.28,2.60,3.04):
            self.box(W,0,h,0,w,.14,.08,True)
        # Diagonal braces sit in the plaster frieze above the window heads.
        count=round(w/.5)
        for j in range(count):
            x=-w/2+j*w/count
            a,b=(2.72,3.05) if j%2==0 else (3.05,2.72)
            self.extrusion(W,[(x,a),(x+.5,b),(x+.5,b+.065),(x,a+.065)],.005,.074)
        for sign in (-1,1):
            x=sign*(w/2-.17)
            self.extrusion(W,[(x,.41),(x,1.26),(x-sign*.38,.41+ .08),(x-sign*.40,.41)],0,.065)

    def window(self,x,h,w,height,d=0):
        super().window(x,h,w,height,d)
        rise=min(.29,height*.18)
        center=h+height*.69
        for sign in (-1,1):
            outer=(x+sign*min(.32,w*.30),center,d+.124)
            for y in (center-rise,center+rise):
                self.rod(B,(x,y,d+.124),outer,.018,4)

    def eave(self,w):
        super().eave(w)
        for j in range(round(w/.5)):
            x=-w/2+.25+j*.5
            self.box(W,x,0,-.12,.13,.19,.68)
            self.bead(B,x,.105,.568,.045)

    def corner(self,ground):
        super().corner(ground)
        for h in (.70,2.19):
            self.loft(W,0,0,[(h,.30,.30),(h+.07,.344,.344),
                              (h+.14,.30,.30)],8)

    def roof(self,name):
        if name=='roof_cupola':
            self.loft(W,0,0,[(0,.71,.71),(.18,.77,.77),(.28,.65,.65),
                              (1.04,.65,.65)],8)
            for i in range(8):
                a=(i+.5)*TAU/8
                self.bead(G,.59*cos(a),.69,.59*sin(a),.135)
            for h,r,s in [(1.02,.92,.44),(1.58,.65,.25),(2.03,.41,.035)]:
                self.loft(R,0,0,[(h,r,r),(h+.09,r,r),(h+.60,s,s)],8)
                self.loft(N,0,0,[(h+.08,r,r),(h+.16,r*.95,r*.95),
                                  (h+.63,s,s)],8)
            self.bead(B,0,2.71,0,.10)
        else:
            super().roof(name)
            if name=='dormer':
                for sign in (-1,1):
                    self.rod(W,(sign*.76,1.16,.65),(0,1.82,.65),.058,4)
            else:
                for h in (.45,1.38):
                    self.loft(M,0,0,[(h,.52,.47),(h+.085,.52,.47)],8,math.pi/8)


class CanalBrick(Module):
    """Blue glazed brick, wedge-shaped window arches and stepped street gables."""

    def facade(self,w,ground):
        self.box(P,0,0,-.24,w,3.2,.24,True)
        self.box(S,0,0,0,w,.31,.095,True)
        # Shallow brick faces ahead of the mortar, behind the window frames.
        count=round(w/.50)
        for row in range(9):
            h=.32+row*.301
            edges=[-w/2]+[-w/2+(j+(0.5 if row%2 else 1))*.5
                             for j in range(count) if (j+(0.5 if row%2 else 1))*.5<w]+[w/2]
            for a,b in zip(edges,edges[1:]):
                self.box(T,(a+b)/2,h,0,b-a-.015,.285,.021)
        self.box(W,0,3.04,0,w,.105,.098,True)

    def window(self,x,h,w,height,d=0):
        super().window(x,h,w,height,d)
        r=w*.5
        rise=min(w*.47,height*.29)
        for j in range(7):
            a=(j+.06)*math.pi/7
            b=(j+.94)*math.pi/7
            profile=[(x+(r+pad)*cos(t),h+height-rise+(rise+pad)*sin(t))
                     for pad,t in [(0,a),(.115,a),(.115,b),(0,b)]]
            self.extrusion(S if j%2 else W,profile,d+.032,d+.12)

    def eave(self,w):
        super().eave(w)
        for i in range(round(w/.40)):
            self.box(S,-w/2+(i+.5)*.4,.02,.15,.19,.21,.37)

    def corner(self,ground):
        super().corner(ground)
        for j in range(5):
            h=.41+j*.51
            self.loft(T,0,0,[(h,.318,.318),(h+.14,.318,.318)],12)

    def roof(self,name):
        if name=='dormer':
            # Solid stepped parapet in front of a pitched, snow-capped roof.
            super().roof(name)
            for i in range(-2,3):
                x=i*.34
                height=2.19-abs(i)*.27
                self.box(T,x,1.39,.69,.34,height-1.39,.12)
                self.snow(x,height,.67,.34,.19,.075)
        elif name=='chimney':
            self.box(T,0,0,-.39,.98,1.71,.78)
            for h in (.28,.84,1.40,1.70):
                self.box(S,0,h,-.42,1.06,.105,.84)
            self.snow(0,1.81,-.45,1.12,.90,.12)
            for x in (-.26,.26):
                rings=[(1.90,.17,.17),(2.26,.14,.14),(2.33,.19,.19),(2.39,.19,.19)]
                self.loft(T,x,0,rings,10)
                self.loft(M,x,0,[(2.38,.13,.13),(2.40,.13,.13)],10)
        else:
            # Bell-shaped copper lantern under a narrow gilded finial.
            self.loft(S,0,0,[(0,.82,.82),(.18,.83,.83),(.25,.68,.68),(.36,.68,.68)],8)
            self.loft(G,0,0,[(.36,.55,.55),(1.06,.55,.55)],8)
            for j in range(8):
                a=j*TAU/8
                self.rod(M,(.55*cos(a),.35,.55*sin(a)),(.55*cos(a),1.08,.55*sin(a)),.05)
            self.loft(R,0,0,[(1.06,.80,.80),(1.17,.82,.82),(1.26,.62,.62),
                              (1.57,.55,.55),(1.84,.32,.32),(1.95,.09,.09)],12)
            self.loft(N,0,0,[(1.57,.56,.56),(1.68,.51,.51),(1.9,.27,.27),(2.0,.085,.085)],12)
            self.rod(B,(0,1.98,0),(0,2.42,0),.035)
            self.bead(B,0,2.28,0,.095)


class SnowdropJugend(Module):
    """Sage render, sweeping copper stems and opal snowdrop bells."""

    def flower(self,x,h,d,size):
        # A bent stem with two drooping, flared petals in shallow relief.
        def point(u,v):
            return (x+u*size,h+v*size,d)
        path=[(0,0),(.09,.44),(.26,.76),(.49,.85),(.62,.73)]
        for a,b in zip(path,path[1:]):
            self.rod(B,point(*a),point(*b),.043*size,5)
        for side in (-1,1):
            self.extrusion(F,[(x,h+.07*size),(x+side*.28*size,h+.42*size),
                              (x+side*.31*size,h+.62*size),(x+side*.10*size,h+.40*size)],d,d+.025)
        self.loft(W,x+.62*size,d,[(h+.41*size,.20*size,.13*size),
                                   (h+.58*size,.15*size,.10*size),(h+.74*size,.05*size,.045*size)],8)

    def facade(self,w,ground):
        self.box(P,0,0,-.24,w,3.2,.24,True)
        self.box(S,0,0,0,w,.31,.095,True)
        self.box(R,0,3.04,0,w,.10,.085,True)
        for side in (-1,1):
            x=side*(w*.5-.13)
            self.extrusion(W,[(x-.068,.31),(x+.068,.31),(x+.047,2.50),
                              (x+.11,2.86),(x+.105,3.035),(x-.105,3.035),
                              (x-.11,2.86),(x-.047,2.50)],.002,.066)
        repeat=round(w)
        for j in range(repeat):
            self.flower(-w/2+j+.40,2.65,.085,.38)

    def window(self,x,h,w,height,d=0):
        # Flattened elliptical fanlight, with two petals meeting at its crown.
        rise=min(height*.35,w*.52)
        self.arch(R,x,h,d,w,height,rise)
        self.arch(G,x,h+.078,d+.037,w-.15,height-.16,rise*.89)
        self.box(M,x,h+.08,d+.08,.044,height*.65,.033)
        self.box(M,x,h+height*.56,d+.08,w-.15,.039,.033)
        for side in (-1,1):
            path=[(0,.64),(.18,.79),(.34,.82),(.38,.77)]
            for (u,v),(s,t) in zip(path,path[1:]):
                self.rod(B,(x+side*u*w,h+v*height,d+.113),
                         (x+side*s*w,h+t*height,d+.113),.021,5)
        self.box(S,x,h-.068,d,w+.16,.078,.20)
        self.snow(x,h,d,w+.22,.23,.082)

    def corner(self,ground):
        super().corner(ground)
        for j in range(8):
            a=j*TAU/8
            for h in (.60,2.32):
                self.loft(B,.288*cos(a),.288*sin(a),
                          [(h,.012,.012),(h+.13,.045,.045),(h+.29,.016,.016)],6)

    def eave(self,w):
        super().eave(w)
        for j in range(round(w)):
            x=-w/2+j+.50
            self.loft(B,x,.47,[(.03,.024,.024),(.115,.062,.062),(.24,.027,.027)],8)

    def roof(self,name):
        if name=='roof_cupola':
            self.loft(S,0,0,[(0,.82,.82),(.17,.83,.83),(.25,.66,.66)],12)
            self.loft(G,0,0,[(.25,.56,.56),(.79,.62,.62),(1.05,.51,.51)],12)
            for i in range(8):
                a=i*TAU/8
                for h,r,k,s in [(.24,.57,.79,.63),(.79,.63,1.05,.52)]:
                    self.rod(R,(r*cos(a),h,r*sin(a)),(s*cos(a),k,s*sin(a)),.044)
            self.loft(R,0,0,[(1.05,.82,.82),(1.15,.85,.85),(1.32,.68,.68),
                              (1.76,.49,.49),(2.12,.19,.19),(2.21,.08,.08)],16)
            self.loft(N,0,0,[(1.76,.50,.50),(1.87,.45,.45),(2.14,.20,.20),(2.24,.08,.08)],16)
            self.loft(B,0,0,[(2.18,.06,.06),(2.38,.11,.11),(2.62,.015,.015)],8)
        elif name=='dormer':
            outline=[(-.91,0),(.91,0),(.91,.99),(.84,1.28),(.57,1.48),
                     (.29,1.58),(0,1.85),(-.29,1.58),(-.57,1.48),(-.84,1.28),(-.91,.99)]
            self.extrusion(P,outline,-.82,.58)
            crest=outline[2:]
            for mat,base,top,depth in [(R,0,.12,.84),(N,.12,.225,.86)]:
                band=[(x*1.07,h+base) for x,h in crest]+[(x*1.07,h+top) for x,h in reversed(crest)]
                self.extrusion(mat,band,-depth,depth)
            self.window(0,.21,1.17,1.23,.59)
        else:
            self.loft(S,0,0,[(0,.49,.43),(.27,.53,.47),(.39,.45,.40),
                              (1.58,.41,.37),(1.70,.57,.49),(1.86,.57,.49)],8)
            self.loft(N,0,0,[(1.84,.59,.51),(1.97,.59,.51),(2.03,.48,.42)],8)
            self.loft(R,0,0,[(2.01,.26,.23),(2.26,.21,.19),(2.32,.28,.25)],12)
            self.loft(M,0,0,[(2.31,.19,.16),(2.33,.19,.16)],12)


# Supplement the common kit with public-building frontage in three existing palettes.
PUBLIC_STYLES = ('alpine_frame','canal_brick','snowdrop_jugend')


def public_front(module,name):
    if name=='ground_arcade_4m':
        # Two piers and a curved spandrel leave a genuine, unglazed 2.8 m opening.
        for sign in (-1,1):
            module.box(S,sign*1.72,0,-.24,.56,2.01,.24)
            module.box(W,sign*1.72,0,0,.54,.23,.12)
            module.box(W,sign*1.71,1.88,0,.56,.14,.12)
        for j in range(16):
            a=math.pi*j/16
            b=math.pi*(j+1)/16
            x0,x1=1.44*cos(a),1.44*cos(b)
            h0,h1=2.0+.96*sin(a),2.0+.96*sin(b)
            module.extrusion(P,[(x1,h1),(x0,h0),(x0,3.2),(x1,3.2)],-.24,0)
            module.extrusion(S if j%2 else W,[(x1,h1),(x0,h0),
                (1.57*cos(a),2.0+1.09*sin(a)),(1.57*cos(b),2.0+1.09*sin(b))],.002,.097)
        for sign in (-1,1):
            module.box(P,sign*1.72,2,-.24,.56,1.2,.24)
            module.lantern(sign*1.73,1.55,.25)
        module.box(W,0,3.12,0,4,.08,.105,True)
    else:
        module.facade(4,False)
        module.window(0,.40,3.15,2.36,.084)
        # Three lights under one arch read as a public hall from across a square.
        for sign in (-1,1):
            module.box(W,sign*.71,.48,.21,.076,1.91,.068)
        module.lights(3.55,2.99,.19)


def generate():
    entries=[]
    for style in STYLES:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        mats=materials(style)
        roles=dict(ROLES)
        if style in PUBLIC_STYLES:
            roles.update(ground_arcade_4m='ground_wall',upper_hall_4m='upper_wall')
        for name,role in roles.items():
            bpy.ops.object.select_all(action='SELECT')
            bpy.ops.object.delete()
            width=2 if '2m' in name else 4
            builder={'alpine_frame':AlpineFrame,'canal_brick':CanalBrick,'snowdrop_jugend':SnowdropJugend}.get(style,Module)
            module=builder(style)
            wall=role.endswith('wall') or role.startswith('filler')
            if name in ('ground_arcade_4m','upper_hall_4m'):public_front(module,name)
            elif wall:module.wall(name,width)
            elif role.startswith('corner'):module.corner(role=='corner_ground')
            elif role=='eave':module.eave(width)
            else:module.roof(name)
            path=Path('modeller')/style/(name+'.glb')
            dimensions=module.export(mats,ROOT/path,wall)
            entries.append(dict(file=path.as_posix(),style=style,role=role,**dimensions,
                                pivot='wall_base_center' if wall else 'wall_crest_center' if role=='eave' else 'base_center'))
    (ROOT/'kit-manifest.json').write_text(json.dumps({'modules':entries},indent=2)+'\n')


if __name__=='__main__':
    generate()
