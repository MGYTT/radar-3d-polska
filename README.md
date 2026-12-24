# Radar 3D Polska

Samoloty nad Polską **na żywo** na realistycznej mapie satelitarnej 3D z prawdziwą
rzeźbą terenu — strona w Next.js (App Router + TypeScript + Three.js), projektowana
najpierw na telefon. Instalowalna jako PWA (manifest + ikony).

## Interfejs mobilny (v3)

Aplikacja mobilna, nie strona z przyciskami — mapa zajmuje większość ekranu:

- **Kompaktowy pasek góry**: nazwa, wskaźnik LIVE z liczbą samolotów i wiekiem
  danych, wyszukiwarka i warstwy. Nic więcej na stałe.
- **Dolna nawigacja** (5 zakładek, ikony SVG, cele ≥48 px, safe-area):
  Radar / Loty / Lotniska / Widoki / Menu.
- **Bottom sheety** z uchwytem, przeciąganiem i punktami peek/half/full
  (jeden naraz; gest w dół zamyka): lista lotów z filtrami segmentowanymi,
  sortowaniem i ulubionymi; karty lotnisk z METAR i pasem w użyciu; siatka
  widoków kamery; menu z kartami warstw mapy (podglądy), ustawieniami
  wyświetlania, replayem, historią alertów, ulubionymi, pomocą, źródłami
  i instalacją PWA; karta wybranego lotu w trybie peek (mapa widoczna).
- **Wyszukiwarka pełnoekranowa** z ostatnimi wyborami i podpowiedziami
  (makiety lotnisk, wojskowe na radarze).
- Alerty jako kompaktowy toast na mapie (auto-znikanie), historia w Menu.
  Przyciski mapy: warstwy, centrowanie na Polsce, kompas z resetem północy,
  zoom. Stany ładowania (skeleton), błędu z ponowieniem i nieaktualnych danych
  po polsku; haptyka przy wyborze (przełącznik), `prefers-reduced-motion`,
  aria-labels po polsku, 100dvh i safe areas.
- Responsywność: telefony 360–430 px, telefon w poziomie (nawigacja z boku,
  panel z prawej) i desktop (panel boczny zamiast arkusza).

## Co potrafi (v2, zachowane w v3)

- **Prawdziwa mapa**: zdjęcia satelitarne Esri World Imagery jako tekstura terenu,
  z łatką szczegółów (LOD) podążającą za kamerą — przy lotnisku kafelki z13,
  w regionie z10, baza kraju z8. Warstwy przełączalne: **Satelita / Teren**
  (hipsometria + cieniowanie zboczy z DEM) / **Mapa** (Esri World Topo) / **Noc**
  (przyciemniona satelita, światła miast, gwiazdy).
- **Prawdziwa rzeźba terenu** z DEM (Terrain Tiles/Terrarium, m.in. SRTM):
  Tatry, Sudety, Beskidy, Bieszczady, wyżyny i niziny we właściwych miejscach,
  wysokość przeskalowana ×6 (oznaczone w UI). Bałtyk jako animowana powierzchnia
  shaderowa, mgła atmosferyczna, ACES tone mapping, miękkie cienie przy lotniskach,
  słońce według prawdziwej godziny w Polsce (dzień / złota godzina / noc).
- **Prawdziwe śledzenie ADS-B** (adsb.fi, awaryjnie adsb.lol): pozycje, wysokość,
  prędkość, kurs, prędkość pionowa; odświeżanie co ok. 8 s, interpolacja
  z ekstrapolacją, przechył w zakręcie z prędkości zmiany kursu, pochylenie
  z prędkości pionowej, ślad 3D z gradientem wysokości, przewidywana trasa
  (5 minut), smugi kondensacyjne na dużej wysokości, cień na ziemi.
- **Modele samolotów** w malowaniach głównych linii z napisami na kadłubie,
  proporcje z prawdziwych wymiarów typów (A320/B737/B787/A330/E190/ATR/…),
  światła nawigacyjne (czerwone/zielone), beacon i strobe z realistycznym rytmem.
  Przełącznik skali: **Czytelna / Realistyczna** (prawdziwe wymiary ×16,
  przy lotnisku ×6 jak makieta).
