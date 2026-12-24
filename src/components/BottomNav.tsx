/** Dolna nawigacja aplikacji. Wydzielone z RadarApp.tsx (refaktor rozmiaru pliku, bez zmiany zachowania). */
import {
  IconEye,
  IconMenu,
  IconPlane,
  IconRadar,
  IconTower,
} from "./ui-icons";
import type { Dispatch, SetStateAction } from "react";
import type { AirportInfo } from "@/lib/geo";
import type { FlightAlert } from "@/lib/mechanics";
import type { CameraMode } from "@/lib/types";
import type { SheetId } from "@/lib/ui-state";

interface BottomNavProps {
  sheet: SheetId | null;
  setSheet: Dispatch<SetStateAction<SheetId | null>>;
  alerts: FlightAlert[];
  buzz: (ms?: number) => void;
  openSheet: (id: SheetId | null) => void;
  counts: { total: number; filtered: number };
  goToMode: (next: CameraMode, ap?: AirportInfo, hex?: string | null) => void;
}

export default function BottomNav({ sheet, setSheet, alerts, buzz, openSheet, counts, goToMode }: BottomNavProps) {
  return (
    <>
    {/* Dolna nawigacja aplikacji */}
    <nav className="tabbar" aria-label="Nawigacja aplikacji">
      <button
        className={sheet === null ? "active" : ""}
        aria-current={sheet === null ? "page" : undefined}
        onClick={() => {
          setSheet(null);
          goToMode("poland");
          buzz(8);
        }}
      >
        <IconRadar size={23} />
        <span>Radar</span>
      </button>
      <button
        className={sheet === "flights" || sheet === "flight" ? "active" : ""}
        aria-current={sheet === "flights" ? "page" : undefined}
        onClick={() => {
          openSheet(sheet === "flights" ? null : "flights");
          buzz(8);
        }}
      >
        <IconPlane size={23} />
        <span>Loty</span>
        {counts.filtered > 0 && <span className="tab-badge">{counts.filtered}</span>}
      </button>
      <button
        className={sheet === "airports" ? "active" : ""}
        aria-current={sheet === "airports" ? "page" : undefined}
        onClick={() => {
          openSheet(sheet === "airports" ? null : "airports");
          buzz(8);
        }}
      >
        <IconTower size={23} />
        <span>Lotniska</span>
      </button>
      <button
        className={sheet === "views" ? "active" : ""}
        aria-current={sheet === "views" ? "page" : undefined}
        onClick={() => {
          openSheet(sheet === "views" ? null : "views");
          buzz(8);
        }}
      >
        <IconEye size={23} />
        <span>Widoki</span>
      </button>
      <button
        className={sheet === "menu" ? "active" : ""}
        aria-current={sheet === "menu" ? "page" : undefined}
        onClick={() => {
          openSheet(sheet === "menu" ? null : "menu");
          buzz(8);
        }}
      >
        <IconMenu size={23} />
        <span>Menu</span>
        {alerts.length > 0 && <span className="tab-badge alert">{alerts.length}</span>}
      </button>
    </nav>
    </>
  );
}
