# Omloppsbanan

Fem valbara, statiska GLB-modeller för Christmas Elonverse. Serien använder rena silhuetter, metallack, rökblått glas och smala ljussignaturer. Modellerna är egna stiliserade tolkningar av Teslas fordonsdesign. Flying Roadster är en fiktiv flygvariant.

| Modell | Utformning | Förhandsbild |
|---|---|---|
| [Cybercab](modeller/tesla-cybercab.glb) | Champagnefärgad tvådörrars fastback med släta aerokåpor, obrutet ljusband och mörkt panoramatak. | [![Cybercab](bilder/tesla-cybercab.jpg)](bilder/tesla-cybercab.jpg) |
| [Cybertruck](modeller/tesla-cybertruck.glb) | Rostfri kil med rak takknäck, kantiga skärmar, sidosteg och jalusi över flaket. | [![Cybertruck](bilder/tesla-cybertruck.jpg)](bilder/tesla-cybertruck.jpg) |
| [Semi](modeller/tesla-semi.glb) | Pärlvit treaxlad dragbil med hög framåtlutad vindruta, stående ljussignaturer och synlig vändskiva. | [![Semi](bilder/tesla-semi.jpg)](bilder/tesla-semi.jpg) |
| [Roadster](modeller/tesla-roadster.glb) | Låg rubinröd sportcoupé med mörkt glastak, breda bakskärmar och turbinfälgar. | [![Roadster](bilder/tesla-roadster.jpg)](bilder/tesla-roadster.jpg) |
| [Flying Roadster](modeller/flying-roadster.glb) | Öppen sittbrunn, vitklädd rymdpilot med guldvisir och två utvändiga motorer med isblå jonmunstycken. | [![Flying Roadster](bilder/flying-roadster.jpg)](bilder/flying-roadster.jpg) |

## Användning

Importera en fil med Three.js GLTFLoader eller Blenders glTF-import. Modellerna använder meter, Y uppåt, nosen mot +Z och hjulens underkant vid Y = 0. Placera Flying Roadster på önskad flyghöjd i scenen. Geometrin är sammanslagen per material. Hjul, pilot och flygmotorer ingår i den statiska modellen.

Kör följande i denna katalog med Blender 4.3.2 för att återskapa modellerna och deras studiobilder.

```sh
blender -b --factory-startup --python-exit-code 1 -P modellera.py
blender -b --factory-startup --python-exit-code 1 -P studio.py
```