- **Makiety lotnisk EPKK/EPWA/EPGD z geometrii OpenStreetMap** (pasy, drogi
  kołowania z linią środkową, płyty, obrysy terminali i hangarów), osadzone
  w terenie satelitarnym — bez pływającej płyty. Światła krawędziowe pasa, PAPI,
  rękawy, pojazdy obsługi i zaparkowane samoloty. Budynki mają prawdziwy obrys
  i przybliżoną wysokość; całość przeskalowana ×6 wokół środka lotniska.
- **Pogoda METAR** (NOAA) dla lotnisk: dekodowanie po polsku, chmury nad
  lotniskiem wg zachmurzenia i podstawy, pas w użyciu wnioskowany z wiatru
  (oznaczone jako wnioskowanie, nie ATIS).
- **Mechaniki**: replay ostatnich 30 minut nagranych w przeglądarce
  (z prędkością odtwarzania i powrotem do LIVE; replay zawsze oznaczony),
  alerty w aplikacji (wojskowy, squawk 7500/7600/7700, rzadki typ) i powiadomienia
  przeglądarki po zgodzie użytkownika, ulubione loty (localStorage), profil
  pionowy i statystyki wybranego lotu, najbliższe lotnisko z szacowanym czasem
  dolotu, udostępnianie linku z lotem i widokiem, kinowy auto-tour, HUD
  w kokpicie, minimapa 2D, warstwa przestrzeni CTR/TMA (przybliżona, oznaczona),
  przełącznik Jakość/Wydajność (automatyczny start wg urządzenia).
- Widoki kamery: Polska (cała w kadrze na telefonie), Lotnisko, Wieża, Spotter,
  Za samolotem, Kokpit. Wyszukiwarka, filtry, lista lotów, etykiety z declutterem
  bez kolizji i klastrowaniem; liczniki liczone z tego samego zbioru co lista.

## Uruchomienie

```bash
npm install
npm run dev      # http://localhost:3000
```

Weryfikacja:

```bash
npm test         # testy jednostkowe (Vitest): projekcja, kafelki/DEM, słońce,
                 # replay, alerty, METAR/pas w użyciu, warstwy, UI v3
                 # (punkty zatrzymania sheetów, sortowanie, ostatnie wybory)
npm run lint
npm run build
npm run start
```

Nie są potrzebne żadne klucze API ani zmienne środowiskowe.

## Architektura

- `src/lib/tiles.ts` — kafelki Web Mercator (Esri), składanie mozaik z korektą
  Mercatora, DEM Terrarium (dekodowanie, interpolacja wysokości).
- `src/lib/ground.ts` — siatka terenu z DEM, warstwy, łatka szczegółów LOD,
  woda, światła miast, gwiazdy, CTR/TMA, chmury z METAR, granica Polski.
- `src/lib/scene.ts` — modele samolotów (wymiary, malowania, światła), makiety
  lotnisk z `src/lib/airport-osm-data.ts` (wypieczona geometria OSM).
- `src/lib/mechanics.ts` — replay, alerty, METAR po polsku, pas w użyciu,
  statystyki lotu, najbliższe lotnisko/ETA, profil pionowy.
- `src/lib/sun.ts` — pozycja słońca (algorytm NOAA) dla godziny w Polsce.
- `src/app/api/aircraft/route.ts` — proxy ADS-B z 4 s cache;
  `src/app/api/metar/route.ts` — proxy METAR NOAA z 5 min cache.

## Źródła danych, licencje i limity

