/** Pasek górny, status, toast alertu, przyciski mapy, minimapa, HUD, atrybucja i pasek replayu. Wydzielone z RadarApp.tsx (refaktor rozmiaru pliku, bez zmiany zachowania). */
import {
  IconAlert,
  IconClose,
  IconCompass,
  IconLayers,
  IconMinus,
  IconPause,
  IconPlay,
  IconPlus,
  IconRadar,
  IconReplay,
  IconSearch,
  IconShield,
  IconStar,
  IconTarget,
} from "./ui-icons";
import { alertText, fmtClock } from "./radar-shared";
import { LAYER_ATTRIBUTION } from "@/lib/tiles";
import { minimapHidden } from "@/lib/ui-state";
import type { Dispatch, SetStateAction, RefObject } from "react";
import type { AirportInfo } from "@/lib/geo";
import type { FlightAlert } from "@/lib/mechanics";
import type { MapLayerId } from "@/lib/tiles";
import type { Aircraft, AircraftFeed, CameraMode } from "@/lib/types";
import type { SheetId } from "@/lib/ui-state";
import type { ReplayState } from "./radar-shared";

interface RadarChromeProps {
  feed: AircraftFeed | null;
  fetchError: string | null;
  mode: CameraMode;
  sheet: SheetId | null;
  setSheet: Dispatch<SetStateAction<SheetId | null>>;
  setSearchOpen: Dispatch<SetStateAction<boolean>>;
  alertToast: FlightAlert | null;
  setAlertToast: Dispatch<SetStateAction<FlightAlert | null>>;
  setRetryNonce: Dispatch<SetStateAction<number>>;
  compassRef: RefObject<HTMLSpanElement | null>;
  minimapRef: RefObject<HTMLCanvasElement | null>;
  layer: MapLayerId;
  tour: boolean;
  setTour: Dispatch<SetStateAction<boolean>>;
  replay: ReplayState | null;
  setReplay: Dispatch<SetStateAction<ReplayState | null>>;
  setReplayTick: Dispatch<SetStateAction<number>>;
  buzz: (ms?: number) => void;
  openSheet: (id: SheetId | null) => void;
  counts: { total: number; filtered: number };
  selected: Aircraft | null;
  ageSec: number | null;
  stale: boolean;
  selectAircraft: (hex: string, openSheet?: boolean) => void;
  goToMode: (next: CameraMode, ap?: AirportInfo, hex?: string | null) => void;
  zoomBy: (factor: number) => void;
  replayRange: { from: number; to: number } | null;
  resetNorth: () => void;
}

