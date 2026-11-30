"""Adventshamns vinterhus. Kör med Blender i bakgrundsläge."""
from pathlib import Path
import sys
from math import pi, sin, cos

sys.path.insert(0, str(Path(__file__).resolve().parent))
from skulptera import (
    bpy, shell, gable, port, orb, cord, block, chimney, star, windowbox, save,
    wood, snow, slate, cream, ivory, gold, sage, fir, copper, blue, teal, brick,
)


def kvarn():
    # An inhabited mill with a tapered masonry tower and four open lattice sails.
    rings = [(0, 2.15), (.24, 2.20), (.42, 2.10), (3.3, 1.72), (5.15, 1.52)]
    shell('Kalkad kvarn', [(z,r,r,0,0) for z,r in rings], cream)
    for z, r in [(0.35,2.13), (3.30,1.76), (4.90,1.57)]:
        shell('Tegelband', [(z,r,r,0,0),(z+.11,r,r,0,0)], brick)
    cap = [(5.07,1.82),(5.25,1.85),(5.63,1.48),(6,.83),(6.17,.18)]
    for dz, mat in [(0,wood),(.13,snow)]:
        shell('Kvarnhätta', [(z+dz,r,r,0,0) for z,r in cap], mat)
    port(0,-2.09,.06,.96,1.88,door=True)
    for a in [-1.1,1.1,2.6]:
        port(1.98*sin(a),-1.98*cos(a),.81,.78,1.21,a)
    for i in range(4):
        a = .6 + i*pi/2
        def wing(t, lateral, y=-1.96):
            return (t*sin(a)+lateral*cos(a), y, 4.66+t*cos(a)-lateral*sin(a))
        cord('Vingens hjärtstock',[wing(0,0),wing(2.85,0)],.075,wood)
        for width in [.23,.47]:
            cord('Gyllene segelram',[wing(.81,width),wing(2.81,width)],.037,copper)
        for j in range(8):
            t=.81+j*2/7
            cord('Spjälor',[wing(t,-.04),wing(t,.49)],.030,wood)
    orb('Axelhuvud',(0,-2.02,4.66),(.22,.30,.22),gold)


def chalet():
    gable(0,0,2.65,1.92,3.14,2.25,sage)
    for x in [-1.64,1.64]:
        port(x,-1.94,.72,.95,1.34)
        windowbox(x,-2.08,.64)
    port(0,-1.94,.05,1.08,2.06,door=True)
    port(0,-1.94,3.14,.94,1.36)
    for y in [-.77,.85]:
        port(2.66,y,.89,.85,1.31,pi/2)
    block('Gallerigolv',(0,-2.27,3.05),(3.82,1.03,.20),wood)
    for x in [-1.74,1.74]:
        block('Svarvad verandastolpe',(x,-2.64,1.52),(.18,.18,3.04),wood)
        for direction in [-1,1]:
            cord('Svängd konsol',[(x,-2.64,2.38),(x+.16*direction,-2.64,2.72),
                                  (x+.34*direction,-2.64,2.92)],.069,wood)
    for x in [-1.79,1.79]:
        cord('Sidoräcke',[(x,-1.93,3.82),(x,-2.72,3.82)],.067,wood)
    for j in range(10):
        x=-1.77+j*.393
        shell('Snidad balusterdocka',[(z,r,r,x,-2.72) for z,r in
              [(3.1,.046),(3.23,.083),(3.37,.052),(3.57,.090),(3.75,.038)]],wood)
    cord('Handledare',[(-1.84,-2.72,3.82),(1.84,-2.72,3.82)],.072,wood)
    cord('Grangirlang',[(x,-2.79,3.58+.16*cos(x*pi/0.90)) for x in
                         [j*.225 for j in range(-8,9)]],.072,fir)
    for x in [-1.35,-.45,.45,1.35]:
        orb('Ljus i girlangen',(x,-2.85,3.55),(.055,.055,.081),ivory)
    star(0,-2.31,4.91,.24)
    chimney(-1.42,.81,3.45,5.21)


def observatorium():
    gable(-1.35,0,1.52,1.72,2.45,1.32,blue)
    port(-1.60,-1.74,.06,1.02,1.9,door=True)
    chimney(-2.20,.66,2.88,4.18)
    x,y=1.12,.18
    shell('Runt stjärnrum',[(z,r,r,x,y) for z,r in
          [(0,1.68),(.26,1.76),(.43,1.70),(2.84,1.70),(3,1.86)]],teal)
    for a in [-.62,.07,.95,1.98,2.92]:
        port(x+1.67*sin(a),y-1.67*cos(a),.88,.74,1.42,a)
    dome=[(2.98,1.93),(3.16,1.94),(3.56,1.82),(3.97,1.57),(4.36,1.15),
          (4.60,.65),(4.69,.11)]
    shell('Patinerad observatoriekupol',[(z,r,r,x,y) for z,r in dome],copper)
    for i in range(12):
        a=i*pi/6
        cord('Kupolfals',[(x+r*cos(a),y+r*sin(a),z+.016) for z,r in dome],.028,gold)
    shell('Snöhätta',[(z+.045,r*1.012,r*1.012,x,y) for z,r in dome[-3:]],snow,drift=.083)
    # A sloping brass telescope and two external glass lenses.
    def tube(t):
        return (x+.51+.67*t,y-.8-.68*t,4.22+.48*t)
    cord('Stjärnkikare',[tube(0),tube(1.42)],.205,slate)
    cord('Objektivfattning',[tube(1.27),tube(1.48)],.245,gold)
    cord('Objektivglas',[tube(1.48),tube(1.50)],.194,blue)
    star(-1.34,-1.84,3.15,.27)


if __name__ == '__main__':
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()
    for model, name in [(kvarn,'saffranskvarnen'),(chalet,'kransvillan'),
                        (observatorium,'stjarnkikarstugan')]:
        model()
        save(name)