| Dane | Źródło | Licencja / uwagi |
| --- | --- | --- |
| Pozycje samolotów | [adsb.fi](https://adsb.fi) open data API v3 | Użytek osobisty/niekomercyjny, limit 1 zapytanie/s, wymagane oznaczenie źródła (jest w UI). Przy monetyzacji trzeba zmienić źródło lub licencję. |
| Pozycje (awaryjnie) | [adsb.lol](https://adsb.lol) API v2 | Włączane, gdy adsb.fi zwróci błąd albo pustą odpowiedź. |
| Zdjęcia satelitarne | Esri World Imagery (`server.arcgisonline.com`) | Bez klucza; atrybucja „Powered by Esri — Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community" w UI. Kafelki pobierane na bieżąco do wyświetlenia (bez pobierania offline/bulk), cache przeglądarki. Przy skali/komercjalizacji ponownie sprawdzić warunki ArcGIS Location Platform. |
| Mapa topograficzna | Esri World Topo Map | Jak wyżej; atrybucja „Powered by Esri — Esri, HERE, Garmin, FAO, NOAA, USGS, © OpenStreetMap contributors". |
| Rzeźba terenu (DEM) | [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Tilezen/Mapzen, AWS Open Data), format Terrarium | Dane m.in. SRTM/GMTED2010 courtesy of USGS, ETOPO1 (NOAA), EU-DEM — atrybucja w UI. |
| Układy lotnisk | [OpenStreetMap](https://www.openstreetmap.org) (aeroway: runway/taxiway/apron/terminal/hangar), wypieczone do `airport-osm-data.ts` | © OpenStreetMap contributors, licencja ODbL. |
| Pogoda METAR | [NOAA Aviation Weather Center](https://aviationweather.gov) | Domena publiczna, bez klucza; limit 100 zapytań/min chroniony 5-minutowym cache serwera. |
| Obrys Polski | [Natural Earth](https://www.naturalearthdata.com) 1:10m | Domena publiczna; uproszczony do 569 punktów. |
| Miasta, lotniska, pasy | Współrzędne i dane AIP/OurAirports | Wpisane w `src/lib/geo.ts`. |

Przeglądarka nie odpytyuje źródeł ADS-B bezpośrednio (brak CORS) — robi to
serwerowy route handler z cache, więc limity źródeł są chronione niezależnie od
liczby odwiedzających. Samoloty filtrowane są do obrysu Polski z 28 km buforem.
Przy awarii obu źródeł pokazywany jest ostatni dobry odczyt z prawdziwym czasem,
oznaczony jako nieaktualny. Strona nigdy nie nazywa replayu ani symulacji danymi
na żywo.

## Uczciwe ograniczenia

- **Skala**: geografia i pozycje są prawdziwe, ale wysokość terenu jest
  przeskalowana ×6, wysokość lotu skompresowana (skala potęgowa), makiety
  lotnisk powiększone ×6, a samoloty w trybie czytelnym znacznie większe niż
  w rzeczywistości (tryb realistyczny: prawdziwe wymiary ×16 / ×6 przy lotnisku).
- **Budynki lotnisk** mają prawdziwy obrys z OSM, ale przybliżoną wysokość
  i uproszczone elewacje; modele samolotów są proceduralne (nie CAD producentów),
  malowania uproszczone do kolorów, ogona i napisu linii.
- **Warstwa CTR/TMA jest przybliżona** (okręgi wokół lotnisk, nie oficjalne
  granice przestrzeni), **pas w użyciu jest wnioskowaniem z wiatru METAR**
  (nie ATIS), chmury są schematyczne, a ETA do najbliższego lotniska to
  szacunek z bieżącej prędkości, nie trasa. Źródła ADS-B nie podają tras lotów,
  więc ich nie zgadujemy.
- Część ruchu — zwłaszcza wojskowego — nie nadaje publicznego ADS-B i nie będzie
  widoczna. Replay odtwarza tylko pozycje nagrane w tej przeglądarce od otwarcia
  strony (maks. 30 minut).
- To nie jest narzędzie nawigacyjne.


## Wersja 4 — naprawa wyglądu mapy i makiet

- Efekt „mapa pod wodą” usunięty u źródła: mgła jest proporcjonalna do kadru
  (wcześniej stała niebieska mgła zasłaniała ponad połowę sceny startowej),
  tafla wody istnieje tylko na Bałtyku wzdłuż prawdziwej linii brzegowej
  (wcześniej prostokąt na cały świat z-fightował z nizinami), bufor głębi
  kamery dopasowuje się do dystansu, tło mozaiki kafelków jest neutralne,
  a sąsiednie kraje są przygaszone zamiast niebieskich.
- Ostrość: anizotropia urządzenia (do 8), mipmaps, łatka szczegółów
  satelitarnych pod kamerą (zoom 13 przy lotnisku, 12/11/10 w regionie)
  z kwantyzacją celu, cieniowanie zboczy z DEM.
- Makiety EPKK/EPWA/EPGD powiększone do ×7,5, widok Lotnisko otwiera się
  blisko (terminal, rękawy, samoloty i oznaczenia pasa w kadrze), Wieża
  i Spotter bliżej pasa; budynki z elewacjami szkła i osobnymi dachami,
  szyld terminala, pojazdy obsługi, parking, tekstury betonu i asfaltu.
- Chmury METAR jako miękkie, półprzezroczyste sprite'y zamiast szarych
  dysków; cienie samolotów subtelniejsze.
