# Filmisk vinter i Christmas Elonverse

[Kör med GPS](https://christmas-elonverse.pages.dev/?gps=1) · [Testa i Ludvika](https://christmas-elonverse.pages.dev/?demo=1) · [Starta Rymdbio](https://christmas-elonverse.pages.dev/?demo=1&cinema=1&cinemaSurface=sky) · [English overview](README.md)

## Välj körläge

Den filmiska vintervärlden är standard på [startsidan](https://christmas-elonverse.pages.dev/). Tesla öppnar körvyn direkt. Tillåt platsåtkomst i webbläsaren för GPS. Ett streck i hastighetsmätaren betyder att farten är okänd. Vid behov väljer du **Försök igen GPS**.

Ludvika använder medföljande kart- och ruttdata. Välj **Byt rutt** för att prova exempelvis Westminster, ange adresser eller välja punkter på kartan. De alternativen kräver nätåtkomst. Om körvägen inte går att hämta fortsätter den pågående körningen. Välj **Till GPS** för att lämna demon.

[Originalvärlden](https://christmas-elonverse.pages.dev/original.html) byggs från `7ec9a95eb59e45cbadfe68cd03f731ebdc80d7a0`. Växla på startkortet eller i inställningarna. Ett byte i inställningarna laddar om sidan och startar GPS eller standarddemon. En vald specialrutt och körposition förs inte över. De fem [klassiska lägena](https://christmas-elonverse.pages.dev/klassisk.html) finns på en separat sida. Den gamla publika länken `/dev/` leder till startsidan.

## För utvecklare

- [Driftkontroll och regressionstester](#driftkontroll-och-regressionstester)
- [Bygg och jämför](#bygg-och-jämför)
- [Publicering](#publicering)
- [Modellbiblioteket i Vinterdepån](https://github.com/hakannormark/tesla-xmas-mode/blob/resources/julmodeller/resources/julmodeller/vinterdepa/README.md) ligger på grenen `resources/julmodeller`. Vanliga byggen använder filerna i `main`.

Mätningarna nedan gjordes vid olika utvecklingssteg. Jämför värden inom samma test och profil. Resultaten från Chrome på dator ger ingen garanti för bildfrekvens eller minnesåtgång i en fysisk Tesla.

## Världen

- Blå skymning är standard. Ljusare dis, två rörliga norrskensgardiner, varma glas och mjukare strålkastarljus gör vägen tydligare. Sparade himmelsval gäller fortfarande.
- Vägens shader använder OSM-bredd, körfält och längd i meter för packade spår, slask och iskristaller. Spåren tonas ut i korsningar. Snövallarna varierar längs vägkanten. Spåren är en visualisering av vägbanan.
- Granar använder två snötäckta silhuetter från Julgatan. Upp till 32 granar inom 72 m från kartans lokala origo får nio lager av utstickande grenar med bakad skuggning över två korsade plan. Övriga granar har tre korsade plan, två bortom 95 m. Detaljnivån väljs när kartområdet byggs. På nära håll kan enskilda grenar fortfarande se platta ut. På dekorerade närgranar sitter ljuspunkterna på grenarnas ytterdelar. Övriga dekorerade granar inom 100 m får en spiral av 78 ljuspunkter. Trädtopparna deltar i ljusvågen när julmagin aktiveras. Björkar har förgrenade kronor. Dekorativa väggranar placeras med kontroll mot vägar, hus och vatten. Lyktstolpar har ljusslingor. En instansierad miljö och ett gemensamt punktmoln ger ljus kring entréer, lyktor och grantoppar. När släden rör sig inom 14 meter glöder ljusen upp och klingar av under 4,2 sekunder.
- Spelbara Tesla-fordon, släden, karavanen och kartans befintliga positions- och höjdberäkning används. Vinterstationen kräver en Tesla-märkt laddstation och fri yta. Servicebilen placeras inte automatiskt vid laddare. Växthus kräver klassad byggnad och lämpliga mått. Även större byggnader kan få en Giga Texas-fasad enligt [reglerna för fasadbio](#giga-texas-fasadbio-och-sikt). Utsmyckning, fasader och bakgrundsberg är konstnärliga tolkningar.
- Modellbibliotekets skuggade Päronlunden finns redan som `public/models/houses/paronlunden.glb` med samma Git-objekt som i Vinterdepån. På avstånd bakas husens fasadfärger, riktat ljus och varma fönster till delad geometri per mall. Små trianglar utelämnas, vilket kan ge mindre detaljförluster. Växthus behåller sina material. Växling sker kring 82 m på begränsad GPU och 130 m annars, med 6 m marginal åt båda håll.
- Tesla och mobil börjar normalt i Eco med högst 1280 × 720 bildpunkter i motsvarande pixelbudget. Kontaktskuggor ersätter ett separat skuggpass. Ultra kan väljas i inställningarna. Vid över 35 ms i snitt per 2,5 s sänks effekter och upplösning stegvis till 85 eller 72 procent. Fyra perioder under 23 ms krävs för ett återhämtningssteg.

## Julgatan i kartvärlden

[Öppna kartdemon](https://christmas-elonverse.pages.dev/?demo=1). Den fristående [Julgatan](julgatan/README.md) kan byggas lokalt med `npm run build:julgatan`.

### Butiker och publik i kartan

Under **Husmodeller → Alla nya** används fyra fasader i en eller två våningar på ett urval av kompakta hus inom 140 m från kartans lokala origo. Fasaderna är julkulisser. De anger inte att en butik finns på adressen. Byggnadens läge, mått och orientering hämtas från kartans byggnadsytor och närmaste väg. Formen är en rektangulär approximation. Kyrkor, Tesla-byggnader, växthus och väderkvarnar behåller specialmodellerna. Byggnadens mål för julklappar följer det nya taket. Fönstren lyser upp vid infart, ljusslingorna längs takfoten följer ljusshowen och skorstenarna delar kartans rökpartiklar.

Julgatan och kartan använder samma geometri för fasader och vinterklädda figurer. Kartan bakar omgivningsljus i tak och detaljer, delar fasadtexturen mellan instanser och anpassar skuggor och ljusfläckar till terrängens lokala lutning. Vid gatlyktor reserveras gångyta med avstånd till bland annat vägar, hus, vatten och granar. Figurerna stannar och vinkar när fordonet närmar sig. Högst åtta på begränsad GPU och fjorton annars visas inom 49 m. Fem instansgrupper uppdateras högst 30 gånger per sekund. Figurerna är dekorativa. Starlink, flyg, önskestjärnor och djur behåller sina egna tryckytor.

I inställningarna under Julmagi & Händelser kan du starta Starlink. Tryck på ett ljus i tåget för 25 grundpoäng en gång per passage. Flyg, önskestjärnor och djur har prioritet vid överlapp. Satellitträffar beräknas bara vid tryck. Rymdbio höjer blicken och vidgar synfältet under himmelsvisning i följläge. Månen tonas ned under filmen. Manuell kamera och kartvy får behålla sitt utsnitt.

## Dalen och snövallarna

Blå kväll och midnatt använder Julgatans dalbild i himmelns shader. Bilden speglas i fyra bågar. Skogskanten följer den främre bergsryggen och avlägsna fönster blinkar i ett gemensamt punktmoln. Bergen är en dekorativ bakgrund och återger inte ortens faktiska silhuett. Dag och Cyber 2099 behåller de tre bergslagren. Vid Rymdbio och förstärkt norrsken dämpas bakgrunden.

Snövallarna har sex tvärsnittspunkter med bakad skuggning. Längs vägen används tätare sektioner nära kartans origo. Höjd och sidoläge varierar över vallen. Vallen sänks vid korsningar, utplacerade övergångsställen och vägsegmentens ändar. Broar och tunnlar med kartmarkering undantas. Testet i test-snowbanks.mjs kontrollerar en sluttande fyrvägskorsning, en dubbel vägpunkt, ytornas riktning, broar, övergångsställen, grengeometri och granbelysning.

## Släden och renarna

Välj släden och öppna **Inställningar → Filmisk**. De första nio sekunderna visar ekipaget snett bakifrån. Vid stillastående kan vilokameran ta över. Kontrollera snöflingan, mässingslisterna och ljusen längs slädens sidor. De sju renarna har fått nya kroppsformer, horn, selar och justerade benrörelser.

Släden svävar även i vila. Tio mjuka skuggor under slädkorgen, medarna och renarna följer lokala lutningar och blir bredare och svagare med höjden. De är förenklade projektioner som kan klippa vid branta lutningsbyten. De ritas i ett anrop. Återkommande delar på renar och tömmar delar instanser som följer de animerade lederna. Kroppsdelar med formanimation behåller sin egen geometri.

## Gatlyktor, snö och skymning

Kör förbi lyktorna på Spelmansvägen i FSD-vy och byt sedan till Filmisk. Under skymningen skiljer ett blått dis de närmaste husen från kvarteren bakom. Slädens röda lack har högre ytsträvhet. Gatlyktorna har en varm kärna och en bredare ljusgård som förstärks när släden passerar.

Vägmaterialet tar emot upp till fyra lyktpositioner inom 42 meter. Reflexerna följer vägens lokala lutning, kameran, hjulspåren och slasket. De tonas ned när en lykta lämnar urvalet. Vid byte av GPS-origo följer reflexerna med kartan. Beräkningen är en approximation som saknar skymning från passerande fordon. Den kräver mer arbete per synlig vägpixel men inga extra renderingspass. Dagsljus dämpar effekten.

När ett kartområde byggs bakas gatlyktornas ljus in i snövallarna med en byte per hörnpunkt. Testet för ljuset kontrollerar bland annat gränser mellan sökrutor, uppdatering av kartan och förflyttning av GPS-origo.

## Butiker, karavan och spår i snön

Vid butikerna har jag lagt till markiser med snökant, entrélyktor och takkupor på de brantare taken. Takkuporna och markiserna ingår i butikens befintliga geometri. En sammanhängande snökant ersätter 19 överlappande klot per tak. Inom 90 m från kartområdets mitt får butikerna även istappar och korta gångspår i snön. Spåren följer markens lokala lutning och slutar vid kartans vägar, hus och vatten. De är dekorativa och visar inga verkliga gångvägar. En del avtryck kan döljas av snövallar.

Björkar och stenar inom 95 m kan få bärbuskar med bakad ljussättning. Buskarna delar geometri och ritas i en instansgrupp. Snön över stenarna och kring snögubbarna använder samma material och geometri som drivorna.

Välj **Inställningar → Julkaravan** med GLB-fordon aktiva. Två punktmoln följer dragbil och släp var för sig. De ger strålkastarna och släpets 126 lampor en varm ljusgård som tonas ut mellan 34 och 76 m. Karavanens äldre fordonsmodell behåller sina tidigare ljus.

## Trottoarer och ljusslingor

Se Spelmansvägen i FSD-vyn. Gångytorna har kantsten, spår i packad snö och varma ljusfläckar under stolparna. Längs längre sträckor promenerar personer som stannar och vinkar. De delar tidigare instansgrupper med åskådarna. Skuggorna under de interaktiva snögubbarna följer marklutningen och blir svagare när snögubbarna hoppar.

När nya OSM-data hämtas läses sidewalk, sidewalk:both, sidewalk:left och sidewalk:right i vägens nodordning. Märkning med no eller separate stänger av den dekorativa remsan på den sidan. Separat kartlagda gångvägar återges inte av den här funktionen. När sidouppgifter saknas, bland annat i den lokala demon, används närhet till byggnader inom 27 meter på utvalda lokalgator. Tunnlar, broar och större vägar hoppas över. Gångytorna är en visuell tolkning. Privata infarter och andra objekt som saknas i vägunderlaget kan inte få egna avbrott.

Planeringen körs i delar. Varje remsa kontrolleras mot kartans vägar, hus, vatten, träd och laddplatser. För Tesla-profilen används 115 m radie och högst 220 provpunkter. Högst 24 ljusslingor läggs till per kartområde. Kantsten, gångytor och kablar delar geometri. Lamporna ligger i ett gemensamt punktmoln som lyser upp nära släden och tonas ut mellan 58 och 110 meter. Gångspåren ligger i en återanvänd textur.

## Entréer mot trottoaren

Butiker inom 90 meter kan få en skottad gång på upp till 12 meter till trottoarens ytterkant. Den använder samma geometri och material som trottoaren. Ljuset från entrén, spåren och de upphöjda kanterna bakas in i underlaget. Riktningen kontrolleras mot gatan och gångens bredd mot kartans hinder. Om ingen anslutning passar visas i stället korta fotspår där marken är fri. Gångarna är dekorativa. Testet i test-pavement.mjs kontrollerar anslutningens riktning, blockering och geometri.

## Fönsterljus och karavanens reflexer

När kartan byggs får varje byggjobb en egen ljuskarta på 384 × 384 pixlar över 288 × 288 meter. Två kanaler lagrar varmt ljus från fasader och lyktor samt mjuka skuggor längs husgrunder och under granar. Byggnaderna följer OSM-konturerna. Fönsterljusets fördelning är en visuell uppskattning. Snön och vägen läser var sitt prov per pixel. Vid byte av GPS-origo följer den aktiva ljuskartan med den gamla geometrin tills nästa karta är klar.

Högst två lastbilar inom 85 meter ger rörliga strålkastarreflexer och rött sidoljus på vägen. Karavanen har företräde framför mötande bakgrundstrafik. Reflexerna följer lastbilens riktning och vägens fukt, med ungefärliga mått för släpet. De kräver inga extra renderingspass.

Önskestjärnorna använder en gemensam textur med glans och ljuskärna. Varje stjärna kostar ett ritanrop i stället för två. Ett klick i demot gav 25 Julmagi med oförändrad träffyta.

## Snöstruktur, butiksentréer och skorstensrök

En periodisk textur på 128 × 128 pixlar bakas en gång vid start. De fyra kanalerna innehåller snöhöjd, lutning i två riktningar och iskorn. Den upptar 64 KiB före mipmap-nivåerna och kräver ingen nedladdning. Tak, snövallar och mark delar den. På vägar bryter den upp hjulspårens kanter medan den gamla spårtexturen ligger kvar för den packade snön. Testet kontrollerar att lutningarna stämmer med höjden även över kanterna.

Butiksentréerna får varmt ljus från lyktorna och en krans med rosett och kulor i husets befintliga geometri. Dalen får en svag varm disrand vid skymning som tonas bort vid filmvisning. Fyra punkter per skorsten får fasta startpositioner. En vertexshader sköter vind, expansion och uttoning upp till 155 meter från släden. Det sparar en uppdatering av positionsbufferten per bild.

## Westminster och minnesgränsen för fasader

På 4a74815 kraschade Chrome på Mac med Playwrights Pixel 7-profil efter byte från Ludvika till Westminster i 34 km/h. JavaScript-heapen växte från 316 MiB till 1 547, 2 386 och 3 727 MiB före kraschen. Chrome HeapProfiler visade stora allokeringar i appendTransformedModularPart under stepPhase1Buildings. Väggmodulerna kopierades våning för våning till växande listor med koordinater och normaler.

Varje kartbygge reserverar nu högst 180 000 hörn för de kopierade fasadmodulerna på mobil och Tesla, 650 000 på dator. Före kopiering räknas den största möjliga kostnaden för hela huset inklusive takdetaljer, hörn och dubbla arkader. Hus utanför 100 respektive 180 meter eller över gränsen använder befintlig enklare geometri med OSM-konturen. Mobil använder samma resurssnåla profil som Tesla. Sparat kvalitetsval gäller fortfarande. Ruttnamnet ligger ovanför knapparna på smala skärmar.

Efter ändringen gav samma test 114 MiB i Ludvika och som mest 157 MiB i stickprov var 2,5 sekund under 30 sekunder efter ruttbytet. Värdena avser performance.memory.usedJSHeapSize i Chrome med --enable-precise-memory-info. De omfattar inte allt grafikminne, separata workers eller hela webbläsaren. Fysisk telefon återstår att testa.

Kör `node test-westminster.mjs http://127.0.0.1:4173/` mot det lokala produktionsbygget. Lägg till `--desktop` för datorprofilen. Testet använder livekartor och OSRM, ökar farten till 90 km/h efter ruttbytet och kontrollerar även GPS-knappen. Gränsen 650 MiB är ett regressionstest för den observerade kraschen och ingen garanti för telefonens kapacitet.

## Tidigare kartvisning

När kartdata kommer visar vintervärlden nya hus med förenklade väggar, snötak och upplysta fönster direkt från byggnadskonturerna. Gamla hus ligger kvar under områdesbytet. När det nya området tar över visas de enkla husen bara i bakgrunden och där en husmodell fortfarande laddas. Om filen uteblir står huset kvar. Extrapasset använder ett gemensamt indexerat nät och väljer bort mycket komplexa konturer. Bakgrundshusen är visuella tills de ingår i det detaljerade området.

Mobilprofilens första Ludvikakarta har 52 detaljerade och 56 extra hus, med 740 trianglar för de extra husen. Husens identitet följer platsen i stället för avståndsordningen. Det kan ändra vilken fasad ett hus fick i äldre versioner. Upp till 180 extra hus hämtas ur redan mottagna data. Det lokala kartfönstret förnyas vid 88 meter från mitten mot tidigare 165. Livekartan begär nästa område efter 70 meter framåt förbi mitten mot tidigare 150, med minst sju sekunder mellan anrop. Det kan öka datatrafiken. Demorutter följer vägens kurvor vid val av nästa område. GPS använder färdriktningen. Träd, lyktor och övergångsställen nära kartans mitt prioriteras. Kartdata måste fortfarande nå webbläsaren innan första området kan visas.

## Flygande Roadster

På 8040991 laddades flying-roadster.glb men gatans dimma färgade hela bilen grå. På en stående mobil hamnade den dessutom bakom gatuskylten som fångade tryck. Flygmodellen använder nu ett eget avståndsberoende blådis och två blå motorstråk i ett gemensamt nät med åtta trianglar per synlig bil. Vägfordonen behåller sin ljussättning.

I följeläget anpassas bilens visade höjd till gatuskylt och reglage. Flygets kompassriktning och rapporterade höjd i detaljkortet är oförändrade. Fri kamerarotation, kartvy och filmvisning använder ordinarie projektion. Flyg utanför synfältet flyttas inte till mitten. Vid avbrott i flygdatatjänsten märks regionala reservflyg med Demo. Ett giltigt tomt svar ger en tom himmel för flygtrafiken.

Testet `test-flying-roadster.mjs` ersätter flygsvaret med en kontrollerad position längs Spelmansvägen. Det kontrollerar att GLB-filen laddas, att röda pixlar finns över etiketten och att tryck på bilen öppnar rätt flygkort i mobil- och Tesla-profil i Chrome. Testa den publicerade vintervärlden med `node test-flying-roadster.mjs https://christmas-elonverse.pages.dev/`.

## Flyg när kameran panorerar

Flying Roadster följer rapportens bäring från GPS-positionen. Höjden i bilden är stiliserad. Modellen placeras relativt kameran så att en utzoomning inte drar ned den mot marken. Höjdjusteringen för reglagen tonas ut under övergången till panorering. Skylten följer karossens mitt och döljs när den punkten lämnar bilden eller skyms av en byggnad. Siktkontrollen använder OSM-konturer och uppskattade takhöjder, så den kan avvika vid sluttande tak.

Högst tio plan visas samtidigt. Plan i kamerans horisontella synfält prioriteras. Dubbletter och positionsrapporter äldre än 60 sekunder filtreras bort.

Kör `node test-flight-data.mjs` för urval och datakvalitet. Med Vite på port 5183, Chrome och playwright-core tillgängliga testar `node test-flight-orbit.mjs` tio simulerade flyg runt Spelmansvägen. Vid kontrollen över 891 bildrutor registrerades inga frikopplade skyltar eller plan under kamerans höjd.

## Djup i himlen

Flygplanens Roadsters behåller sin täckande kaross och får svagare rött egenljus. Flygplanet visas på 115–185 meters avstånd. Starlink och stjärnfall flyttas ut med samma skalfaktor för rörelse och storlek. Mars får en osynlig djupskiva på 225 meter som följer planetens bana och synlighet.

Alla fyra lägen i Rymdbio projiceras på 700 meters avstånd. Filmen, ljusslöjan och textplattan ritas före de genomskinliga bergslagren. Film och slöja tonas ut över dalbildens högsta toppar. Giga-bio använder fortfarande fasaderna.

Kör `node test-sky-layers.mjs http://127.0.0.1:5183/` mot Vites utvecklingsserver med Chrome och playwright-core. Testet kontrollerar avstånd, lägesbyten och satellitens pixlar framför respektive bakom Mars. Kör `node test-winter.mjs http://127.0.0.1:4173/` och `node test-flying-roadster.mjs http://127.0.0.1:4173/` mot produktionsbygget för klick och videouppspelning.

### Välj film och visningsyta

Rymdbio har [280 klipp](public/elonverse/manifest.json). Tryck på filmknappen eller **V**. Välj himmel, Giga-fasad eller båda. Grundinställningen är båda. Automatiken kan stängas av eller ställas på 2, 5 eller 10 minuter. Standard är 5 minuter. Första filmen kan starta tidigare, beroende på körning, stopp och händelser.

### Första automatiska visningen

Filmen laddas direkt. Vid automatisk start väntar projektionen, titeln och ljudsignalen tills uppspelningen gått framåt och en användbar bild finns. Kamerariktningen för visningen tas vid den tidpunkten. Om Chrome blockerar ljudet görs ett nytt försök utan ljud. Om bildkopieringen förblir svart kan spelaren byta videoelement och därefter använda videon direkt som textur. En start som hängt sig avbryts efter 15 sekunder.

Kör `node test-auto-cinema.mjs http://127.0.0.1:5183/` mot Vites utvecklingsserver. Testet fördröjer första hämtningen, blockerar autostart med ljud, simulerar tomma bildrutor och jämför pixlar i himlen med och utan film vid två automatiska visningar. Lägg till `--black-canvas` för att tvinga fram direktuppspelning via videotexturen.

## Norrsken och stjärnhimmel

I skymning och vid midnatt syns stjärnorna och två långsamt rörliga ljusgardiner ovanför dalen. Den lägre har en smaragdgrön kant och den övre skiftar mellan blått och violett. Färgerna anpassas till temat. Ljuset dämpas nära bergskammen och under Rymdbio. Dagsljus släcker de nya ljusgardinerna. Supernorrskenets befintliga effekt får företräde vid aktivering.

Himlens shader använder stjärnorna som redan beräknats och samma periodiska textur som snön. Inga nya bildfiler eller renderingspass behövs. `test-aurora.mjs` kontrollerar färger ovanför dalen i tre ljuslägen. Föregående version 7709b66 gav 57,6 respektive 60,0 bilder/s i två körningar med samma antal ritanrop i median.

## Fordonsmöten på Spelmansvägen

Två lastbilar kunde visas på kartans nollpunkt när trafiksystemet upprepade gånger valde en väg över 300 meter åt sidan. Den gamla kontrollen mätte bara avståndet framåt. Fordonen hamnade utanför simuleringsradien på 205 meter innan modellen hade fått en giltig position.

Trafiken väljer nu vägar inom 200 meters radie, reserverar platsen direkt och visar modellen först när position och riktning har uppdaterats. Det gäller även när ett fordon återanvänds. Slädens höjdanpassning tar hänsyn till fordonets synliga vinkel och avståndet till den främsta renen.

Kör `node test-traffic-placement.mjs` för att kontrollera avlägsna parallellvägar, återplacering, avstånd mellan fordon och höjdanpassning. På standardrutten ska starten vara fri från stillastående lastbilar. Kontrollera även mötet på Snöåvägen. Lokalt i Chrome med Tesla-profil vid 1152 × 648 gav jämförelsen 59,9 bilder/s i experimentet och 60,0 i originalet. Båda hade 16,8 ms vid 95:e percentilen. Mätningen avser datorn.

## Giga Texas, fasadbio och sikt

Tesla-märkta hus, byggnader i kategorin `gigafactory` och `large_building` från 260 m² får fabriksfasader. Kyrkor undantas. Originalet valde ungefär vart sjätte stort hus över gränsen. Nu används alla som uppfyller villkoren, utan att ändra OSM-data. Den enklare modellen på avstånd får samma höjd och en röd taklinje i befintlig geometri.

Välj Giga-bio i menyn. Fasaderna använder samma filmtextur som Rymdbio. Kamerans projektion och fasadens riktning styr urvalet. När ingen skärm passar visas filmen på himlen. Kontrollera på Snöåvägen mot Kommersvägen. Kör `node test-giga-cinema.mjs` och `node test-skyline.mjs`.

Blå timmen har tunnare och blåare dis med oförändrad kart- och detaljradie. Chrome med Tesla-profil i 1152 × 648, 180 uppvärmningsbilder och 480 mätbilder per körning, jämfört med e15c07d utan aktiv film.

| Sträcka | Bilder/s före → efter | Bildtid p95 | Median antal ritanrop |
|---|---|---|---|
| Spelmansvägen | 60,0 → 60,0 | 16,7 → 16,7 ms | 691 → 691 |
| Snöåvägen, teststart vid punkt 8 | 60,0 → 60,0 | 16,8 → 16,8 ms | 702 → 710 |

Mätningen visar ingen förlust i bildfrekvens vid 60 Hz på testdatorn. Den mäter inte återstående GPU-kapacitet eller prestandan i bilen.

## Driftkontroll och regressionstester

Vid GPS-fel nollställs rörelsen direkt. Om GPS slutar skicka mätningar under färd går gränsen vid 4,5 sekunder. En stillastående position kan ligga kvar utan nya mätningar. Mätaren visar ett streck när farten är okänd. Körsträckan fryses och parkeringspanoreringen kräver en giltig position. Vid tillfälligt signalbortfall efter rörelse kan telemetrin indikera tunnel i högst 20 sekunder från senaste mätningen. Därefter visas knappen för nytt försök. Nekad behörighet avbryter bevakningen direkt. Ett nytt försök ignorerar försenade svar från den gamla bevakningen.

En nätbaserad demorutt startar bara när OSRM ger minst två olika, giltiga punkter. Vid fel ligger den aktuella körningen kvar. Ludvika fungerar med lokala data.

`npm run verify` kör elva logiktester, bygger båda världarna och öppnar produktionsbygget i Chrome med simulerad GPS och simulerade nätfel. Kontrollera att Google Chrome är installerat. GitHub Pages och `npm run deploy:cf` kör kontrollen före publicering. Testerna kräver ingen verklig position. Webbläsartester som använder levande kartdata, bildjämförelser eller längre körningar körs separat.

Starta `npm run preview -- --port 4173` efter bygget och kör i en annan terminal.

```sh
node test-endurance.mjs http://127.0.0.1:4173/ 30
node test-westminster.mjs http://127.0.0.1:4173/ --repeat
node test-aurora.mjs http://127.0.0.1:4173/
```

Långtidstestet växlar hastighet, fordon, kamera och händelse var femtonde sekund på den lokala rutten. Chrome med Teslaprofil, 1152 × 648, gav följande resultat för basversionen 07959f4 under 30 minuter i samma flik.

| Minut | 5 | 10 | 15 | 20 | 25 | 30 |
|---|---|---|---|---|---|---|
| JavaScript-minne efter skräpinsamling, MiB | 35 | 36 | 36 | 36 | 37 | 36 |

Medianen för webbläsarens animationsanrop var 60 per sekund över 120 intervall. Högsta samplade JavaScript-minne före skräpinsamling var 177 MiB. I testet efter GPS- och ruttändringarna klarade Chrome med Pixel 7-profil fem växlingar mellan Ludvika och Westminster med högst 226 MiB i mätpunkterna. Dessa mått omfattar inte hela processen, GPU-minnet eller separata arbetstrådar. Testerna kördes på dator.

Norrskenstestet jämför medianen av fem bilder per himmelsläge med daghimlen. Det minskar påverkan från tillfälliga ljus och tar med den turkosa delen av norrskenet i skymning.

## Bygg och jämför

Använd Node.js 22, npm, Git och Google Chrome. Kör från projektroten. Om du bara hämtat den senaste Git-historiken kan du behöva hämta originalet först med `git fetch --depth=1 origin 7ec9a95eb59e45cbadfe68cd03f731ebdc80d7a0`.

| Syfte | Kommando efter `npm ci` | Adress |
| --- | --- | --- |
| Utveckling och tester av himlen | `npm run dev -- --port 5183` | [Ludvika](http://127.0.0.1:5183/?demo=1) |
| Båda världarna med ordinarie versionsväxlare | `npm run build` följt av `npm run preview -- --port 4173` | [Vintervärlden](http://127.0.0.1:4173/) och [originalet](http://127.0.0.1:4173/original.html) |
| Separat jämförelse för prestandamätning | `npm run build:comparison` följt av samma förhandsvisning | [Vintervärlden](http://127.0.0.1:4173/dev/) och [originalet](http://127.0.0.1:4173/dev/original/) |

Vite kör inga Cloudflare-funktioner. Båda byggkommandona skriver till `dist/`. Bygg om med `npm run build` för att återställa produktionslayouten efter en jämförelse.

Kör följande för att upprepa jämförelsen.

```sh
npm ci
npm run build:comparison
npm run preview -- --port 4173
```

Kör i ett andra terminalfönster med Google Chrome installerat.

```sh
node test-snowbanks.mjs
node test-snow-light.mjs
node test-skyline.mjs
node test-flying-roadster.mjs
node test-aurora.mjs
node test-winter-team.mjs
node test-road-lanterns.mjs
node test-street-details.mjs
node test-pavement.mjs
node benchmark-winter.mjs
node test-winter.mjs
```

Mätningen använder headless Chrome på Mac med Tesla-identifikation, 1152 × 648, standardinställningarna för varje version, släde och FSD-vy i Ludvika vid 34 km/h. Externa data och API-anrop blockeras. Efter 180 uppvärmningsbilder och en skärmbild mäts 480 bildintervall med requestAnimationFrame och WebGL2-anrop inklusive instanser och extra renderingspass. Skärmbilder sparas i systemets temporära mapp. Resultaten omfattar körning efter uppvärmning. Fysisk Tesla, längre körning och kallstart behöver mätas separat.

| Mätvärde | Original | Filmisk vinter |
| --- | ---: | ---: |
| Bilder/s | 60,0 | 60,0 |
| Bildtid median / p95 i ms | 16,7 / 16,8 | 16,7 / 16,8 |
| Ritanrop median / p95 | 1 238 / 1 281 | 699 / 733 |
| Trianglar median / p95 | 2 066 074 / 2 091 336 | 788 611 / 917 654 |

Medianen sjönk 44 % för ritanrop och 62 % för trianglar jämfört med originalet. Skärmens uppdateringsfrekvens begränsar jämförelsen av bildhastighet.

Funktionstestet kör Ludvikademon i 15 km/h med svensk språkinställning. Det trycker två gånger på satellittåget, kontrollerar poäng, videons bildbredd och förflutna speltid, stänger filmen och öppnar originalet. Klickpositionen förutsätter standardkameran och den aktuella demorutten. En separat GPS-kontroll fick HTTP 200 från OpenStreetMap och visade Spelmansvägen följt av Nissbovägen.

## Publicering

[GitHub Actions](.github/workflows/deploy.yml) kör `npm run verify` vid push till `main` och vid manuell start. Efter godkänd kontroll publiceras den [statiska spegeln](https://hakannormark.github.io/tesla-xmas-mode/). [Se senaste körningarna](https://github.com/hakannormark/tesla-xmas-mode/actions/workflows/deploy.yml).

[Huvudsidan på Cloudflare Pages](https://christmas-elonverse.pages.dev/) publiceras separat. Kör `npm run deploy:cf` från avsedd version på `main` med Cloudflare-inloggning. Kommandot verifierar, bygger och publicerar med [Pages Functions](functions/api/) och [KV-bindningen](wrangler.toml). Flygdata, gilla-markeringar och besöksstatistik använder dessa funktioner.

Kontrollera versionsväxlaren mot det lokala produktionsbygget med `node test-world-switch.mjs http://127.0.0.1:4173/`. Lägg till `--tesla` för direktstart utan startkort.
