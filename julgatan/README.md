# Julgatan

Julgatan är en fristående 200 m lång filmisk provkörning med fyra Tesla Semi. Gatan är fiktiv och använder varken GPS eller kartan. Karavanmodellen kommer från main vid 7ec9a95. Fyra fasader i en gemensam textur kombineras med en eller två våningar, indragna dörrar, fönsterbleck och snöklädda sadeltak. Hytten har röd lack i provet. Texturerna för butiker, granar, väg och dal är genererade för scenen.

Använd Node.js 22 och Python 3. Kör `npm ci` i projektroten, `npm run build:julgatan` och `python3 -m http.server 4183 --bind 127.0.0.1 -d dist-julgatan`. Öppna [Julgatan](http://127.0.0.1:4183/dev/) eller [vyn med prestandamätare](http://127.0.0.1:4183/dev/?stats=1). Den lokala sökvägen `/dev/` gäller bygget i `dist-julgatan`. På den publika sajten leder `/dev/` till [vintervärlden](https://christmas-elonverse.pages.dev/).

- Karavan följer täten snett framifrån. Gatunivå visar spår, reflektioner och lyktor på nära håll. Överblick visar hur byggnaderna möter vägen. Vägkant placerar kameran vid snövallen och flyttar den till nästa plats efter 81 meter.
- På trottoarerna går vinterklädda fotgängare och vinkar åt karavanen. Vid några butiker står kälkar med paket. Kroppsdelarna ritas i instanser med animerade leder och mjuka kontaktskuggor. Figurer mer än 65 meter bakom kamerans position längs gatan hoppas över. När första lastbilen passerar stiger gnistor från lyktorna och ett varmt ljus sprider sig över snön.
- Ett varv tar cirka 27 sekunder i 27 km/h. Paus låter dig byta kameravinkel vid samma position.
- Skuggor och ljus på snön bakas i en textur när gatan laddas. En shader lägger på rörliga ljuskäglor, bakljus och hjulskuggor. Butikerna och karavanen använder instansiering. Hjulens rotation följer körsträckan. Ljus från lyktorna rör sig över lacken och pudersnö virvlar upp bakom däcken. Granarna använder korsade texturplan med alfaklippning. De kan se plana ut nära kameran.
- Tesla-profilen begränsar upplösningen till motsvarande 1280 × 720 pixlar och minskar snöfallet. Under 29 bilder/s sänks upplösningen stegvis. Mätaren visar bilder/s, ritanrop, trianglar och renderingsstorlek över tvåsekundersperioder.

## Kontroll på Mac

Chrome med Tesla-användaragent, 1152 × 648, Karavan. Efter 180 uppvärmningsbilder mättes 1 680 bildintervall med requestAnimationFrame och WebGL2-anrop inklusive instanser. Kör `node julgatan/benchmark.mjs` från projektroten med den lokala servern igång och Google Chrome installerat. Paketet `playwright-core` ingår i `npm ci`.

| Mätvärde | Första provgatan f1ec38d | Butiker 625860e | Publik och ljus |
| --- | ---: | ---: | ---: |
| Bilder/s | 60,0 | 60,0 | 60,0 |
| Bildtid median / p95 i ms | 16,7 / 16,7 | 16,7 / 16,7 | 16,7 / 16,7 |
| Ritanrop median / p95 | 100 / 100 | 45 / 45 | 51 / 51 |
| Trianglar median / p95 | 1 197 550 / 1 224 206 | 383 806 / 383 806 | 409 776 / 413 404 |

Testet avser provgatan på dator. En riktig Tesla och den fullständiga GPS-världen har andra förutsättningar.

[Öppna vintervärlden](https://christmas-elonverse.pages.dev/?demo=1)
