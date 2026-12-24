/** Arkusz listy lotów z filtrami i sortowaniem. Wydzielone z RadarApp.tsx (refaktor rozmiaru pliku, bez zmiany zachowania). */
import {
  IconPlane,
  IconStar,
} from "./ui-icons";
import BottomSheet from "./BottomSheet";
import { FILTERS } from "./radar-shared";
import type { Dispatch, SetStateAction, ReactNode } from "react";
import type { Aircraft, AircraftFeed, FilterId } from "@/lib/types";
import type { FlightSort, SheetId, SheetSnap } from "@/lib/ui-state";
import type { ReplayState } from "./radar-shared";

interface FlightsSheetProps {
  feed: AircraftFeed | null;
  filter: FilterId;
  setFilter: Dispatch<SetStateAction<FilterId>>;
  sheet: SheetId | null;
  setSheet: Dispatch<SetStateAction<SheetId | null>>;
  sheetSnap: SheetSnap;
  setSheetSnap: Dispatch<SetStateAction<SheetSnap>>;
  sort: FlightSort;
  setSort: Dispatch<SetStateAction<FlightSort>>;
  favOnly: boolean;
  setFavOnly: Dispatch<SetStateAction<boolean>>;
  replay: ReplayState | null;
  buzz: (ms?: number) => void;
  counts: { total: number; filtered: number };
  ageSec: number | null;
  listFlights: Aircraft[];
  filterCount: (id: FilterId) => number;
  airborneCount: number;
  flightRow: (a: Aircraft) => ReactNode;
}

export default function FlightsSheet({ feed, filter, setFilter, sheet, setSheet, sheetSnap, setSheetSnap, sort, setSort, favOnly, setFavOnly, replay, buzz, counts, ageSec, listFlights, filterCount, airborneCount, flightRow }: FlightsSheetProps) {
  return (
    <>
    {sheet === "flights" && (
      <BottomSheet
        title="Loty na radarze"
        subtitle={`${counts.filtered} z ${counts.total} • ${airborneCount} w powietrzu${replay ? " • REPLAY" : ` • ${feed?.source ?? ""} ${ageSec ?? "—"}s temu`}`}
        snap={sheetSnap}
        onSnapChange={setSheetSnap}
        onClose={() => setSheet(null)}
      >
        <div className="segmented scroll-x" role="tablist" aria-label="Filtry lotów">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              role="tab"
              aria-selected={filter === f.id}
              className={filter === f.id ? "active" : ""}
              onClick={() => {
                setFilter(f.id);
                buzz(8);
              }}
            >
              {f.label}
              <span className="seg-n">{filterCount(f.id)}</span>
            </button>
          ))}
        </div>
        <div className="list-tools">
          <div className="segmented small" aria-label="Sortowanie lotów">
            {(
              [
                ["priority", "Ważne"],
                ["altitude", "Wysokość"],
                ["speed", "Prędkość"],
                ["name", "Nazwa"],
              ] as [FlightSort, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                className={sort === id ? "active" : ""}
                aria-pressed={sort === id}
                onClick={() => setSort(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            className={`fav-toggle${favOnly ? " active" : ""}`}
            aria-pressed={favOnly}
            onClick={() => setFavOnly((v) => !v)}
          >
            <IconStar size={15} filled={favOnly} /> Ulubione
          </button>
        </div>
        {listFlights.length === 0 ? (
          <div className="empty-state">
            <IconPlane size={30} />
            <p>
              {favOnly
                ? "Brak ulubionych lotów na radarze. Oznacz lot gwiazdką w jego karcie."
                : "Brak lotów dla wybranego filtra w ostatnim odczycie ADS-B."}
            </p>
          </div>
        ) : (
          <div className="flight-list">{listFlights.map(flightRow)}</div>
        )}
      </BottomSheet>
    )}
    </>
  );
}
