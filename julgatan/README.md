# Julgatan

Fristående 200 m lång filmisk provkörning med fyra Tesla Semi. Gatan är fiktiv och använder varken GPS eller kartan. Den bygger på fem GLB-hus och karavanmodellen från main vid 7ec9a95. Hytten har röd lack i provet. Texturerna för granar, väg och dal är genererade för scenen.

Kör `npm ci`, `npm run build:julgatan` och `python3 -m http.server 4183 --bind 127.0.0.1 -d dist-julgatan`. Öppna [Julgatan](http://127.0.0.1:4183/dev/) eller [vyn med prestandamätare](http://127.0.0.1:4183/dev/?stats=1). Utdata i dist-julgatan är avsedda för en separat Pages Preview.

- Karavan följer täten snett framifrån. Gatunivå visar spår, reflektioner och lyktor på nära håll. Överblick visar hur byggnaderna möter vägen.
- Ett varv tar cirka 27 sekunder i 27 km/h. Paus låter dig byta kameravinkel vid samma position.
- Skuggor och ljus på snön bakas i en textur när gatan laddas. En shader lägger på rörliga ljuskäglor, bakljus och hjulskuggor. Fasaderna använder grupperad geometri, instansiering och avståndsgallring. Granarna använder korsade texturplan med alfaklippning. De kan se plana ut nära kameran.
- Tesla-profilen begränsar upplösningen till motsvarande 1280 × 720 pixlar och minskar snöfallet. Under 29 bilder/s sänks upplösningen stegvis. Mätaren visar bilder/s, ritanrop, trianglar och renderingsstorlek över tvåsekundersperioder.

## Kontroll på Mac

Chrome med Tesla-användaragent, 1152 × 648, Karavan. Efter 180 uppvärmningsbilder mättes 1 680 bildintervall med requestAnimationFrame och WebGL2-anrop inklusive instanser. Medelvärdet var 60,0 bilder/s. Median och p95 var 16,7 ms per bild och 100 ritanrop. Triangelantalet var 1 197 550 i median och 1 224 206 vid p95. Testet avser bara provgatan på dator. En riktig Tesla och den fullständiga GPS-världen har andra förutsättningar.