export default function RadarChrome({ feed, fetchError, mode, sheet, setSheet, setSearchOpen, alertToast, setAlertToast, setRetryNonce, compassRef, minimapRef, layer, tour, setTour, replay, setReplay, setReplayTick, buzz, openSheet, counts, selected, ageSec, stale, selectAircraft, goToMode, zoomBy, replayRange, resetNorth }: RadarChromeProps) {
  return (
    <>
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden>
          <IconRadar size={21} />
        </span>
        <span className="brand-text">
          <span className="brand-name">
            Radar <em>3D</em> Polska
          </span>
          <span className="brand-sub">Samoloty na żywo</span>
        </span>
      </div>
      <div
        className={`live-pill${stale || fetchError ? " stale" : ""}${replay ? " replay" : ""}`}
        aria-live="polite"
        title={feed ? `Źródło ${feed.source}, odczyt sprzed ${ageSec}s` : "Łączenie"}
      >
        <span className="live-dot" aria-hidden />
        <span className="live-count">{feed ? counts.filtered : "…"}</span>
        <span className="live-meta">
          {replay
            ? `REPLAY ${fmtClock(replay.at)}`
            : feed
              ? stale
                ? `nieaktualne ${ageSec}s`
                : `LIVE • ${ageSec}s`
              : "łączenie…"}
        </span>
      </div>
      <button className="top-btn" onClick={() => setSearchOpen(true)} aria-label="Szukaj lotu, lotniska lub miasta">
        <IconSearch size={21} />
      </button>
      <button
        className={`top-btn${sheet === "menu" ? " active" : ""}`}
        onClick={() => openSheet(sheet === "menu" ? null : "menu")}
        aria-label="Warstwy mapy i menu"
      >
        <IconLayers size={21} />
      </button>
    </header>

    {(stale || (fetchError && feed)) && !replay && (
      <div className="status-chip" role="status">
        <IconAlert size={15} />
        <span>
          {fetchError
            ? `Błąd odświeżania — ostatni odczyt sprzed ${ageSec}s.`
            : `Dane nieaktualne — ostatni odczyt sprzed ${ageSec}s.`}
        </span>
        <button onClick={() => setRetryNonce((n) => n + 1)}>Ponów</button>
      </div>
    )}

    {alertToast && (
      <div className={`alert-toast ${alertToast.kind}`} role="alert">
        <span className="alert-toast-icon" aria-hidden>
          {alertToast.kind === "squawk" ? (
            <IconAlert size={18} />
          ) : alertToast.kind === "military" ? (
            <IconShield size={18} />
          ) : (
            <IconStar size={18} filled />
          )}
        </span>
        <button
          className="alert-toast-text"
          onClick={() => {
            selectAircraft(alertToast.hex);
            setAlertToast(null);
          }}
        >
          {alertText(alertToast)}
          <small>{fmtClock(alertToast.at)} — dotknij, aby zobaczyć</small>
        </button>
        <button
          className="alert-toast-close"
          onClick={() => setAlertToast(null)}
          aria-label="Zamknij alert"
        >
          <IconClose size={15} />
        </button>
      </div>
    )}

    {tour && (
      <button
        className="tour-stop"
        onClick={() => {
          setTour(false);
          buzz();
        }}
      >
        <IconPause size={15} /> Zatrzymaj auto-tour
      </button>
    )}

    {/* Przyciski mapy po prawej */}
    <div className="map-controls">
      <button
        className={sheet === "menu" ? "active" : ""}
        onClick={() => openSheet(sheet === "menu" ? null : "menu")}
        aria-label="Warstwy mapy"
      >
        <IconLayers size={20} />
      </button>
      <button
        onClick={() => {
          setSheet(null);
          goToMode("poland");
          buzz();
        }}
        aria-label="Wycentruj na Polsce"
      >
        <IconTarget size={20} />
      </button>
      <button onClick={resetNorth} aria-label="Resetuj północ (kompas)">
        <span ref={compassRef} className="compass-needle" aria-hidden>
          <IconCompass size={20} />
        </span>
      </button>
      <div className="zoom-group">
        <button onClick={() => zoomBy(0.68)} aria-label="Przybliż">
          <IconPlus size={20} />
        </button>
        <span className="zoom-sep" aria-hidden />
        <button onClick={() => zoomBy(1.45)} aria-label="Oddal">
          <IconMinus size={20} />
        </button>
      </div>
    </div>

    {!minimapHidden(sheet, mode) && (
      <canvas ref={minimapRef} className="minimap" width={132} height={118} aria-hidden />
    )}

    {mode === "cockpit" && selected && (
      <div className="hud" aria-label="HUD kokpitu">
        <div className="hud-top">
          {selected.callsign ?? selected.registration ?? selected.hex.toUpperCase()}
          {selected.typeCode ? ` • ${selected.typeCode}` : ""}
        </div>
        <div className="hud-grid">
          <div>
            <span className="hud-k">SPD</span>
            <span className="hud-v">{selected.groundSpeedKt ? Math.round(selected.groundSpeedKt) : "—"}</span>
            <span className="hud-u">kt</span>
          </div>
          <div>
            <span className="hud-k">ALT</span>
            <span className="hud-v">
              {selected.altFt ? Math.round(selected.altFt).toLocaleString("pl-PL") : "—"}
            </span>
            <span className="hud-u">ft</span>
          </div>
          <div>
            <span className="hud-k">HDG</span>
            <span className="hud-v">
              {selected.trackDeg !== null ? String(Math.round(selected.trackDeg)).padStart(3, "0") : "—"}°
            </span>
          </div>
          <div>
            <span className="hud-k">V/S</span>
            <span className="hud-v">
              {selected.verticalRateFpm !== null
                ? `${selected.verticalRateFpm > 0 ? "+" : ""}${Math.round(selected.verticalRateFpm)}`
                : "—"}
            </span>
          </div>
        </div>
        <div className="hud-cross" aria-hidden>
          <span />
        </div>
      </div>
    )}

    <div className="attribution" title={LAYER_ATTRIBUTION[layer]}>
      Powered by Esri • ADS-B:{" "}
      <a href="https://adsb.fi" target="_blank" rel="noreferrer">
        adsb.fi
      </a>
      {feed?.source === "adsb.lol" ? (
        <>
          {" / "}
          <a href="https://adsb.lol" target="_blank" rel="noreferrer">
            adsb.lol
          </a>
        </>
      ) : null}{" "}
      • lotniska © OpenStreetMap • DEM Tilezen/SRTM
    </div>

    {/* Replay — pasek nad nawigacją, zawsze oznaczony jako nie-live */}
    {replay && replayRange && (
      <div className="replay-bar">
        <span className="replay-badge">
          <IconReplay size={15} /> REPLAY {fmtClock(replay.at)}
        </span>
        <input
          type="range"
          min={replayRange.from}
          max={replayRange.to}
          step={1000}
          value={replay.at}
          aria-label="Pozycja replayu"
          onChange={(e) => {
            setReplay({ ...replay, at: Number(e.target.value), playing: false });
            setReplayTick((t) => t + 1);
          }}
        />
        <button
          onClick={() => setReplay({ ...replay, playing: !replay.playing })}
          aria-label={replay.playing ? "Pauza replayu" : "Odtwarzaj replay"}
        >
          {replay.playing ? <IconPause size={16} /> : <IconPlay size={16} />}
        </button>
        <button
          onClick={() => setReplay({ ...replay, speed: replay.speed >= 16 ? 1 : replay.speed * 2 })}
          aria-label="Prędkość replayu"
        >
          {replay.speed}×
        </button>
        <button
          className="live-return"
          onClick={() => {
            setReplay(null);
            setReplayTick((t) => t + 1);
            buzz();
          }}
        >
          <span className="live-dot" aria-hidden /> LIVE
        </button>
      </div>
    )}
    </>
  );
}
