# Radar 3D Polska

Samoloty nad Polską **na żywo** na trójwymiarowej makiecie kraju — strona w Next.js
(App Router + TypeScript + Three.js), projektowana najpierw na telefon.

- Cała Polska jako makieta 3D z prawdziwym obrysem kraju, miastami, rzekami i pasmami górskimi.
- Prawdziwe śledzenie ADS-B: pozycje, wysokość, prędkość, kurs i prędkość pionowa samolotów,
  odświeżane co ok. 8 s, z interpolacją ruchu między odczytami.
- Modele samolotów 3D w malowaniach głównych linii (LOT, Ryanair, Wizz Air, Lufthansa, KLM,
  Enter Air) oraz szare maszyny wojskowe; sylwetka zależna od typu (szerokokadłubowy, wąskokadłubowy,
  regionalny, mały, śmigłowiec, odrzutowiec wojskowy, transportowiec).
- Makiety lotnisk: **Kraków-Balice (EPKK)** szczegółowo, **Warszawa Chopina (EPWA)** i
  **Gdańsk (EPGD)** w rozpoznawalnym układzie; pozostałe polskie lotniska jako znaczniki z pasami.
- Widoki kamery: Polska, Lotnisko, Wieża, Spotter przy pasie, Za samolotem, Kokpit.
  Gesty: przeciąganie, pinch-zoom, obrót i pochylenie (OrbitControls).
- Wyszukiwarka lotów/lotnisk/miast, filtry (wszystkie, wojskowe, lądujące, startujące,
  główne linie), lista lotów i panel szczegółów. Liczniki na ekranie liczone są z tego
  samego zbioru danych, więc nie rozjeżdżają się z listą.

## Uruchomienie

```bash
npm install
npm run dev      # http://localhost:3000
```

Weryfikacja:

```bash
npm test         # testy jednostkowe logiki (Vitest)
npm run lint
npm run build
npm run start
```

Nie są potrzebne żadne klucze API ani zmienne środowiskowe.

## Źródła danych i limity

| Dane | Źródło | Uwagi |
| --- | --- | --- |
| Pozycje samolotów | [adsb.fi](https://adsb.fi) open data API v3 (`opendata.adsb.fi/api/v3/lat/52.0/lon/19.5/dist/250`) | Limit 1 zapytanie/s, promień do 250 NM, użytek osobisty/niekomercyjny, wymagane oznaczenie źródła (jest w UI). |
| Pozycje (awaryjnie) | [adsb.lol](https://adsb.lol) API v2 | Włączane automatycznie, gdy adsb.fi zwróci błąd (np. 429) albo pustą odpowiedź. |
| Obrys Polski i sąsiadów | [Natural Earth](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/) 1:10m Admin-0 (domena publiczna) | Uproszczony algorytmem Douglasa–Peuckera do 569 punktów (`src/lib/geo-data.ts`). |
| Miasta, lotniska, kierunki pasów | Współrzędne geograficzne i dane AIP/OurAirports | Wpisane w `src/lib/geo.ts`. |

Przeglądarka nie może odpytywać źródeł ADS-B bezpośrednio (brak CORS), dlatego dane pobiera
serwerowy route handler `src/app/api/aircraft/route.ts` z 4-sekundowym cache — limity źródeł
są chronione niezależnie od liczby odwiedzających. Samoloty filtrowane są do obrysu Polski
z 28-kilometrowym buforem przy granicy (bez ruchu z Pragi/Berlina). Przy awarii obu źródeł
zwracany jest ostatni dobry odczyt z jego prawdziwym czasem, a UI oznacza dane jako nieaktualne —
strona nigdy nie nazywa replayu ani symulacji danymi na żywo.

## Uczciwe ograniczenia

- **Skala makiety:** kształt Polski i pozycje samolotów są prawdziwe, ale wysokość lotu
  (skala pierwiastkowa), rozmiar samolotów i makiety lotnisk (ok. 6×) są powiększone
  dla czytelności na telefonie.
- **Makiety lotnisk są stylizowane**, nie są modelami CAD: prawdziwe miejsce i kierunki pasów,
  uproszczone terminale, wieże i płyty. Kolejne lotniska dokładane etapami.
- **Pokrycie ADS-B:** część ruchu, zwłaszcza wojskowego, nie nadaje publicznego ADS-B
  i nie będzie widoczna. Brak samolotu na radarze nie dowodzi, że go tam nie ma.
- **Trasy lotów:** źródła ADS-B ich nie podają, więc strona ich nie pokazuje ani nie zgaduje.
  Faza lotu (lądowanie/start) szacowana jest wyłącznie z wysokości i prędkości pionowej.
- To projekt hobbystyczny, **nie narzędzie nawigacyjne**.

## Architektura

```
src/
  app/
    page.tsx              strona główna
    layout.tsx            metadane SEO (PL)
    globals.css           układ mobile-first (bottom sheet, duże cele dotykowe)
    api/aircraft/route.ts serwerowy proxy ADS-B (adsb.fi → adsb.lol, cache, filtr Polski)
  components/
    RadarApp.tsx          UI + scena Three.js, kamery, etykiety HTML, interpolacja ruchu
  lib/
    geo.ts                projekcja km, miasta, lotniska, test „w Polsce”
    geo-data.ts           obrysy Natural Earth (wygenerowane, uproszczone)
    aircraft-logic.ts     malowania, filtry, liczniki, declutter etykiet, skalowanie modeli
    scene.ts              makieta Polski, teren, góry, rzeki, makiety lotnisk, modele samolotów
    types.ts
tests/logic.test.ts       testy: projekcja, proporcje kraju, filtry/liczniki, fallback, etykiety
```

Etykiety samolotów/miast/lotnisk renderowane są jako HTML nad sceną i przechodzą declutter
wg priorytetu (wybrany > wojskowy > nisko lecący > lotnisko > miasto), z zakazem nachodzenia
na pasek górny, arkusz dolny, przyciski zoomu i krawędzie ekranu. Przy widoku całej Polski
gęste grupy zwijane są w znaczniki `+N`. Rozmiar modeli zależy od odległości kamery
i odległości do najbliższego sąsiada, żeby po przybliżeniu samoloty się nie zlewały.

## Co dalej

- Szczegółowe makiety kolejnych lotnisk (Katowice, Wrocław, Poznań, Modlin…).
- Trasy lotów z dodatkowego źródła (np. FlightAware) — z oznaczeniem pochodzenia.
- Pogoda METAR przy lotniskach i tryb nocny zgodny z godziną.
- Powiadomienia o ciekawych/wojskowych samolotach wlatujących do Polski.
