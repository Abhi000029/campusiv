import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import { BedDouble, Building2, Compass, Globe, MapPin } from "lucide-react";
import { phase2Api } from "../api/phase2";
import { phase4Api } from "../api/phase4";
import { phase6Api, type TouristPlace } from "../api/phase6";
import { AppShell } from "../components/AppShell";
import { Spinner } from "../components/Spinner";
import type { Company } from "../types/phase2";
import type { Hotel } from "../types/phase4";

function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = 6371;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

export function MapPage() {
  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);

  const [companies, setCompanies] = useState<Company[]>([]);
  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [touristPlaces, setTouristPlaces] = useState<TouristPlace[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [cityFilter, setCityFilter] = useState("");
  const [showCompanies, setShowCompanies] = useState(true);
  const [showHotels, setShowHotels] = useState(true);
  const [showTourist, setShowTourist] = useState(true);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      phase2Api.listCompanies(),
      phase4Api.listHotels(),
      phase6Api.listTouristPlaces(),
    ])
      .then(([cRes, hRes, tRes]) => {
        setCompanies(cRes.data.items);
        setHotels(hRes.data.items);
        setTouristPlaces(tRes.data.items);
        const allCities = Array.from(
          new Set([...cRes.data.cities, ...hRes.data.cities, ...tRes.data.cities])
        ).sort();
        setCities(allCities);
      })
      .finally(() => setLoading(false));
  }, []);

  const filteredCompanies = useMemo(
    () =>
      companies.filter(
        (c) =>
          (!cityFilter || c.city.toLowerCase() === cityFilter.toLowerCase()) &&
          typeof c.latitude === "number" &&
          typeof c.longitude === "number"
      ),
    [companies, cityFilter]
  );

  const filteredHotels = useMemo(
    () =>
      hotels.filter(
        (h) =>
          (!cityFilter || h.city.toLowerCase() === cityFilter.toLowerCase()) &&
          typeof h.latitude === "number" &&
          typeof h.longitude === "number"
      ),
    [hotels, cityFilter]
  );

  const filteredTourist = useMemo(
    () =>
      touristPlaces.filter(
        (t) => !cityFilter || t.city.toLowerCase() === cityFilter.toLowerCase()
      ),
    [touristPlaces, cityFilter]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapDivRef.current || mapRef.current) return;
    const map = L.map(mapDivRef.current).setView([20.5937, 78.9629], 5);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);
    markersRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [loading]);

  // Render company & hotel pins
  useEffect(() => {
    const map = mapRef.current;
    const layer = markersRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const bounds: L.LatLngExpression[] = [];

    if (showCompanies) {
      filteredCompanies.forEach((c) => {
        const lat = c.latitude!;
        const lng = c.longitude!;
        bounds.push([lat, lng]);
        const icon = L.divIcon({
          className: "campusiv-pin",
          html: `<div style="width:28px;height:28px;border-radius:9999px;background:#2563EB;border:3px solid #fff;box-shadow:0 3px 10px rgba(11,31,58,.35);display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:700;">C</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        L.marker([lat, lng], { icon })
          .bindPopup(
            `<div style="min-width:190px;font-family:Inter,sans-serif;">
              <div style="font-size:10px;font-weight:700;color:#2563EB;text-transform:uppercase;">IV Company</div>
              <div style="font-weight:700;font-size:13px;color:#0B1F3A;margin:2px 0;">${c.name}</div>
              <div style="font-size:11px;color:#475569;">${c.city} · ${c.industry}</div>
              <div style="margin-top:6px;display:flex;gap:8px;font-size:11px;font-weight:600;">
                ${c.website ? `<a href="${c.website}" target="_blank" rel="noopener noreferrer" style="color:#2563EB;">Website ↗</a>` : ""}
                ${c.location_url ? `<a href="${c.location_url}" target="_blank" rel="noopener noreferrer" style="color:#0D9488;">Directions ↗</a>` : ""}
              </div>
            </div>`
          )
          .addTo(layer);
      });
    }

    if (showHotels) {
      filteredHotels.forEach((h) => {
        const lat = h.latitude!;
        const lng = h.longitude!;
        bounds.push([lat, lng]);
        const icon = L.divIcon({
          className: "campusiv-pin",
          html: `<div style="width:26px;height:26px;border-radius:9999px;background:#14B8A6;border:3px solid #fff;box-shadow:0 3px 10px rgba(11,31,58,.3);display:flex;align-items:center;justify-content:center;color:#0B1F3A;font-size:11px;font-weight:800;">H</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        L.marker([lat, lng], { icon })
          .bindPopup(
            `<div style="min-width:190px;font-family:Inter,sans-serif;">
              <div style="font-size:10px;font-weight:700;color:#0D9488;text-transform:uppercase;">Group Hotel</div>
              <div style="font-weight:700;font-size:13px;color:#0B1F3A;margin:2px 0;">${h.name}</div>
              <div style="font-size:11px;color:#475569;">${h.city} · ₹${h.price_per_night_inr}/night · Cap ${h.max_group_capacity}</div>
              <div style="margin-top:6px;display:flex;gap:8px;font-size:11px;font-weight:600;">
                ${h.website ? `<a href="${h.website}" target="_blank" rel="noopener noreferrer" style="color:#2563EB;">Website ↗</a>` : ""}
                ${h.location_url ? `<a href="${h.location_url}" target="_blank" rel="noopener noreferrer" style="color:#0D9488;">Directions ↗</a>` : ""}
              </div>
            </div>`
          )
          .addTo(layer);
      });
    }

    if (showTourist) {
      filteredTourist.forEach((t) => {
        bounds.push([t.latitude, t.longitude]);
        const icon = L.divIcon({
          className: "campusiv-pin",
          html: `<div style="width:26px;height:26px;border-radius:9999px;background:#EA580C;border:3px solid #fff;box-shadow:0 3px 10px rgba(11,31,58,.3);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:800;">T</div>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
        L.marker([t.latitude, t.longitude], { icon })
          .bindPopup(
            `<div style="min-width:190px;font-family:Inter,sans-serif;">
              <div style="font-size:10px;font-weight:700;color:#EA580C;text-transform:uppercase;">Tourist Place · ${t.category}</div>
              <div style="font-weight:700;font-size:13px;color:#0B1F3A;margin:2px 0;">${t.name}</div>
              <div style="font-size:11px;color:#475569;">${t.city} · ${t.best_time} · Entry ₹${t.entry_fee_inr}</div>
              ${t.location_url ? `<div style="margin-top:6px;font-size:11px;font-weight:600;"><a href="${t.location_url}" target="_blank" rel="noopener noreferrer" style="color:#EA580C;">Directions ↗</a></div>` : ""}
            </div>`
          )
          .addTo(layer);
      });
    }

    if (bounds.length > 0) {
      map.fitBounds(L.latLngBounds(bounds).pad(0.18), { maxZoom: 12 });
    }
  }, [filteredCompanies, filteredHotels, filteredTourist, showCompanies, showHotels, showTourist]);

  // Nearest company-hotel pairing insight when a city is selected
  const nearestPair = useMemo(() => {
    if (!cityFilter || !filteredCompanies.length || !filteredHotels.length) return null;
    let best: { company: string; hotel: string; km: number } | null = null;
    for (const c of filteredCompanies) {
      for (const h of filteredHotels) {
        const km = distanceKm(c.latitude!, c.longitude!, h.latitude!, h.longitude!);
        if (!best || km < best.km) {
          best = { company: c.name, hotel: h.name, km };
        }
      }
    }
    return best;
  }, [cityFilter, filteredCompanies, filteredHotels]);

  return (
    <AppShell>
      <div className="space-y-5">
        <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-navy sm:text-3xl">
              Interactive IV &amp; Hotel Map
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Explore all real-life companies (<strong className="text-brand-blue">C</strong>),
              group hotels (<strong className="text-teal-700">H</strong>), and nearby tourist places (
              <strong className="text-orange-600">T</strong>) on one live map.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-navy shadow-soft"
            >
              <option value="">All India</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowCompanies((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                showCompanies ? "border-brand-blue bg-blue-50 text-brand-blue" : "border-slate-200 bg-white text-slate-400"
              }`}
            >
              <Building2 className="h-3.5 w-3.5" /> Companies ({filteredCompanies.length})
            </button>
            <button
              type="button"
              onClick={() => setShowHotels((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                showHotels ? "border-brand-teal bg-brand-teal-soft text-teal-800" : "border-slate-200 bg-white text-slate-400"
              }`}
            >
              <BedDouble className="h-3.5 w-3.5" /> Hotels ({filteredHotels.length})
            </button>
            <button
              type="button"
              onClick={() => setShowTourist((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold ${
                showTourist ? "border-orange-500 bg-orange-50 text-orange-700" : "border-slate-200 bg-white text-slate-400"
              }`}
            >
              <Compass className="h-3.5 w-3.5" /> Tourist ({filteredTourist.length})
            </button>
          </div>
        </section>

        {nearestPair && (
          <div className="flex items-center gap-2 rounded-xl border border-teal-200 bg-brand-teal-soft/50 px-4 py-2.5 text-xs font-medium text-teal-900">
            <MapPin className="h-4 w-4 shrink-0 text-teal-700" />
            <span>
              Closest pair in <strong>{cityFilter}</strong>: <strong>{nearestPair.hotel}</strong>{" "}
              is <strong>{nearestPair.km} km</strong> from <strong>{nearestPair.company}</strong>.
            </span>
          </div>
        )}

        {loading ? (
          <div className="flex h-[520px] items-center justify-center rounded-card border border-slate-200 bg-white">
            <Spinner size="lg" />
          </div>
        ) : (
          <div className="overflow-hidden rounded-card border border-slate-200 bg-white shadow-card">
            <div ref={mapDivRef} className="h-[520px] w-full z-10" />
          </div>
        )}

        <p className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <Globe className="h-3.5 w-3.5" /> Map tiles powered by OpenStreetMap via Leaflet (no API key required).
        </p>
      </div>
    </AppShell>
  );
}
