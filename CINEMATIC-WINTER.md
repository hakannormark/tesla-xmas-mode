# Filmisk vinter i Christmas Elonverse

Experimentet utgår från `main` vid `7ec9a95eb59e45cbadfe68cd03f731ebdc80d7a0`. Öppna `/dev/?demo=1` för Ludvika eller `/dev/` för GPS. **Visa original** och **Visa vinter** laddar om sidan och startar om standarddemon. En egen ritad rutt eller den aktuella positionen i demon överförs inte. Båda använder samma sparade inställningar. Använd en ny webbläsarprofil för att jämföra standardvärden.

## Världen

- Blå skymning är nytt standardval. Ljusare dis, dämpat norrsken, varma glas och mjukare strålkastarljus gör vägen tydligare. Sparade himmelsval gäller fortfarande.
- Vägens shader använder OSM-bredd, körfält och längd i meter för packade spår, slask och iskristaller. Spåren tonas ut i korsningar. Snövallarna varierar längs vägkanten. Spåren är en visualisering av vägbanan.
- Granar använder två snötäckta silhuetter från Julgatan. De instansieras på tre korsade plan, två bortom 95 m från kartans lokala origo. Vid närbild kan grenarna upplevas platta. Björkar har förgrenade kronor. Dekorativa väggranar placeras med kontroll mot vägar, hus och vatten. Lyktstolpar har ljusslingor. En instansierad miljö och ett gemensamt punktmoln ger ljus kring entréer, lyktor och grantoppar. När släden rör sig inom 14 meter glöder ljusen upp och klingar av under 4,2 sekunder.
- Spelbara Tesla-fordon, släden, karavanen och kartans befintliga positions- och höjdberäkning används. Vinterstationen kräver en Tesla-märkt laddstation och fri yta. Servicebilen placeras inte automatiskt vid laddare. Växthus kräver klassad byggnad och lämpliga mått. Kartan använder Tesla-märkta byggnader för Gigafactory. Utsmyckning, fasader och bakgrundsberg är konstnärliga tolkningar.
- Modellbibliotekets skuggade Päronlunden finns redan som `public/models/houses/paronlunden.glb` med samma Git-objekt som i Vinterdepån. På avstånd bakas husens fasadfärger, riktat ljus och varma fönster till delad geometri per mall. Små trianglar utelämnas, vilket kan ge mindre detaljförluster. Växthus behåller sina material. Växling sker kring 82 m på begränsad GPU och 130 m annars, med 6 m marginal åt båda håll.
- Tesla börjar i Eco med högst 1280 × 720 bildpunkter i motsvarande pixelbudget. Kontaktskuggor ersätter ett separat skuggpass. Ultra kan väljas i inställningarna. Vid över 35 ms i snitt per 2,5 s sänks effekter och upplösning stegvis till 85 eller 72 procent. Fyra perioder under 23 ms krävs för ett återhämtningssteg.

## Julgatan i kartvärlden

[Öppna kartdemon](https://experiment-cinematic-winter.christmas-elonverse.pages.dev/dev/?demo=1) eller [jämför med den fristående Julgatan](https://experiment-julgatan.christmas-elonverse.pages.dev/dev/). Kartvärlden delar gran- och spårtexturer med provgatan. Spåren följer kartvägens körfält och tonas ned i korsningar. Karavanens GLB har röd lack, rimfrost och reflekterande rutor i både trafik och karavan. Hus och människor följer fortfarande kartvärldens befintliga system.

I inställningarna under Julmagi & Händelser kan du starta Starlink. Tryck på ett ljus i tåget för 25 grundpoäng en gång per passage. Flyg, önskestjärnor och djur har prioritet vid överlapp. Satellitträffar beräknas bara vid tryck. Rymdbio höjer blicken och vidgar synfältet under himmelsvisning i följläge. Månen tonas ned under filmen. Manuell kamera och kartvy får behålla sitt utsnitt.

## Bygg och jämför

Kör från projektroten med bascommitten tillgänglig lokalt.

```sh
npm ci
npm run build:comparison
npm run preview -- --port 4173
```

Kör i ett andra terminalfönster med Google Chrome installerat.

```sh
npm install --no-save --package-lock=false playwright-core@1.66.1
node benchmark-winter.mjs
node test-winter.mjs
```

Mätningen använder headless Chrome på Mac med Tesla-identifikation, 1152 × 648, standardinställningarna för varje version, släde och FSD-vy i Ludvika vid 34 km/h. Externa data och API-anrop blockeras. Efter 180 uppvärmningsbilder och en skärmbild mäts 480 bildintervall med requestAnimationFrame och WebGL2-anrop inklusive instanser och extra renderingspass. Skärmbilder sparas i systemets temporära mapp. Resultaten omfattar körning efter uppvärmning. Fysisk Tesla, längre körning och kallstart behöver mätas separat.

| Mätvärde | Original | Filmisk vinter |
| --- | ---: | ---: |
| Bilder/s | 60,0 | 60,0 |
| Bildtid median / p95 i ms | 16,7 / 16,7 | 16,7 / 16,8 |
| Ritanrop median / p95 | 1 234 / 1 277 | 848 / 923 |
| Trianglar median / p95 | 2 062 444 / 2 077 160 | 1 210 005 / 1 273 921 |

Medianen sjönk 31 % för ritanrop och 41 % för trianglar. Båda nådde bildskärmens 60 Hz. En skild kontroll med simulerad GPS (60.126399, 15.175947) och nätverk gav Spelmansvägen följt av Nissbovägen via OpenStreetMaps reservanrop efter HTTP 502 från Overpass.

Funktionstestet kör Ludvikademon i 15 km/h med svensk språkinställning. Det trycker två gånger på satellittåget, kontrollerar poäng, videons bildbredd och förflutna speltid, stänger filmen och öppnar originalet. Klickpositionen förutsätter standardkameran och den aktuella demorutten. En separat GPS-kontroll fick HTTP 200 från OpenStreetMap och visade Spelmansvägen följt av Nissbovägen.

## Publicering

Använd endast en Cloudflare Pages Preview för experimentbranchen. Jämförelsebygget använder värdens rot för delade resurser och leder besökare till /dev/. Förhandsvisningen kör flygfunktionen och har inaktiverad lagring av statistik och gilla-markeringar. Produktionskommandot i package.json riktar sig till main och ska inte användas för detta bygge.
