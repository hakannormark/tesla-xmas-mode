# Modulärt vinterbyggnadskit

75 fristående GLB-moduler för kartstyrda byggnader i Christmas Elonverse. Alla fem paketen har samma modulnamn och anslutningsmått. `nordic_timber` har faluröd träpanel, ljusa foder och snidade räcken. `stone_townhouse` har aprikosputs, profilerade stensocklar, välvda fönster och smidesräcken.

## Snödroppsjugend

`snowdrop_jugend` har salviagrön puts, stiliserade snödroppar i relief och varmt glas med böjda spröjs. Taket kan krönas med en glaskupol under ett spetsigt ärggrönt tak. Takkupans svängda front återkommer i alla tre exemplen.

| Vinterateljén · L-format hus | Snödroppslängan · tre våningar | Kopparhörnet · snedvinklat gathörn |
|---|---|---|
| [![Vinterateljén](bilder/vinterateljen.jpg)](bilder/vinterateljen.jpg) | [![Snödroppslängan](bilder/snodroppslangan.jpg)](bilder/snodroppslangan.jpg) | [![Kopparhörnet](bilder/kopparhornet.jpg)](bilder/kopparhornet.jpg) |

## Korsvirke och kanaltegel

`alpine_frame` har gräddputs mellan mörka ekbjälkar, diagonalstag i takfrisen, rombspröjs och en kupol med tre små snötak. `canal_brick` har blågrått tegel i förband, tvåfärgade valvstenar, takkupa med trappgavel och en skorsten med dubbla pipor.

| Almgården · L-format korsvirkeshus | Kanallängan · tre våningar | Kajhörnet · snedvinklat gathörn |
|---|---|---|
| [![Almgården](bilder/almgarden.jpg)](bilder/almgarden.jpg) | [![Kanallängan](bilder/kanallangan.jpg)](bilder/kanallangan.jpg) | [![Kajhörnet](bilder/kajhornet.jpg)](bilder/kajhornet.jpg) |

## Nordisk trästad och putsad stenstad

| L-format trähus | Trevånings radhuslänga | Snedvinklat stadshörn |
|---|---|---|
| [![L-format trähus](bilder/vinkelhuset.jpg)](bilder/vinkelhuset.jpg) | [![Radhuslänga](bilder/radhuslangan.jpg)](bilder/radhuslangan.jpg) | [![Stadshörn](bilder/stadshornet.jpg)](bilder/stadshornet.jpg) |

## Montering i Three.js

- Läs [manifestet](kit-manifest.json) och ladda modulerna relativt dess katalog. En enhet är en meter. Lokal X följer väggen, Y är upp och +Z pekar ut mot gatan. Varje GLB har identitetstransform vid origo. Måtten i manifestet avser hela geometrins omslutande låda, inklusive utstickande detaljer.
- För `wall_base_center` placeras origo mitt på segmentet, på våningens golvhöjd och i ytterväggens plan. Använd 4 m breda fasader och 2 m breda utfyllnader. Vid restmått kan segmentets alla moduler skalas lika längs lokal X. En våning är alltid 3,2 m. Vänd modulernas framsida mot polygonens utsida, även runt innergårdar.
- För `base_center` placeras pelarens mitt på väggarnas gemensamma hörn, en modul per hörn och våning. Den rundade profilen täcker skarven även vid sneda vinklar. Takkupor, skorstenar och kupoler har samma typ av pivot. Sätt skorsten och kupol lodrätt och sänk kupans bas i det sluttande taket tills takkonstruktionen sluter tätt.
- För `wall_crest_center` läggs takfoten i väggplanet vid översta våningens krön. Geringsanpassa yttersta takfotsmodulen vid varje riktningsändring. För ett utåtvänt hörn med innervinkel α förlängs framkanten längs X med lokalt Z gånger cot(α/2). Vid innerhörn blir förlängningen negativ. Se `miter_eave` i monteringsskriptet för hantering av båda ändarna och skalade segment. Själva takytan byggs från kartpolygonen.
- Varje modul har en mesh och en glTF-primitiv per använt material. Återanvänd material per **stilpaket och materialnamn** efter inläsning. `WindowGlow` har samma värden i alla fem paketen och kan delas globalt. Justera `material.emissiveIntensity` för dag och natt. Alla färger ligger i PBR-materialen och alla detaljer i geometrin.

## Återskapa filerna

Kör kommandona från den här katalogen med Blender 4.3.2. Det första skriver GLB-filerna och manifestet. Det andra läser in de exporterade GLB-filerna, monterar de nio exempelbyggnaderna och renderar bilderna.

```sh
blender -b --factory-startup --python-exit-code 1 -P bygg.py
blender -b --factory-startup --python-exit-code 1 -P montering.py
```
