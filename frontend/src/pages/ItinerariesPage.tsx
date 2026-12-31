import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { phase2Api } from "../api/phase2";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { ItineraryView } from "../components/ItineraryView";
import { Spinner } from "../components/Spinner";
import { useToast } from "../hooks/useToast";
import type { Itinerary } from "../types/phase2";

export function ItinerariesPage() {
  const { showToast } = useToast();
  const [items, setItems] = useState<Itinerary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selected, setSelected] = useState<Itinerary | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const loadItineraries = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await phase2Api.listItineraries();
      setItems(res.data);
    } catch {
      showToast("Failed to load saved itineraries.", "error");
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadItineraries();
  }, [loadItineraries]);

  const handleDelete = async (id: number) => {
    if (!window.confirm("Delete this saved itinerary permanently?")) return;
    setDeletingId(id);
    try {
      await phase2Api.deleteItinerary(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      if (selected?.id === id) setSelected(null);
      showToast("Itinerary deleted.", "info");
    } catch {
      showToast("Could not delete itinerary.", "error");
    } finally {
      setDeletingId(null);
    }
  };

  if (selected) {
    return (
      <AppShell>
        <div className="space-y-5">
          <div className="flex items-center justify-between print:hidden">
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-navy"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to saved itineraries
            </button>
            <Button
              variant="secondary"
              fullWidth={false}
              isLoading={deletingId === selected.id}
              onClick={() => handleDelete(selected.id)}
              className="!border-rose-200 !text-rose-600 hover:!bg-rose-50"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              <span>Delete</span>
            </Button>
          </div>
          <ItineraryView
            itinerary={selected}
            onUpdated={(updated) => {
              setSelected(updated);
              setItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
            }}
          />
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-navy sm:text-3xl">
              My Itineraries
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              All Industrial Visit schedules you generated and saved.
            </p>
          </div>
          <Link to="/planner">
            <Button fullWidth={false}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>New AI Itinerary</span>
            </Button>
          </Link>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-16 text-brand-blue">
            <Spinner size="lg" />
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-card border border-dashed border-slate-300 bg-white p-12 text-center">
            <p className="font-display text-base font-bold text-navy">
              No saved itineraries yet
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Head to the AI Planner to create your first structured Industrial Visit schedule.
            </p>
            <Link to="/planner" className="mt-5 inline-block">
              <Button fullWidth={false}>Open AI Planner</Button>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {items.map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-card border border-slate-200/80 bg-white p-5 shadow-soft transition-shadow hover:shadow-card"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-teal-soft px-2.5 py-0.5 text-[11px] font-semibold text-teal-800">
                      <Sparkles className="h-3 w-3" />
                      {item.generation_mode === "ai" ? "Gemini AI" : "Smart Plan"}
                    </span>
                    <span className="text-[11px] font-medium text-slate-400">
                      {new Date(item.created_at).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </div>

                  <h2 className="mt-3 font-display text-lg font-bold text-navy">
                    {item.title}
                  </h2>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                    {item.plan.summary}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-3 text-xs font-medium text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-brand-teal" />
                      {item.destination_city}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-brand-blue" />
                      {item.duration_days} day{item.duration_days > 1 ? "s" : ""}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5 text-slate-400" />
                      {item.student_count} students
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2 border-t border-slate-100 pt-3.5">
                  <Button
                    fullWidth={false}
                    onClick={() => setSelected(item)}
                    className="flex-1 !py-2 !text-xs"
                  >
                    Open Itinerary
                  </Button>
                  <button
                    type="button"
                    disabled={deletingId === item.id}
                    onClick={() => handleDelete(item.id)}
                    aria-label={`Delete ${item.title}`}
                    className="rounded-xl border border-slate-200 p-2 text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
