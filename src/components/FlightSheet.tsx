/** Arkusz wybranego lotu ze statystykami i akcjami. Wydzielone z RadarApp.tsx (refaktor rozmiaru pliku, bez zmiany zachowania). */
import {
  IconChase,
  IconCockpit,
  IconShare,
  IconStar,
  IconTarget,
} from "./ui-icons";
import BottomSheet from "./BottomSheet";
import { phaseLabel, fmtAlt, fmtClock } from "./radar-shared";
import { airlineName, isMilitaryType } from "@/lib/aircraft-logic";
import type { Dispatch, SetStateAction } from "react";
import type { AirportInfo } from "@/lib/geo";
import type { FlightStats } from "@/lib/mechanics";
import type { Aircraft, AircraftFeed, CameraMode } from "@/lib/types";
import type { SheetId, SheetSnap } from "@/lib/ui-state";
import type { ReplayState } from "./radar-shared";

interface FlightSheetProps {
  feed: AircraftFeed | null;
  sheet: SheetId | null;
  setSheet: Dispatch<SetStateAction<SheetId | null>>;
  sheetSnap: SheetSnap;
  setSheetSnap: Dispatch<SetStateAction<SheetSnap>>;
  favorites: string[];
  replay: ReplayState | null;
  airport: AirportInfo;
  buzz: (ms?: number) => void;
  openSheet: (id: SheetId | null) => void;
  selected: Aircraft | null;
  ageSec: number | null;
  toggleFavorite: (hex: string) => void;
  shareSelected: () => Promise<void>;
  selectAircraft: (hex: string, openSheet?: boolean) => void;
  goToMode: (next: CameraMode, ap?: AirportInfo, hex?: string | null) => void;
  selStats: FlightStats | null;
  selNearest: { airport: AirportInfo; distanceKm: number; etaMin: number | null } | null;
  selProfile: { t: number; altNorm: number }[];
}

export default function FlightSheet({ feed, sheet, setSheet, sheetSnap, setSheetSnap, favorites, replay, airport, buzz, openSheet, selected, ageSec, toggleFavorite, shareSelected, selectAircraft, goToMode, selStats, selNearest, selProfile }: FlightSheetProps) {
  return (
    <>
    {sheet === "flight" && selected && (
      <BottomSheet
        title={selected.callsign ?? selected.registration ?? selected.hex.toUpperCase()}
        subtitle={`${airlineName(selected)}${selected.typeCode ? ` • ${selected.typeCode}` : ""}${selected.registration ? ` • ${selected.registration}` : ""}${selected.military || isMilitaryType(selected.typeCode) ? " • WOJSKOWY" : ""}`}
        snap={sheetSnap}
        onSnapChange={setSheetSnap}
        onClose={() => setSheet(null)}
        className="flight-sheet"
      >
        <div className="detail-grid">
          <div className="detail-cell">
            <div className="k">Wysokość</div>
            <div className="v">{fmtAlt(selected)}</div>
          </div>
          <div className="detail-cell">
            <div className="k">Prędkość</div>
            <div className="v">
              {selected.groundSpeedKt ? `${Math.round(selected.groundSpeedKt)} kt` : "—"}
              <small>
                {selected.groundSpeedKt ? `${Math.round(selected.groundSpeedKt * 1.852)} km/h` : ""}
              </small>
            </div>
          </div>
          <div className="detail-cell">
            <div className="k">Kurs</div>
            <div className="v">{selected.trackDeg !== null ? `${Math.round(selected.trackDeg)}°` : "—"}</div>
          </div>
          <div className="detail-cell">
            <div className="k">Wznoszenie</div>
            <div className="v">
              {selected.verticalRateFpm !== null
                ? `${selected.verticalRateFpm > 0 ? "+" : ""}${Math.round(selected.verticalRateFpm)}`
                : "—"}
              <small>ft/min</small>
            </div>
          </div>
          <div className="detail-cell">
            <div className="k">Squawk</div>
            <div className="v">{selected.squawk ?? "—"}</div>
          </div>
          <div className="detail-cell">
            <div className="k">Faza</div>
            <div className="v small">{phaseLabel(selected)}</div>
          </div>
        </div>

        <div className="flight-actions">
          <button
            onClick={() => {
              setSheetSnap("peek");
              selectAircraft(selected.hex);
              buzz();
            }}
          >
            <IconTarget size={20} />
            <span>Śledź</span>
          </button>
          <button
            onClick={() => {
              goToMode("chase", airport, selected.hex);
              buzz();
            }}
          >
            <IconChase size={20} />
            <span>Za samolotem</span>
          </button>
          <button
            onClick={() => {
              goToMode("cockpit", airport, selected.hex);
              buzz();
            }}
          >
            <IconCockpit size={20} />
            <span>Kokpit</span>
          </button>
          <button
            className={favorites.includes(selected.hex) ? "active" : ""}
            aria-pressed={favorites.includes(selected.hex)}
            onClick={() => {
              toggleFavorite(selected.hex);
              buzz(8);
            }}
          >
            <IconStar size={20} filled={favorites.includes(selected.hex)} />
            <span>Ulubiony</span>
          </button>
          <button onClick={shareSelected}>
            <IconShare size={20} />
            <span>Udostępnij</span>
          </button>
        </div>

        {selProfile.length > 2 && (
          <div className="profile-chart">
            <div className="profile-title">
              Profil wysokości od wykrycia
              {selStats
                ? ` • maks. ${Math.round(selStats.maxAltFt ?? 0).toLocaleString("pl-PL")} ft • dystans ${Math.round(selStats.distanceKm)} km • śledzony ${Math.max(1, Math.round((selStats.lastSeenAt - selStats.firstSeenAt) / 60000))} min`
                : ""}
            </div>
            <svg viewBox="0 0 320 74" preserveAspectRatio="none" aria-hidden>
              <defs>
                <linearGradient id="profileFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <polygon
                fill="url(#profileFill)"
                points={`0,74 ${selProfile.map((p) => `${(p.t * 320).toFixed(1)},${(68 - p.altNorm * 60).toFixed(1)}`).join(" ")} 320,74`}
              />
              <polyline
                fill="none"
                stroke="#38bdf8"
                strokeWidth="2"
                points={selProfile
                  .map((p) => `${(p.t * 320).toFixed(1)},${(68 - p.altNorm * 60).toFixed(1)}`)
                  .join(" ")}
              />
            </svg>
          </div>
        )}

        {selNearest && (
          <p className="source-note">
            Najbliższe lotnisko:{" "}
            <strong>
              {selNearest.airport.name} ({selNearest.airport.iata})
            </strong>{" "}
            — {Math.round(selNearest.distanceKm)} km
            {selNearest.etaMin !== null
              ? `, przy obecnej prędkości ok. ${Math.round(selNearest.etaMin)} min lotu (szacunek, nie trasa).`
              : "."}
          </p>
        )}
        <p className="source-note">
          {replay
            ? `Pozycja z replayu nagranego w przeglądarce (${fmtClock(replay.at)}) — to nie są dane na żywo.`
            : `Pozycja z publicznego ADS-B (${feed?.source ?? "—"}), odczyt sprzed ${ageSec ?? "—"} s.`}{" "}
          Źródło nie podaje trasy lotu, więc jej nie zgadujemy. Wysokość na makiecie jest
          skompresowana, a rozmiar samolotów zależy od trybu skali.
        </p>
        <button className="ghost-btn wide" onClick={() => openSheet("flights")}>
          Wróć do listy lotów
        </button>
      </BottomSheet>
    )}
    </>
  );
}
