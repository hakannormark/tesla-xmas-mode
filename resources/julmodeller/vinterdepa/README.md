# Vinterdepån – överlämning till Antigravity

Valbara resurser för Christmas Elonverse, jämförda mot resursgrenens basversion `e3601b0`. Modellkatalogen är `resources/julmodeller/vinterdepa/modeller/`. Ändringarna är avgränsade till biblioteket och dess Blender-källor. Spelvärldens val av modeller och kartobjekt styrs fortfarande av spelkoden.

[![Nya modeller](bilder/nya-modeller.jpg)](bilder/nya-modeller.jpg)

## Tre nya modeller och deras placering

| GLB | Vad spelaren ser | Koppling till världen |
|---|---|---|
| [Vinterstation](modeller/vinterstation.glb) | Tre öppna röda laddbågar, snöklätt skärmtak och litet stationshus med varma fönster. Laddbågarna delar geometri genom `EXT_mesh_gpu_instancing`. | Använd en verifierad Tesla-laddplats. Stationsbyggnaden är en egen vintertolkning. De tre bågarna anger modellens utseende, inte platsens faktiska laddkapacitet. |
| [Vinterväxthus](modeller/vintervaxthus.glb) | Mörkgröna spröjs, varmtonade frostade rutor, växtsilhuetter och snö längs sadeltakets nock. Rutorna har opakt PBR-material så att de fungerar utan sortering av genomskinliga ytor. | Använd för ett identifierat växthus vars grundplan passar modellen. Låt långsidan följa byggnadens kartpolygon. |
| [Tesla Service Model X](modeller/model-x-service.glb) | Pärlvit crossover med servicerand, synligt baksäte och en uppfälld falkvingedörr på modellens +X-sida. Dörrens två blad, sidoruta och gångjärnslinje är modellerade i parkerad ställning. | Statisk rekvisita på en verifierad serviceanläggnings parkeringsyta. Den öppna dörren behöver fri yta i sidled och höjdled. |

Alla GLB-filer är fristående, i meter med Y uppåt. Modell X har nosen mot +Z. Stationens laddplatser ligger på +Z-sidan av stationshuset och växthusets entré vetter mot +Z. Markplanet är Y = 0. Måtten i [mätfilen](matning.json) är GLTFLoader-värden för hela geometrin, inklusive utsprång. Inga modeller innehåller punktljus eller externa texturer.

### Koppla till rätt OpenStreetMap-data

- På den granskade grenen fyller `src/core/osmWorld.ts` redan i `OsmPoi.chargerSource` och `tesla`. Använd kombinationen `kind === 'charger' && chargerSource === 'charging_station' && tesla === true`. Kontrollera ytan runt punkten innan en 11 meter bred station sätts ut. Samla laddpunkter från samma anläggning till ett objekt.
- För växthus behövs en bevarad byggnadstagg, exempelvis `building=greenhouse`. `OsmBuildingKind` saknar en egen växthustyp på denna gren. Ett område märkt `landuse=greenhouse_horticulture` är för grovt för att placera en enskild byggnad.
- En servicebil hör hemma vid en identifierad Tesla-verkstad, exempelvis en Tesla-taggad `shop=car_repair` eller en fordonshandlare med uttrycklig serviceinformation. Parsern behöver föra vidare den klassningen. Välj en fri parkeringsyta inom anläggningen och använd bilens fulla omslutande låda för frigång.
- Låt ett kartobjekt välja **en** byggnadsmodell. Kontrollera överlapp mot vägar och närliggande byggnader innan placering. Upprepade förekomster bör återanvända samma laddade resurs. Behåll växthusets egna glasmaterial om belysningskoden annars skulle skriva över alla fönster.

## Provmodeller – vad som ändrades och varför

| Basmodell → prov | Geometri och material |
|---|---|
| [Päronlunden](../vinterkit/byggnader/paronlunden.glb) → [skuggad villa](modeller/paronlunden-skuggad.glb) | Flygeltakets snöläpp har varierande överhäng. De små runda vindsfönstren har färre kantsegment. Kortväga omgivningsskuggning bakades in i puts, foder, snö och sockel. Mattare snö, oljade foder och mässing har skilda reflexer. |
| [Vit Roadster](../omloppsbanan/modeller/tesla-roadster-vit.glb) → [skuggad Roadster](modeller/roadster-vit-skuggad.glb) | Extra tvärsnitt formar fram- och bakskärmarna. Mindre kamerabackspeglar behöver färre segment. Kaross, grafit och däck får bakad kontaktskuggning. Klarare reflex i den vita lacken skiljer den från sidointagen. |
| [Cybertruck](../omloppsbanan/modeller/tesla-cybertruck.glb) → [satinstål](modeller/cybertruck-satinstal.glb) | Samma geometri. Stålets roughness ändras från 0,34 till 0,46 och metallic från 0,83 till 0,86. Det ger bredare reflexer över samma plana paneler. |

