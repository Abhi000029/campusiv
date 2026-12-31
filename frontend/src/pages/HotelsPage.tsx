import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  BedDouble,
  Globe,
  IndianRupee,
  Mail,
  MapPin,
  Phone,
  Plus,
  Search,
  Star,
  Users,
  X,
} from "lucide-react";
import { phase4Api } from "../api/phase4";
import { phase5Api } from "../api/phase5";
import { ApiError } from "../api/client";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { InputField } from "../components/InputField";
import { Spinner } from "../components/Spinner";
import { useToast } from "../hooks/useToast";
import type { Hotel } from "../types/phase4";
import type { HotelBookingItem } from "../types/phase5";

export function HotelsPage() {
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();

  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [bookings, setBookings] = useState<HotelBookingItem[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState(() => searchParams.get("q") || "");
  const [cityFilter, setCityFilter] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [bookingHotel, setBookingHotel] = useState<Hotel | null>(null);
  const [bookGuests] = useState(40);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: "",
    city: "Bengaluru",
    state: "Karnataka",
    address: "",
    star_rating: 4.0,
    price_per_night_inr: 1000,
    max_group_capacity: 60,
    amenities: "Bus Parking, Free Breakfast, Wi-Fi",
    description: "",
    website: "",
    contact_phone: "",
    contact_email: "",
  });

  const loadHotels = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await phase4Api.listHotels({
        q: search.trim() || undefined,
        city: cityFilter || undefined,
        max_price: maxPrice ? Number(maxPrice) : undefined,
      });
      setHotels(res.data.items);
      setCities(res.data.cities);
    } catch {
      showToast("Could not load hotels right now.", "error");
    } finally {
      setIsLoading(false);
    }
  }, [search, cityFilter, maxPrice, showToast]);

  useEffect(() => {
    const t = window.setTimeout(() => void loadHotels(), 180);
    return () => window.clearTimeout(t);
  }, [loadHotels]);

  const loadBookings = useCallback(async () => {
    try {
      const res = await phase5Api.listHotelBookings();
      setBookings(res.data);
    } catch {
      /* non-blocking */
    }
  }, []);

  useEffect(() => {
    void loadBookings();
  }, [loadBookings]);

  const handleQuickBook = async (hotel: Hotel) => {
    setBookingHotel(hotel);
    setSaving(true);
    try {
      const res = await phase5Api.createHotelBooking({
        hotel_id: hotel.id,
        guest_count: bookGuests,
        send_email: true,
      });
      showToast(res.message, "success");
      void loadBookings();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not book hotel.", "error");
    } finally {
      setSaving(false);
      setBookingHotel(null);
    }
  };

  useEffect(() => {
    const qParam = searchParams.get("q");
    if (qParam !== null) setSearch(qParam);
  }, [searchParams]);

  const handleAddHotel = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await phase4Api.registerHotel(form);
      showToast(res.message, "success");
      setShowAdd(false);
      setForm({
        name: "",
        city: "Bengaluru",
        state: "Karnataka",
        address: "",
        star_rating: 4.0,
        price_per_night_inr: 1000,
        max_group_capacity: 60,
        amenities: "Bus Parking, Free Breakfast, Wi-Fi",
        description: "",
        website: "",
        contact_phone: "",
        contact_email: "",
      });
      void loadHotels();
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : "Could not add hotel.", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-navy sm:text-3xl">
              Hotels &amp; Group Stays
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Verified student-group accommodations with direct websites and contact numbers.
            </p>
          </div>
          <Button fullWidth={false} onClick={() => setShowAdd(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Hotel</span>
          </Button>
        </section>

        {/* Filter Bar */}
        <section className="rounded-card border border-slate-200/80 bg-white p-4 shadow-soft">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="relative md:col-span-6">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search hotels, cities, or amenities (e.g. Bus Parking)..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pl-10 pr-3.5 text-sm text-navy focus:border-brand-blue focus:bg-white"
              />
            </div>
            <select
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy md:col-span-3"
            >
              <option value="">All Cities</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy md:col-span-3"
            >
              <option value="">Any Price / Night</option>
              <option value="900">Under ₹900 / night</option>
              <option value="1200">Under ₹1,200 / night</option>
              <option value="1500">Under ₹1,500 / night</option>
            </select>
          </div>
        </section>

        {/* Active Hotel Bookings Strip */}
        {bookings.length > 0 && (
          <section className="rounded-card border border-teal-200 bg-white p-4 shadow-soft">
            <h2 className="font-display text-sm font-bold text-navy">
              My Group Hotel Bookings ({bookings.length})
            </h2>
            <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {bookings.slice(0, 4).map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-surface px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold text-navy">{b.hotel_name}</p>
                    <p className="text-slate-500">
                      {b.guest_count} guests · {b.rooms_needed} rooms · est. ₹
                      {b.estimated_total_inr.toLocaleString("en-IN")}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="rounded-full bg-brand-teal-soft px-2 py-0.5 text-[10px] font-bold uppercase text-teal-800">
                      {b.status}
                    </span>
                    {b.status === "pending" && (
                      <button
                        type="button"
                        onClick={() =>
                          void phase5Api
                            .updateBookingStatus(b.id, "cancelled")
                            .then(() => void loadBookings())
                        }
                        className="text-[10px] font-semibold text-rose-600 hover:underline"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Hotel Cards */}
        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-brand-blue">
            <Spinner size="lg" />
          </div>
        ) : hotels.length === 0 ? (
          <div className="rounded-card border border-dashed border-slate-300 bg-white p-12 text-center">
            <BedDouble className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-3 font-display text-base font-bold text-navy">No hotels found</p>
            <p className="mt-1 text-sm text-slate-500">Try clearing filters or adding a hotel.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {hotels.map((hotel) => (
              <article
                key={hotel.id}
                className="flex flex-col justify-between rounded-card border border-slate-200/80 bg-white p-5 shadow-soft transition-shadow hover:shadow-card"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-700">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      {hotel.star_rating.toFixed(1)}
                    </span>
                    <span className="inline-flex items-center gap-0.5 font-display text-sm font-bold text-navy">
                      <IndianRupee className="h-3.5 w-3.5 text-brand-blue" />
                      {hotel.price_per_night_inr}
                      <span className="text-[11px] font-normal text-slate-400">/night</span>
                    </span>
                  </div>

                  <h2 className="mt-3 font-display text-lg font-bold text-navy">{hotel.name}</h2>
                  <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5 text-brand-teal" />
                    {hotel.address} · {hotel.city}, {hotel.state}
                  </p>
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-600">
                    {hotel.description}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {hotel.amenities.map((a) => (
                      <span
                        key={a}
                        className="rounded-lg bg-surface px-2.5 py-1 text-[11px] font-medium text-slate-600"
                      >
                        {a}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600">
                    <span className="inline-flex items-center gap-1 font-semibold text-navy">
                      <Users className="h-3.5 w-3.5 text-brand-blue" />
                      Max Group: {hotel.max_group_capacity}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Mail className="h-3.5 w-3.5 text-slate-400" />
                      {hotel.contact_email}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {hotel.location_url && (
                      <a
                        href={hotel.location_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold text-navy transition-colors hover:border-brand-teal hover:bg-teal-50/40"
                      >
                        <MapPin className="h-3.5 w-3.5 text-brand-teal" />
                        <span>View Map</span>
                      </a>
                    )}
                    {hotel.contact_phone && (
                      <a
                        href={`tel:${hotel.contact_phone.replace(/\s+/g, "")}`}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold text-navy transition-colors hover:border-brand-teal hover:bg-teal-50/40"
                      >
                        <Phone className="h-3.5 w-3.5 text-brand-teal" />
                        <span>{hotel.contact_phone}</span>
                      </a>
                    )}
                    {hotel.website && (
                      <a
                        href={hotel.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand-blue px-3 py-2 font-semibold text-white transition-colors hover:bg-brand-blue-hover"
                      >
                        <Globe className="h-3.5 w-3.5" />
                        <span>Official Website</span>
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={saving && bookingHotel?.id === hotel.id}
                      onClick={() => void handleQuickBook(hotel)}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-navy px-3 py-2 font-semibold text-white transition-colors hover:bg-navy-800 disabled:opacity-60"
                    >
                      <span>{saving && bookingHotel?.id === hotel.id ? "Booking..." : "Request Booking"}</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Add Hotel Modal */}
      <AnimatePresence>
        {showAdd && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <motion.div
              className="fixed inset-0 bg-navy/60 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowAdd(false)}
            />
            <motion.div
              className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-card bg-white p-6 shadow-card"
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
            >
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="absolute right-4 top-4 rounded-xl p-2 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
              <h2 className="font-display text-xl font-bold text-navy">List a Hotel</h2>
              <form onSubmit={handleAddHotel} className="mt-4 space-y-3.5">
                <InputField
                  id="hotel-name"
                  label="Hotel Name"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  required
                />
                <div className="grid grid-cols-2 gap-3">
                  <InputField
                    id="hotel-city"
                    label="City"
                    value={form.city}
                    onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                    required
                  />
                  <InputField
                    id="hotel-state"
                    label="State"
                    value={form.state}
                    onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                    required
                  />
                </div>
                <InputField
                  id="hotel-address"
                  label="Address"
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                  required
                />
                <div className="grid grid-cols-2 gap-3">
                  <InputField
                    id="hotel-price"
                    label="Price / Night (INR)"
                    type="number"
                    min={100}
                    value={form.price_per_night_inr}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, price_per_night_inr: Number(e.target.value) || 800 }))
                    }
                    required
                  />
                  <InputField
                    id="hotel-cap"
                    label="Max Group Capacity"
                    type="number"
                    min={5}
                    value={form.max_group_capacity}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, max_group_capacity: Number(e.target.value) || 50 }))
                    }
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <InputField
                    id="hotel-phone"
                    label="Contact Phone"
                    placeholder="+91 80 4000 1234"
                    value={form.contact_phone}
                    onChange={(e) => setForm((f) => ({ ...f, contact_phone: e.target.value }))}
                    required
                  />
                  <InputField
                    id="hotel-email"
                    label="Contact Email"
                    type="email"
                    value={form.contact_email}
                    onChange={(e) => setForm((f) => ({ ...f, contact_email: e.target.value }))}
                    required
                  />
                </div>
                <InputField
                  id="hotel-website"
                  label="Website URL"
                  placeholder="https://yourhotel.com"
                  value={form.website}
                  onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))}
                />
                <InputField
                  id="hotel-amenities"
                  label="Amenities (comma-separated)"
                  value={form.amenities}
                  onChange={(e) => setForm((f) => ({ ...f, amenities: e.target.value }))}
                />
                <div className="space-y-1.5">
                  <label htmlFor="hotel-desc" className="block text-xs font-semibold uppercase text-slate-600">
                    Description
                  </label>
                  <textarea
                    id="hotel-desc"
                    rows={2}
                    required
                    value={form.description}
                    onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-navy"
                  />
                </div>
                <div className="flex gap-2.5 pt-2">
                  <Button type="button" variant="secondary" onClick={() => setShowAdd(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" isLoading={saving}>
                    Save Hotel
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </AppShell>
  );
}
