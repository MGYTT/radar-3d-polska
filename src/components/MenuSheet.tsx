/** Arkusz menu: warstwy, wyświetlanie, replay, alerty, pomoc i źródła. Wydzielone z RadarApp.tsx (refaktor rozmiaru pliku, bez zmiany zachowania). */
import {
  IconAlert,
  IconBell,
  IconCheck,
  IconChevron,
  IconDownload,
  IconReplay,
  IconShield,
  IconStar,
} from "./ui-icons";
import BottomSheet from "./BottomSheet";
import { LAYERS, alertText, fmtClock } from "./radar-shared";
import type { Dispatch, SetStateAction, ReactNode } from "react";
import type { FlightAlert } from "@/lib/mechanics";
import type { MapLayerId } from "@/lib/tiles";
import type { Aircraft } from "@/lib/types";
import type { SheetId, SheetSnap } from "@/lib/ui-state";

interface MenuSheetProps {
  sheet: SheetId | null;
  setSheet: Dispatch<SetStateAction<SheetId | null>>;
  sheetSnap: SheetSnap;
  setSheetSnap: Dispatch<SetStateAction<SheetSnap>>;
  showLabels: boolean;
  setShowLabels: Dispatch<SetStateAction<boolean>>;
  haptics: boolean;
  setHaptics: Dispatch<SetStateAction<boolean>>;
  installPrompt: { prompt: () => Promise<void> } | null;
  setInstallPrompt: Dispatch<SetStateAction<{ prompt: () => Promise<void> } | null>>;
  layer: MapLayerId;
  setLayer: Dispatch<SetStateAction<MapLayerId>>;
  quality: "high" | "perf";
  setQuality: Dispatch<SetStateAction<"high" | "perf">>;
  scaleMode: "readable" | "realistic";
  setScaleMode: Dispatch<SetStateAction<"readable" | "realistic">>;
  showAirspace: boolean;
  setShowAirspace: Dispatch<SetStateAction<boolean>>;
  showClouds: boolean;
  setShowClouds: Dispatch<SetStateAction<boolean>>;
  alerts: FlightAlert[];
  favorites: string[];
  buzz: (ms?: number) => void;
  aircraft: Aircraft[];
  toggleFavorite: (hex: string) => void;
  selectAircraft: (hex: string, openSheet?: boolean) => void;
  startReplay: () => void;
  requestNotifications: () => Promise<void>;
  switchRow: (label: string, desc: string, value: boolean, onChange: (v: boolean) => void) => ReactNode;
  flightRow: (a: Aircraft) => ReactNode;
}

