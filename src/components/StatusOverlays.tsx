/** Toast komunikatu i ekran ładowania. Wydzielone z RadarApp.tsx (refaktor rozmiaru pliku, bez zmiany zachowania). */
import {
  IconRadar,
} from "./ui-icons";
import type { Dispatch, SetStateAction } from "react";
import type { AircraftFeed } from "@/lib/types";

interface StatusOverlaysProps {
  feed: AircraftFeed | null;
  fetchError: string | null;
  toast: string | null;
  setRetryNonce: Dispatch<SetStateAction<number>>;
  groundReady: boolean;
}

export default function StatusOverlays({ feed, fetchError, toast, setRetryNonce, groundReady }: StatusOverlaysProps) {
  return (
    <>
    {toast && (
      <div className="toast" role="status">
        {toast}
      </div>
    )}

    {(!feed || !groundReady) && (
      <div className="loading" role="status" aria-label="Ładowanie radaru">
        <div className="loading-card">
          <span className="loading-mark" aria-hidden>
            <IconRadar size={34} />
          </span>
          <h2>Radar 3D Polska</h2>
          <p>
            {fetchError && !feed
              ? `Nie udało się pobrać danych ADS-B: ${fetchError}.`
              : !groundReady
                ? "Buduję mapę satelitarną Polski z rzeźbą terenu…"
                : "Łączę się z radarem ADS-B…"}
          </p>
          <div className="skeleton" aria-hidden>
            <span className="sk sk-wide" />
            <span className="sk sk-mid" />
            <span className="sk sk-wide" />
            <span className="sk sk-short" />
          </div>
          {fetchError && !feed && (
            <button className="primary-btn wide" onClick={() => setRetryNonce((n) => n + 1)}>
              Spróbuj ponownie
            </button>
          )}
        </div>
      </div>
      )}
    </>
  );
}
