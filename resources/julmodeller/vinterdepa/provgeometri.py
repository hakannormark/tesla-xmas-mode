"""Write the two pre-bake studies in a temporary directory passed after --."""
import sys
from pathlib import Path
root=Path(__file__).resolve().parent
sys.path[:0]=[str(root.parent/'omloppsbanan'),str(root.parent/'vinterkit')]
import modellera
import montering
import villor

out=Path(sys.argv[sys.argv.index('--')+1])
out.mkdir(parents=True,exist_ok=True)
modellera.ROOT=out
modellera.roadster_white(refined=True)
modellera.export('roadster')
def save_house(name):
    montering.ROOT=out
    montering.export_building(name)
montering.ROOT=root.parent/'vinterkit'
villor.build(next(v for v in villor.VILLAS if v['name']=='paronlunden'),refined=True,exporter=save_house)
