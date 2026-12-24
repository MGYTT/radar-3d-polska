/** Wyszukiwarka pełnoekranowa. Wydzielone z RadarApp.tsx (refaktor rozmiaru pliku, bez zmiany zachowania). */
import {
  IconClose,
  IconChevron,
  IconSearch,
  IconShield,
} from "./ui-icons";
import { fmtAlt } from "./radar-shared";
import { AIRPORTS } from "@/lib/geo";
import { isMilitaryType } from "@/lib/aircraft-logic";
import type { Dispatch, SetStateAction } from "react";
import type { AirportInfo } from "@/lib/geo";
import type { Aircraft, CameraMode } from "@/lib/types";
import type { RecentChoice } from "@/lib/ui-state";
import type { SearchResult } from "./radar-shared";

interface SearchOverlayProps {
  setAirportIcao: Dispatch<SetStateAction<string>>;
  query: string;
  setQuery: Dispatch<SetStateAction<string>>;
  searchOpen: boolean;
  setSearchOpen: Dispatch<SetStateAction<boolean>>;
  recents: RecentChoice[];
  aircraft: Aircraft[];
  selectAircraft: (hex: string, openSheet?: boolean) => void;
  goToMode: (next: CameraMode, ap?: AirportInfo, hex?: string | null) => void;
  remember: (item: RecentChoice) => void;
  openRecent: (r: RecentChoice) => void;
  searchResults: SearchResult[];
}

export default function SearchOverlay({ setAirportIcao, query, setQuery, searchOpen, setSearchOpen, recents, aircraft, selectAircraft, goToMode, remember, openRecent, searchResults }: SearchOverlayProps) {
  return (
    <>
    {/* Wyszukiwarka pełnoekranowa */}
    {searchOpen && (
      <div className="search-overlay" role="dialog" aria-modal="true" aria-label="Wyszukiwarka">
        <div className="search-head">
          <label className="search-field">
            <IconSearch size={20} />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Lot, linia, lotnisko, miasto…"
              aria-label="Szukaj lotu, lotniska lub miasta"
              enterKeyHint="search"
            />
            {query && (
              <button onClick={() => setQuery("")} aria-label="Wyczyść wyszukiwanie">
                <IconClose size={16} />
              </button>
            )}
          </label>
          <button
            className="search-cancel"
            onClick={() => {
              setSearchOpen(false);
              setQuery("");
            }}
          >
            Anuluj
          </button>
        </div>
        <div className="search-body">
          {query.trim().length >= 2 ? (
            searchResults.length > 0 ? (
              <div className="search-results">
                {searchResults.map((r) => (
                  <button key={r.key} onClick={r.action}>
                    <span className="tag">{r.tag}</span>
                    <span className="search-result-text">
                      <span className="search-result-title">{r.title}</span>
                      <span className="search-result-sub">{r.sub}</span>
                    </span>
                    <IconChevron size={16} className="row-chev" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <IconSearch size={30} />
                <p>
                  Brak wyników dla „{query.trim()}”. Spróbuj numeru lotu (np. LOT), kodu lotniska
                  (KRK, WAW) albo nazwy miasta.
                </p>
              </div>
            )
          ) : (
            <>
              {recents.length > 0 && (
                <>
                  <h3 className="section-title">Ostatnie wybory</h3>
                  <div className="search-results">
                    {recents.map((r) => (
                      <button key={`${r.kind}-${r.id}`} onClick={() => openRecent(r)}>
                        <span className="tag">
                          {r.kind === "flight" ? "LOT" : r.kind === "airport" ? "LOTNISKO" : "MIASTO"}
                        </span>
                        <span className="search-result-text">
                          <span className="search-result-title">{r.title}</span>
                          <span className="search-result-sub">{r.sub}</span>
                        </span>
                        <IconChevron size={16} className="row-chev" />
                      </button>
                    ))}
                  </div>
                </>
              )}
              <h3 className="section-title">Makiety lotnisk</h3>
              <div className="search-results">
                {AIRPORTS.filter((a) => a.detailed).map((ap) => (
                  <button
                    key={ap.icao}
                    onClick={() => {
                      setSearchOpen(false);
                      setAirportIcao(ap.icao);
                      remember({ kind: "airport", id: ap.icao, title: `${ap.name} (${ap.iata})`, sub: "Lotnisko" });
                      goToMode("airport", ap);
                    }}
                  >
                    <span className="tag">{ap.iata}</span>
                    <span className="search-result-text">
                      <span className="search-result-title">{ap.name}</span>
                      <span className="search-result-sub">Makieta 3D z OSM</span>
                    </span>
                    <IconChevron size={16} className="row-chev" />
                  </button>
                ))}
              </div>
              {aircraft.some((a) => a.military || isMilitaryType(a.typeCode)) && (
                <>
                  <h3 className="section-title">Wojskowe na radarze</h3>
                  <div className="flight-list">
                    {aircraft
                      .filter((a) => a.military || isMilitaryType(a.typeCode))
                      .slice(0, 4)
                      .map((a) => (
                        <button
                          key={a.hex}
                          className="flight-card"
                          onClick={() => {
                            setSearchOpen(false);
                            selectAircraft(a.hex);
                          }}
                        >
                          <span className="flight-badge military" aria-hidden>
                            <IconShield size={20} />
                          </span>
                          <span className="flight-main">
                            <span className="flight-title">
                              {a.callsign ?? a.registration ?? a.hex.toUpperCase()}
                            </span>
                            <span className="flight-sub">
                              {a.typeCode ?? "typ nieznany"} • {fmtAlt(a)}
                            </span>
                          </span>
                          <IconChevron size={16} className="row-chev" />
                        </button>
                      ))}
                  </div>
                </>
              )}
              <p className="source-note">
                Wpisz co najmniej 2 znaki: numer lotu, rejestrację, typ samolotu, kod lotniska
                albo miasto.
              </p>
            </>
          )}
        </div>
      </div>
    )}
    </>
  );
}
