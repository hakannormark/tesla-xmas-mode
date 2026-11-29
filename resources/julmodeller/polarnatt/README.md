# Polarnatt

Sex fristående GLB-modeller i meterskala med Y uppåt. Fordonen är konstnärliga, statiska tolkningar av Tesla-fordon. Förhandsbilderna är renderade från de exporterade filerna.

| Modell | Förhandsbild |
|---|---|
| **Midnattsvärdshuset**<br>Ett vintergrönt värdshus med svängd takfot, balkong och en liten stjärnskylt i smidesarm.<br>[Hämta GLB](modeller/midnattsvardshuset.glb) | [![Midnattsvärdshuset](bilder/midnattsvardshuset.jpg)](bilder/midnattsvardshuset.jpg) |
| **Kanelkvarnen**<br>Två sammanbyggda kvarnhus med ett snöklätt vattenhjul, paddlar och ekrar.<br>[Hämta GLB](modeller/kanelkvarnen.glb) | [![Kanelkvarnen](bilder/kanelkvarnen.jpg)](bilder/kanelkvarnen.jpg) |
| **Frostorangeriet**<br>Ett ovalt växthus med mörkt kupolglas, kopparbågar och en honungsfärgad taklanternin.<br>[Hämta GLB](modeller/frostorangeriet.glb) | [![Frostorangeriet](bilder/frostorangeriet.jpg)](bilder/frostorangeriet.jpg) |
| **Tesla Roadster · Julröd**<br>En öppen tvåsitsig sportbil inspirerad av första generationens Roadster. Låg nos, separata störtbågar och parvisa runda bakljus.<br>[Hämta GLB](modeller/tesla-roadster-julrod.glb) | [![Tesla Roadster · Julröd](bilder/tesla-roadster-julrod.jpg)](bilder/tesla-roadster-julrod.jpg) |
| **Tesla Cybertruck · Polarmätaren**<br>Kilformad stålpickup med ljusramp och kantiga skärmar. På det lamelltäckta flaket sitter en instrumentkassett med sensorkupol.<br>[Hämta GLB](modeller/tesla-cybertruck-polarmatare.glb) | [![Tesla Cybertruck · Polarmätaren](bilder/tesla-cybertruck-polarmatare.jpg)](bilder/tesla-cybertruck-polarmatare.jpg) |
| **Tesla Semi · Vinterdragaren**<br>Pärlvit dragbil med välvd panoramaruta, synliga tandemaxlar, vändskiva och en liten julkrans i nosen.<br>[Hämta GLB](modeller/tesla-semi-vinterdragaren.glb) | [![Tesla Semi · Vinterdragaren](bilder/tesla-semi-vinterdragaren.jpg)](bilder/tesla-semi-vinterdragaren.jpg) |

## Bearbetning

Öppna en enskild GLB med **File → Import → glTF 2.0** i Blender. För att ändra grundformerna och bygga om alla sex filer, kör kommandot härifrån med Blender 4.3.2. Det skriver till katalogen `modeller/`.

```sh
blender -b --factory-startup -P skulptera.py
```
