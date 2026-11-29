# Vinterateljén

Sex fristående modeller i meterskala. Varje GLB har Y uppåt och innehåller sina egna material. Förhandsbilderna visar samma exporterade modeller i studiobelysning. Fordonen levereras i en statisk pose.

| Modell | Förhandsbild |
|---|---|
| **Mandelbageriet**<br>En gräddfärgad bagarstuga med hallonröd baldakin, rund bakugn och en takkupa som sticker upp ur snön.<br>[Hämta GLB](modeller/mandelbageriet.glb) | [![Mandelbageriet](bilder/mandelbageriet.jpg)](bilder/mandelbageriet.jpg) |
| **Stjärnvaktarens torn**<br>En vriden spira med kopparfalsar kröner det blå tornet. Ett galleri följer den runda väggen under de övre fönstren.<br>[Hämta GLB](modeller/stjarnvaktarens-torn.glb) | [![Stjärnvaktarens torn](bilder/stjarnvaktarens-torn.jpg)](bilder/stjarnvaktarens-torn.jpg) |
| **Mossgläntan**<br>Ett lågt skogshus med rotformade verandastöttor och ett eget litet trädgårdsrum.<br>[Hämta GLB](modeller/mossglantan.glb) | [![Mossgläntan](bilder/mossglantan.jpg)](bilder/mossglantan.jpg) |
| **Julpostens strömlinje**<br>En petrolblå postbil med rundat lastskåp, emaljerat brevmärke och separata strålkastarhus.<br>[Hämta GLB](modeller/julpostens-stromlinje.glb) | [![Julpostens strömlinje](bilder/julpostens-stromlinje.jpg)](bilder/julpostens-stromlinje.jpg) |
| **Polarskenskupén**<br>En låg lingonröd kupé med välvd vindruta, tunna mässingslister och skärmar som följer hjulen.<br>[Hämta GLB](modeller/polarskenskupe.glb) | [![Polarskenskupén](bilder/polarskenskupe.jpg)](bilder/polarskenskupe.jpg) |
| **Vinternattssläden**<br>En öppen lacksläde med uppsvängda medar, sammetsklädd sits och guldrankor längs skrovet.<br>[Hämta GLB](modeller/vinternatts-slade.glb) | [![Vinternattssläden](bilder/vinternatts-slade.jpg)](bilder/vinternatts-slade.jpg) |

## Bearbeta en modell

Öppna den valda GLB-filen i Blender med **File → Import → glTF 2.0**. Modellernas delar har namn så att glas, tak, hjul och inredning går att välja separat.

Grundformerna är skapade i Blender 4.3.2. För att ändra kurvor, loftprofiler eller färgpaletter och generera hela serien på nytt, kör kommandot från den här katalogen. Det skriver de sex GLB-filerna i `modeller/`.

```sh
blender -b --factory-startup -P skulptera.py
```
