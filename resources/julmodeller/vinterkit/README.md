# Modulärt vinterbyggnadskit

81 fristående GLB-moduler för kartstyrda byggnader i Christmas Elonverse. Alla fem paketen har samma 15 grundmoduler och anslutningsmått. `nordic_timber` har faluröd träpanel, ljusa foder och snidade räcken. `stone_townhouse` har aprikosputs, profilerade stensocklar, välvda fönster och smidesräcken.

## Mellanstora villor

| Villa | Grundplan | Förhandsbild |
|---|---|---|
| [Päronlunden · GLB](byggnader/paronlunden.glb) | 10 × 10 m. Varm puts och en flygel med vinklad entréfasad och sned gavel. | [![Päronlunden](bilder/paronlunden.jpg)](bilder/paronlunden.jpg) |
| [Vinterkajen · GLB](byggnader/vinterkajen.glb) | 10 × 10 m. Blågrått tegel och en asymmetrisk sidoflygel med indragen entré. | [![Vinterkajen](bilder/vinterkajen.jpg)](bilder/vinterkajen.jpg) |
| [Granbacken · GLB](byggnader/granbacken.glb) | 10 × 11 m. Faluröd träpanel och en framskjutande entré med fasat hörn. | [![Granbacken](bilder/granbacken.jpg)](bilder/granbacken.jpg) |

## Större villor

Tre friliggande villor med en huvudkropp i två våningar och en lägre flygel. Sadeltakets gavlar har runda vindsfönster. Grundplanerna nedan är ytterväggarnas största mått, exklusive taksprång och balkonger.

| Villa | Grundplan | Förhandsbild |
|---|---|---|
| [Lingonflygeln · GLB](byggnader/lingonflygeln.glb) | 14 × 12 m. Faluröd L-form med indragen entré i vinkeln mellan den låga flygeln och huvudgaveln. | [![Lingonflygeln](bilder/lingonflygeln.jpg)](bilder/lingonflygeln.jpg) |
| [Stjärnudden · GLB](byggnader/stjarnudden.glb) | 14 × 12 m. Salviagrön jugendvilla med en utskjutande salong, två sneda hörn och en bred front mot trädgården. | [![Stjärnudden](bilder/stjarnudden.jpg)](bilder/stjarnudden.jpg) |
| [Tallbacken · GLB](byggnader/tallbacken.glb) | 12 × 13 m. Korsvirkesvilla med en flygel i två förskjutna steg och entré på den indragna sidan. | [![Tallbacken](bilder/tallbacken.jpg)](bilder/tallbacken.jpg) |

`villor.py` läser vinterkitets GLB-moduler och bygger fasader och tak efter varje villas planform. För att återskapa villorna och deras bilder, kör `blender -b --factory-startup --python-exit-code 1 -P villor.py` i denna katalog.

## Större byggnader

Tre valbara GLB-byggnader kan användas direkt eller monteras om efter en annan kartpolygon. Grundplanerna nedan anges vid ytterväggen. Slutmodellerna inkluderar tak och utskjutande fasaddetaljer.

| Byggnad | Planform och våningar | Förhandsbild |
|---|---|---|
| [Fjällgården · GLB](byggnader/fjallgarden.glb) | 36 × 24 m. Tre våningar korsvirke kring en öppen U-formad gård. Balkongerna vetter in mot gården. | [![Fjällgården](bilder/fjallgarden.jpg)](bilder/fjallgarden.jpg) |
| [Polarsaluhallen · GLB](byggnader/polarsaluhallen.glb) | 40 × 16 m. Två våningar i kanaltegel med öppna arkader, indragna butiksfronter och en rad takkupor. | [![Polarsaluhallen](bilder/polarsaluhallen.jpg)](bilder/polarsaluhallen.jpg) |
| [Vinterpalatset · GLB](byggnader/vinterpalatset.glb) | 27 × 19 m. Fyra våningar i nordisk jugend med avskuret gathörn och burspråk mot korsningen. | [![Vinterpalatset](bilder/vinterpalatset.jpg)](bilder/vinterpalatset.jpg) |

En öppen arkad (`ground_arcade_4m`) och ett brett salfönster (`upper_hall_4m`) ingår i korsvirke, kanaltegel och snödroppsjugend. Alla sex delar finns i manifestet och använder 4 × 3,2 m fasadmått. Återkommande delar använder glTF-tillägget `EXT_mesh_gpu_instancing` i de tre byggnadsfilerna. Kör `montering.py -- --public-only` med Blender för att enbart bygga om dessa tre.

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

Kör kommandona från den här katalogen med Blender 4.3.2. Det första skriver GLB-filerna och manifestet. Det andra läser in de exporterade GLB-filerna, monterar de tolv exempelbyggnaderna och renderar bilderna.

```sh
blender -b --factory-startup --python-exit-code 1 -P bygg.py
blender -b --factory-startup --python-exit-code 1 -P montering.py
```
