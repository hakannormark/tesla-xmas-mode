# Adventshamn

Åtta valfria, statiska byggnadsmodeller för Vintervärlden. Gigafactory Advent är en egen gestaltning inspirerad av Teslas industriarkitektur. Alla GLB-filer är fristående, har Y uppåt och använder meter som längdenhet.

| Modell | Förhandsbild |
|---|---|
| **Tesla Gigafactory · Advent**<br>En julig fabrikstolkning med en 62 meter lång produktionshall, utskjutande glasatrium, fyra lastportar, taklanterniner och solpaneler. En grankrans markerar personalentrén.<br>[Hämta GLB](modeller/tesla-gigafactory-advent.glb) | [![Tesla Gigafactory · Advent](bilder/tesla-gigafactory-advent.jpg)](bilder/tesla-gigafactory-advent.jpg) |
| **Urmakarvillan**<br>En låg putsad villa med ett infällt hörntorn. Urtavlans timstreck och visare är modellerade i relief.<br>[Hämta GLB](modeller/urmakarvillan.glb) | [![Urmakarvillan](bilder/urmakarvillan.jpg)](bilder/urmakarvillan.jpg) |
| **Julbokhandeln**<br>Två sammanbyggda gavlar, djupa skyltfönster med böcker och en grön fris med förgyllda bokstäver.<br>[Hämta GLB](modeller/julbokhandeln.glb) | [![Julbokhandeln](bilder/julbokhandeln.jpg)](bilder/julbokhandeln.jpg) |
| **Skepparstugan**<br>En sjöbod med ett tak format som ett uppochnedvänt båtskrov, böjd stävlist och rund hyttventil över dörren.<br>[Hämta GLB](modeller/skepparstugan.glb) | [![Skepparstugan](bilder/skepparstugan.jpg)](bilder/skepparstugan.jpg) |
| **Lotshuset**<br>Ett blått bostadshus sammanbyggt med ett randigt fyrtorn. Den varma fyrlyktan omges av ett öppet gånggalleri.<br>[Hämta GLB](modeller/lotshuset.glb) | [![Lotshuset](bilder/lotshuset.jpg)](bilder/lotshuset.jpg) |
| **Saffranskvarnen**<br>Bostadskvarn med kalkputs, tegelband och fyra genombrutna galler­vingar.<br>[Hämta GLB](modeller/saffranskvarnen.glb) | [![Saffranskvarnen](bilder/saffranskvarnen.jpg)](bilder/saffranskvarnen.jpg) |
| **Kransvillan**<br>Salviagrön alpstuga med svarvade balkongdockor, girlang och röda bär i fönsterlådorna.<br>[Hämta GLB](modeller/kransvillan.glb) | [![Kransvillan](bilder/kransvillan.jpg)](bilder/kransvillan.jpg) |
| **Stjärnkikarstugan**<br>En liten blå stuga med runt observationsrum, falsad kopparkupol och stjärnkikare.<br>[Hämta GLB](modeller/stjarnkikarstugan.glb) | [![Stjärnkikarstugan](bilder/stjarnkikarstugan.jpg)](bilder/stjarnkikarstugan.jpg) |

## Bearbetning

Öppna en GLB med **File → Import → glTF 2.0** i Blender. För att ändra grundformerna och generera alla åtta modeller på nytt kan du köra följande kommando från katalogen med Blender 4.3.2. Filerna skrivs till `modeller/`.

```sh
blender -b --factory-startup -P skulptera.py
blender -b --factory-startup -P vinterhus.py
```