export default function MenuSheet({ sheet, setSheet, sheetSnap, setSheetSnap, showLabels, setShowLabels, haptics, setHaptics, installPrompt, setInstallPrompt, layer, setLayer, quality, setQuality, scaleMode, setScaleMode, showAirspace, setShowAirspace, showClouds, setShowClouds, alerts, favorites, buzz, aircraft, toggleFavorite, selectAircraft, startReplay, requestNotifications, switchRow, flightRow }: MenuSheetProps) {
  return (
    <>
    {sheet === "menu" && (
      <BottomSheet
        title="Menu"
        subtitle="Warstwy, wyświetlanie, replay i alerty"
        snap={sheetSnap}
        onSnapChange={setSheetSnap}
        onClose={() => setSheet(null)}
      >
        <h3 className="section-title">Warstwa mapy</h3>
        <div className="layers-grid" role="radiogroup" aria-label="Warstwa mapy">
          {LAYERS.map((l) => (
            <button
              key={l.id}
              role="radio"
              aria-checked={layer === l.id}
              className={`layer-card${layer === l.id ? " active" : ""}`}
              onClick={() => {
                setLayer(l.id);
                buzz(8);
              }}
            >
              <span className={`layer-preview ${l.id}`} aria-hidden />
              <span className="layer-label">{l.label}</span>
              <span className="layer-desc">{l.desc}</span>
              {layer === l.id && (
                <span className="view-check" aria-hidden>
                  <IconCheck size={14} />
                </span>
              )}
            </button>
          ))}
        </div>

        <h3 className="section-title">Wyświetlanie</h3>
        <div className="settings-group">
          <div className="setting-block">
            <span className="setting-label">Rozmiar samolotów</span>
            <div className="segmented" aria-label="Skala samolotów">
              <button
                className={scaleMode === "readable" ? "active" : ""}
                aria-pressed={scaleMode === "readable"}
                onClick={() => setScaleMode("readable")}
              >
                Czytelna
              </button>
              <button
                className={scaleMode === "realistic" ? "active" : ""}
                aria-pressed={scaleMode === "realistic"}
                onClick={() => setScaleMode("realistic")}
              >
                Realistyczna
              </button>
            </div>
            <span className="setting-desc">
              Realistyczna: prawdziwe wymiary ×16 (przy lotnisku ×7,5, jak makieta).
            </span>
          </div>
          <div className="setting-block">
            <span className="setting-label">Jakość grafiki</span>
            <div className="segmented" aria-label="Jakość grafiki">
              <button
                className={quality === "high" ? "active" : ""}
                aria-pressed={quality === "high"}
                onClick={() => setQuality("high")}
              >
                Wysoka
              </button>
              <button
                className={quality === "perf" ? "active" : ""}
                aria-pressed={quality === "perf"}
                onClick={() => setQuality("perf")}
              >
                Wydajność
              </button>
            </div>
            <span className="setting-desc">Wydajność: niższa rozdzielczość i bez cieni — płynniej na słabszym telefonie.</span>
          </div>
          {switchRow("Etykiety lotów i miast", "Podpisy na mapie z unikaniem kolizji", showLabels, (v) => {
            setShowLabels(v);
            try {
              localStorage.setItem("radar3d-labels", v ? "on" : "off");
            } catch { /* ignore */ }
          })}
          {switchRow("Przestrzeń CTR/TMA", "Strefy kontrolowane — warstwa przybliżona", showAirspace, setShowAirspace)}
          {switchRow("Chmury z METAR", "Zachmurzenie wg pogody na lotniskach", showClouds, setShowClouds)}
          {switchRow("Wibracje przy wyborze", "Krótka haptyka po dotknięciu lotu i widoku", haptics, (v) => {
            setHaptics(v);
            try {
              localStorage.setItem("radar3d-haptics", v ? "on" : "off");
            } catch { /* ignore */ }
          })}
        </div>

        <h3 className="section-title">Replay</h3>
        <div className="settings-group">
          <button className="menu-action" onClick={startReplay}>
            <span className="menu-action-icon" aria-hidden>
              <IconReplay size={20} />
            </span>
            <span className="setting-text">
              <span className="setting-label">Odtwórz ostatnie minuty</span>
              <span className="setting-desc">
                Pozycje nagrane w tej przeglądarce (do 30 min). Replay jest zawsze oznaczony —
                to nie są dane na żywo.
              </span>
            </span>
            <IconChevron size={16} className="row-chev" />
          </button>
        </div>

        <h3 className="section-title">Alerty</h3>
        <div className="settings-group">
          <button className="menu-action" onClick={requestNotifications}>
            <span className="menu-action-icon" aria-hidden>
              <IconBell size={20} />
            </span>
            <span className="setting-text">
              <span className="setting-label">Powiadomienia o alertach</span>
              <span className="setting-desc">
                Wojskowy samolot, kod 7500/7600/7700 albo rzadki typ nad Polską.
              </span>
            </span>
            <IconChevron size={16} className="row-chev" />
          </button>
          {alerts.length === 0 ? (
            <p className="source-note pad">Brak alertów w tej sesji. Nowe pokażą się jako powiadomienie na mapie i trafią tutaj.</p>
          ) : (
            alerts.map((a) => (
              <button
                key={a.id}
                className="menu-action"
                onClick={() => selectAircraft(a.hex)}
              >
                <span className={`menu-action-icon ${a.kind}`} aria-hidden>
                  {a.kind === "squawk" ? <IconAlert size={18} /> : a.kind === "military" ? <IconShield size={18} /> : <IconStar size={18} filled />}
                </span>
                <span className="setting-text">
                  <span className="setting-label small">{alertText(a)}</span>
                  <span className="setting-desc">{fmtClock(a.at)}</span>
                </span>
                <IconChevron size={16} className="row-chev" />
              </button>
            ))
          )}
        </div>

        <h3 className="section-title">Ulubione loty</h3>
        <div className="settings-group">
          {favorites.length === 0 ? (
            <p className="source-note pad">Brak ulubionych. Otwórz kartę lotu i dotknij gwiazdki.</p>
          ) : (
            favorites.map((hex) => {
              const a = aircraft.find((x) => x.hex === hex);
              return a ? (
                flightRow(a)
              ) : (
                <div key={hex} className="menu-action static">
                  <span className="menu-action-icon" aria-hidden>
                    <IconStar size={18} filled />
                  </span>
                  <span className="setting-text">
                    <span className="setting-label small">{hex.toUpperCase()}</span>
                    <span className="setting-desc">Poza radarem w ostatnim odczycie</span>
                  </span>
                  <button
                    className="text-btn"
                    onClick={() => toggleFavorite(hex)}
                    aria-label={`Usuń ${hex.toUpperCase()} z ulubionych`}
                  >
                    Usuń
                  </button>
                </div>
              );
            })
          )}
        </div>

        {installPrompt && (
          <>
            <h3 className="section-title">Aplikacja</h3>
            <div className="settings-group">
              <button
                className="menu-action"
                onClick={async () => {
                  await installPrompt.prompt();
                  setInstallPrompt(null);
                }}
              >
                <span className="menu-action-icon" aria-hidden>
                  <IconDownload size={20} />
                </span>
                <span className="setting-text">
                  <span className="setting-label">Zainstaluj aplikację</span>
                  <span className="setting-desc">Radar na ekranie głównym, pełny ekran bez paska przeglądarki.</span>
                </span>
                <IconChevron size={16} className="row-chev" />
              </button>
            </div>
          </>
        )}

        <h3 className="section-title">Pomoc</h3>
        <div className="settings-group pad-text">
          <p><strong>Gesty:</strong> przeciąganie obraca mapę, szczypanie przybliża, dwa palce w pionie pochylają widok. Dotknij etykiety samolotu albo lotniska, aby je wybrać.</p>
          <p><strong>Arkusze:</strong> przeciągnij uchwyt na górze panelu, aby go powiększyć, zmniejszyć albo zamknąć gestem w dół.</p>
          <p><strong>Dane:</strong> pozycje z publicznego ADS-B co ok. 8 sekund. Część ruchu — zwłaszcza wojskowego — nie nadaje publicznego ADS-B i nie będzie widoczna. Źródło nie podaje trasy lotu, więc jej nie zgadujemy.</p>
        </div>

        <h3 className="section-title">Źródła i skala</h3>
        <div className="settings-group pad-text">
          <p>
            Samoloty: <a href="https://adsb.fi" target="_blank" rel="noreferrer">adsb.fi</a>{" "}
            (awaryjnie <a href="https://adsb.lol" target="_blank" rel="noreferrer">adsb.lol</a>),
            zdjęcia satelitarne i mapa: Esri (Powered by Esri), rzeźba terenu: Tilezen Terrain
            Tiles (SRTM/GMTED, USGS/NOAA), układy lotnisk: © OpenStreetMap contributors,
            pogoda METAR: NOAA Aviation Weather Center, granica: Natural Earth.
          </p>
          <p>
            Pozycje i geografia są prawdziwe, ale wysokość terenu jest przeskalowana ×6,
            wysokość lotu skompresowana, a makiety lotnisk powiększone ×7,5 (budynki: prawdziwy
            obrys z OSM, przybliżona wysokość). Warstwa CTR/TMA jest przybliżona. To nie jest
            narzędzie nawigacyjne.
          </p>
        </div>
      </BottomSheet>
    )}
    </>
  );
}
