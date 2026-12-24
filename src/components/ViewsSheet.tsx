/** Arkusz widoków kamery. Wydzielone z RadarApp.tsx (refaktor rozmiaru pliku, bez zmiany zachowania). */
import {
  IconCheck,
  IconTour,
} from "./ui-icons";
import BottomSheet from "./BottomSheet";
import { VIEWS } from "./radar-shared";
import type { Dispatch, SetStateAction } from "react";
import type { AirportInfo } from "@/lib/geo";
import type { Aircraft, CameraMode } from "@/lib/types";
import type { SheetId, SheetSnap } from "@/lib/ui-state";

interface ViewsSheetProps {
  mode: CameraMode;
  sheet: SheetId | null;
  setSheet: Dispatch<SetStateAction<SheetId | null>>;
  sheetSnap: SheetSnap;
  setSheetSnap: Dispatch<SetStateAction<SheetSnap>>;
  tour: boolean;
  setTour: Dispatch<SetStateAction<boolean>>;
  airport: AirportInfo;
  buzz: (ms?: number) => void;
  selected: Aircraft | null;
  goToMode: (next: CameraMode, ap?: AirportInfo, hex?: string | null) => void;
  airborneCount: number;
}

export default function ViewsSheet({ mode, sheet, setSheet, sheetSnap, setSheetSnap, tour, setTour, airport, buzz, selected, goToMode, airborneCount }: ViewsSheetProps) {
  return (
    <>
    {sheet === "views" && (
      <BottomSheet
        title="Widoki kamery"
        subtitle={`Lotnisko: ${airport.name} (${airport.iata})${selected ? ` • lot: ${selected.callsign ?? selected.hex.toUpperCase()}` : ""}`}
        snap={sheetSnap}
        onSnapChange={setSheetSnap}
        onClose={() => setSheet(null)}
      >
        <div className="views-grid">
          {VIEWS.map((v) => {
            const disabled =
              v.needs === "samolot" && !selected && airborneCount === 0;
            return (
              <button
                key={v.id}
                className={`view-card${mode === v.id && !tour ? " active" : ""}`}
                disabled={disabled}
                onClick={() => {
                  setSheet(null);
                  goToMode(v.id);
                  buzz();
                }}
              >
                <span className="view-icon" aria-hidden>
                  <v.Icon size={24} />
                </span>
                <span className="view-label">{v.label}</span>
                <span className="view-desc">{v.desc}</span>
                {v.needs && (
                  <span className="view-needs">
                    {v.needs === "samolot"
                      ? selected
                        ? `lot ${selected.callsign ?? selected.hex.toUpperCase()}`
                        : airborneCount > 0
                          ? "wybierze najwyższy lot"
                          : "wymaga samolotu w powietrzu"
                      : `${airport.iata} ${airport.city}`}
                  </span>
                )}
                {mode === v.id && !tour && (
                  <span className="view-check" aria-hidden>
                    <IconCheck size={14} />
                  </span>
                )}
              </button>
            );
          })}
          <button
            className={`view-card wide${tour ? " active" : ""}`}
            onClick={() => {
              setSheet(null);
              setTour((v) => !v);
              buzz();
            }}
          >
            <span className="view-icon" aria-hidden>
              <IconTour size={24} />
            </span>
            <span className="view-label">{tour ? "Zatrzymaj auto-tour" : "Kinowy auto-tour"}</span>
            <span className="view-desc">
              Kamera sama odwiedza lotniska i ciekawe loty co 9 sekund.
            </span>
          </button>
        </div>
        <p className="source-note">
          Gesty na mapie: przeciąganie obraca, szczypanie przybliża, dwa palce pochylają widok.
        </p>
      </BottomSheet>
    )}
    </>
  );
}
