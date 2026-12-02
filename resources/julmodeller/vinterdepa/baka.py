"""Bake short-range, view-independent occlusion into portable glTF vertex colours.
Run under Blender after provgeometri.py. Input files are the library's static GLBs.
"""
import json
import math
import struct
import sys
from pathlib import Path
import numpy as np
from mathutils import Matrix, Vector, Quaternion
from mathutils.bvhtree import BVHTree

ROOT=Path(__file__).resolve().parent
TEMP=Path(sys.argv[sys.argv.index('--')+1])
DTYPE={5126:'<f4',5125:'<u4',5123:'<u2',5121:'u1'}
DIM={'VEC3':3,'VEC4':4,'VEC2':2,'SCALAR':1}


def transform(t=(0,0,0),r=(0,0,0,1),s=(1,1,1)):
    return Matrix.LocRotScale(Vector(t),Quaternion((r[3],*r[:3])),Vector(s))


def study(source,name,finishes,targets,reach):
    raw=source.read_bytes()
    length=struct.unpack_from('<I',raw,12)[0]
    doc=json.loads(raw[20:20+length])
    blob=bytearray(raw[28+length:])
    def read(index):
        a=doc['accessors'][index];view=doc['bufferViews'][a['bufferView']]
        n=DIM[a['type']];dt=np.dtype(DTYPE[a['componentType']])
        return np.ndarray((a['count'],n),dt,buffer=blob,offset=view.get('byteOffset',0)+a.get('byteOffset',0),
                          strides=(view.get('byteStride',dt.itemsize*n),dt.itemsize)).copy()
    def colours(values):
        while len(blob)%4:blob.append(0)
        data=np.asarray(values,dtype='uint8').tobytes()
        doc['bufferViews'].append(dict(buffer=0,byteOffset=len(blob),byteLength=len(data),target=34962))
        blob.extend(data)
        doc['accessors'].append(dict(bufferView=len(doc['bufferViews'])-1,componentType=5121,
                                     count=len(values),type='VEC4',normalized=True))
        return len(doc['accessors'])-1

    poses=[[] for _ in doc['meshes']]
    def visit(i,parent):
        node=doc['nodes'][i]
        matrix=parent@transform(node.get('translation',(0,0,0)),node.get('rotation',(0,0,0,1)),node.get('scale',(1,1,1)))
        if 'mesh' in node:
            group=poses[node['mesh']]
            ext=node.get('extensions',{}).get('EXT_mesh_gpu_instancing')
            if ext:
                a={k:read(v) for k,v in ext['attributes'].items()}
                for j in range(len(next(iter(a.values())))):
                    group.append(matrix@transform(a['TRANSLATION'][j] if 'TRANSLATION' in a else (0,0,0),
                                                  a['ROTATION'][j] if 'ROTATION' in a else (0,0,0,1),
                                                  a['SCALE'][j] if 'SCALE' in a else (1,1,1)))
            else:group.append(matrix)
        for child in node.get('children',[]):visit(child,matrix)
    for i in doc['scenes'][doc.get('scene',0)]['nodes']:visit(i,Matrix.Identity(4))
    geometry=[];world=[];triangles=[]
    for group,m in zip(poses,doc['meshes']):
        for p in m['primitives']:
            a=p['attributes']
            pts=[Vector(v) for v in read(a['POSITION'])]; normals=[Vector(v) for v in read(a['NORMAL'])]
            indices=read(p['indices']).reshape(-1,3)
            geometry.append((p,group,pts,normals))
            if targets:
                for mat in group:
                    triangles.extend((indices+len(world)).tolist())
                    world.extend(mat@v for v in pts)
    tree=BVHTree.FromPolygons(world,triangles,all_triangles=True) if targets else None
    samples=12
    hemisphere=[]
    for j in range(samples):
        z=math.sqrt((j+.5)/samples);r=math.sqrt(1-z*z);a=j*2.39996323
        hemisphere.append((r*math.cos(a),r*math.sin(a),z))
    for p,group,pts,normals in geometry:
        mat=doc['materials'][p['material']]
        if mat['name'] not in targets:continue
        # The same repeated facade must work on every floor. Average representative placements.
        examples=[group[i] for i in sorted({0,len(group)//2,len(group)-1})]
        values=np.zeros(len(pts))
        for matrix in examples:
            nmat=matrix.to_3x3().inverted().transposed()
            for i,(pt,normal) in enumerate(zip(pts,normals)):
                n=(nmat@normal).normalized()
                u=n.orthogonal().normalized();v=n.cross(u);origin=matrix@pt+n*.006
                for x,y,z in hemisphere:
                    hit=tree.ray_cast(origin,u*x+v*y+n*z,reach)[3]
                    if hit is not None:values[i]+=1-hit/reach
        intensity=(values/(len(examples)*samples)).clip(0,1)
        if max(intensity)<.025:continue
        rgba=np.ones((len(pts),4))
        rgba[:,:3]-=intensity[:,None]*np.array([.56,.52,.45])
        p['attributes']['COLOR_0']=colours(np.rint(rgba*255))
    for m in doc['materials']:
        if m['name'] in finishes:
            rough,metal=finishes[m['name']]
            m['pbrMetallicRoughness'].update(roughnessFactor=rough,metallicFactor=metal)
    while len(blob)%4:blob.append(0)
    doc['buffers'][0]['byteLength']=len(blob)
    meta=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode()
    meta+=b' '*(-len(meta)%4)
    header=struct.pack('<4sIIII',b'glTF',2,28+len(meta)+len(blob),len(meta),0x4e4f534a)
    (ROOT/'modeller'/(name+'.glb')).write_bytes(header+meta+struct.pack('<II',len(blob),0x004e4942)+blob)


study(TEMP/'byggnader/paronlunden.glb','paronlunden-skuggad',{'Snow':(.88,0),'WoodTrim':(.56,.01),
      'Brass':(.31,.70)}, {'WallPlaster','WoodTrim','StoneBase','Snow'},.68)
study(TEMP/'modeller/roadster.glb','roadster-vit-skuggad',{'Pärlvit keramik':(.21,.32),'Grafit':(.41,.44)},
      {'Pärlvit keramik','Grafit','Däckgummi'},.23)
study(ROOT.parent/'omloppsbanan/modeller/tesla-cybertruck.glb','cybertruck-satinstal',
      {'Borstat stål':(.46,.86)},set(),0)
