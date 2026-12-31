import { useEffect, useRef } from "react";
import L from "leaflet";
import type { RouteStop } from "../api/phase6";

const PIN_STYLES: Record<RouteStop["kind"], { bg: string; label: string }> = {
  hotel: { bg: "#0d9488", label: "H" },
  company: { bg: "#2563eb", label: "C" },
  tourist: { bg: "#ea580c", label: "T" },
};

export function RouteMap({
  stops,
  heightClass = "h-80",
}: {
  stops: RouteStop[];
  heightClass?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current || stops.length === 0) return;

    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(containerRef.current, { scrollWheelZoom: false });
    mapRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);

    const latlngs: L.LatLngExpression[] = stops.map((s) => [s.latitude, s.longitude]);

    // Dashed route polyline connecting stops in optimized order
    if (latlngs.length >= 2) {
      L.polyline(latlngs, {
        color: "#0b1f3a",
        weight: 3,
        opacity: 0.85,
        dashArray: "7 6",
      }).addTo(map);
    }

    stops.forEach((s) => {
      const style = PIN_STYLES[s.kind];
      const icon = L.divIcon({
        className: "campusiv-route-pin",
        html: `<div style="background:${style.bg};color:#fff;width:30px;height:30px;border-radius:9999px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:12px;border:2.5px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.28);">${s.order}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
      L.marker([s.latitude, s.longitude], { icon })
        .addTo(map)
        .bindPopup(
          `<div style="min-width:170px;font-family:Inter,sans-serif;">
            <strong style="color:#0b1f3a;">#${s.order} ${s.name}</strong><br/>
            <span style="font-size:11px;color:${style.bg};font-weight:700;text-transform:uppercase;">${s.kind}</span>
            <div style="font-size:11px;color:#475569;margin-top:3px;">${s.note}</div>
            ${s.distance_from_prev_km > 0 ? `<div style="font-size:11px;color:#64748b;margin-top:2px;">+${s.distance_from_prev_km} km · ~${s.est_drive_minutes} min drive</div>` : ""}
          </div>`
        );
    });

    if (latlngs.length === 1) {
      map.setView(latlngs[0], 13);
    } else {
      map.fitBounds(L.latLngBounds(latlngs), { padding: [36, 36] });
    }

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [stops]);

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        className={`w-full overflow-hidden rounded-xl border border-slate-200 ${heightClass}`}
      />
      <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-brand-teal" /> Hotel Base
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-brand-blue" /> Company Visit
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-full bg-orange-600" /> Tourist Place
        </span>
      </div>
    </div>
  );
}
