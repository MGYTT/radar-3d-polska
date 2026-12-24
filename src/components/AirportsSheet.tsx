/** Arkusz lotnisk z pogodą METAR. Wydzielone z RadarApp.tsx (refaktor rozmiaru pliku, bez zmiany zachowania). */
import {
  IconCamera,
  IconChevron,
  IconTower,
  IconWind,
} from "./ui-icons";
import BottomSheet from "./BottomSheet";
import { fmtClock } from "./radar-shared";
import { AIRPORTS } from "@/lib/geo";
import { decodeMetarPl } from "@/lib/mechanics";
import type { Dispatch, SetStateAction } from "react";
import type { AirportInfo } from "@/lib/geo";
import type { Metar } from "@/lib/mechanics";
import type { CameraMode } from "@/lib/types";
import type { SheetId, SheetSnap } from "@/lib/ui-state";

interface AirportsSheetProps {
  airportIcao: string;
  setAirportIcao: Dispatch<SetStateAction<string>>;
  sheet: SheetId | null;
  setSheet: Dispatch<SetStateAction<SheetId | null>>;
  sheetSnap: SheetSnap;
  setSheetSnap: Dispatch<SetStateAction<SheetSnap>>;
  buzz: (ms?: number) => void;
  goToMode: (next: CameraMode, ap?: AirportInfo, hex?: string | null) => void;
  metarFor: (icao: string) => Metar | null;
  runwayInfo: (ap: AirportInfo) => { designator: string; headwind: number } | null;
}

export default function AirportsSheet({ airportIcao, setAirportIcao, sheet, setSheet, sheetSnap, setSheetSnap, buzz, goToMode, metarFor, runwayInfo }: AirportsSheetProps) {
  return (
    <>
    {sheet === "airports" && (
      <BottomSheet
        title="Lotniska"
        subtitle="Makiety 3D i pogoda METAR po polsku"
        snap={sheetSnap}
        onSnapChange={setSheetSnap}
        onClose={() => setSheet(null)}
      >
        <h3 className="section-title">Makiety 3D</h3>
        <div className="airport-cards">
          {AIRPORTS.filter((a) => a.detailed).map((ap) => {
            const m = metarFor(ap.icao);
            const rw = runwayInfo(ap);
            return (
              <article key={ap.icao} className={`airport-card${airportIcao === ap.icao ? " current" : ""}`}>
                <div className="airport-head">
                  <span className="airport-iata">{ap.iata}</span>
                  <span className="airport-name">
                    {ap.name}
                    <small>
                      {ap.icao} • pasy {ap.runways.map((r) => r.designators).join(", ")}
                    </small>
                  </span>
                  {m?.flightCategory && <span className="cat-badge">{m.flightCategory}</span>}
                </div>
                {m ? (
                  <p className="metar-text">
                    <IconWind size={14} /> {decodeMetarPl(m).join(" • ")}
                    <span className="metar-time">METAR {fmtClock(m.obsTime)}</span>
                  </p>
                ) : (
                  <p className="metar-text muted">Brak aktualnego METAR dla tego lotniska.</p>
                )}
                {rw && (
                  <p className="runway-line">
                    Pas w użyciu (wnioskowanie z wiatru): <strong>{rw.designator}</strong> •
                    składowa czołowa {rw.headwind} kt
                  </p>
                )}
                <div className="airport-actions">
                  <button
                    className="primary-btn"
                    onClick={() => {
                      setAirportIcao(ap.icao);
                      setSheet(null);
                      goToMode("airport", ap);
                      buzz();
                    }}
                  >
                    Pokaż makietę
                  </button>
                  <button
                    className="ghost-btn"
                    onClick={() => {
                      setAirportIcao(ap.icao);
                      setSheet(null);
                      goToMode("tower", ap);
                    }}
                  >
                    <IconTower size={16} /> Wieża
                  </button>
                  <button
                    className="ghost-btn"
                    onClick={() => {
                      setAirportIcao(ap.icao);
                      setSheet(null);
                      goToMode("spotter", ap);
                    }}
                  >
                    <IconCamera size={16} /> Spotter
                  </button>
                </div>
              </article>
            );
          })}
        </div>
        <h3 className="section-title">Pozostałe lotniska</h3>
        <div className="airport-list">
          {AIRPORTS.filter((a) => !a.detailed).map((ap) => {
            const m = metarFor(ap.icao);
            const rw = runwayInfo(ap);
            return (
              <button
                key={ap.icao}
                className="airport-row"
                onClick={() => {
                  setAirportIcao(ap.icao);
                  setSheet(null);
                  goToMode("airport", ap);
                  buzz();
                }}
              >
                <span className="airport-iata small">{ap.iata}</span>
                <span className="airport-name">
                  {ap.name}
                  <small>
                    {m
                      ? `${m.tempC !== null ? `${m.tempC}°C • ` : ""}${m.windKt !== null ? `wiatr ${m.windKt} kt` : "cisza"}${rw ? ` • pas ${rw.designator} (wnioskowanie)` : ""}`
                      : "znacznik na mapie • brak METAR"}
                  </small>
                </span>
                <IconChevron size={16} className="row-chev" />
              </button>
            );
          })}
        </div>
        <p className="source-note">
          Układy lotnisk z OpenStreetMap, pogoda NOAA METAR. Pas w użyciu wnioskujemy z wiatru —
          to nie jest oficjalna informacja ATIS.
        </p>
      </BottomSheet>
    )}
    </>
  );
}