Skuggorna beräknas i Blender med 12 hemisfäriska strålar per provpunkt och maximal räckvidd 68 cm för villan och 23 cm för bilen. Återanvända moduler delar ett genomsnitt av upp till tre placeringar. Resultatet ligger i normaliserad RGBA8 `COLOR_0` på berörda primitiver. GLTFLoader aktiverar vertexfärgerna automatiskt. Bevara vertexfärgsstödet vid egna materialbyten. Fönstrens `WindowGlow` behåller sin egen emission. Skuggningen är statisk och beskriver närliggande geometri oavsett tid på dygnet.

## Återskapa och kontrollera

Kör från denna katalog i resursgrenens utcheckning. Blender 4.3.2 används för glTF-export och bakning.

```sh
blender -b --factory-startup --python-exit-code 1 -P bygg.py
blender -b --factory-startup --python-exit-code 1 -P provgeometri.py -- /tmp/vinterdepa-bakning
blender -b --factory-startup --python-exit-code 1 -P baka.py -- /tmp/vinterdepa-bakning
```

För Three.js-kontrollen, servera repots rot som statiska filer med projektets installerade `node_modules/three`. Öppna `/resources/julmodeller/vinterdepa/kontroll.html` och välj **Jämför modellerna**. Sidan laddar filerna med GLTFLoader, visar resultat och använder samma låga perspektivkamera för respektive före/efter-par. Från webbkonsolen returnerar `await measure()` dessutom bilderna som data-URL:er.

## Prestanda och visuellt resultat

[![Före och efter från samma körkamera](bilder/fore-efter.jpg)](bilder/fore-efter.jpg)

Three.js r170, WebGL2 i headless Chromium med ANGLE/SwiftShader (mjukvarurendering), 640 × 360, kantutjämning på. En modell i taget med samma ljus, miljökarta och kamera på 1,65 m höjd. Studiogolvet visas bara i bilderna. Fyra block per variant med växlande ordning, tre uppvärmningsbilder och åtta tidsprov per block. Varje prov mäter väggtid runt rendering och synkron pixelavläsning. Siffrorna omfattar alltså mer än en ren GPU-tidsstämpel.

| Prov | Trianglar före → efter | Draw calls | Median ms före → efter | P90 ms före → efter |
|---|---:|---:|---:|---:|
| Päronlunden | 31026 → 30966 | 70 → 70 | 205.20 → 205.05 | 248.4 → 245.4 |
| Vit Roadster | 7702 → 6876 | 6 → 6 | 65.95 → 62.35 | 74.3 → 79.4 |
| Cybertruck | 5976 → 5976 | 6 → 6 | 55.80 → 59.90 | 71.4 → 75.1 |

Villans GLB växer från 372 116 till 402 600 byte. Bakade vertexfärger tar 24 848 byte före GPU-drivrutinens eventuella justeringar. Roadsterns vertexfärger tar 17 628 byte, men färre spegelsegment minskar GLB-filen från 205 888 till 204 360 byte. Ingen av provmodellerna tillför bildtexturer, dynamiska skuggor eller ljuskällor.

Den isolerade mätningen visar i stort sett samma median för villan. Roadsterns median sjunker och P90 stiger. Cybertruckens median och P90 stiger trots identiska triangel- och draw-call-tal. Behåll därför varianterna valbara tills samma före/efter-par har körts på den bil och världsscen som ska användas. I bilen bör identisk rutt, synliga objekt, upplösning och kvalitetsnivå användas för båda körningarna. Jämför särskilt långsamma bildrutor. [Alla råvärden](matning.json)

| Ny resurs | Trianglar | Draw calls | Bredd × höjd × djup i meter |
|---|---:|---:|---|
| vinterstation | 2348 | 9 | 11.4 × 3.67 × 6.43 |
| vintervaxthus | 2182 | 5 | 3.86 × 4.06 × 6.45 |
| model-x-service | 6052 | 7 | 3 × 2.5 × 5.04 |

Dessa tal gäller en synlig modell i kontrollscenen. En ny anläggning eller bil som läggs till utöver befintliga objekt ökar scenens arbete. Vid ett modellbyte behöver den fulla världsscenen mätas på nytt.
