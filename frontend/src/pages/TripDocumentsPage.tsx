import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, FileText, Printer } from "lucide-react";
import { phase3Api } from "../api/phase3";
import { AppShell } from "../components/AppShell";
import { Button } from "../components/Button";
import { Spinner } from "../components/Spinner";
import { useAuth } from "../hooks/useAuth";
import type { TripDetail } from "../types/phase3";

type DocType = "hod_permission" | "company_request" | "parent_consent" | "post_iv_report";

const DOC_TABS: Array<{ id: DocType; label: string }> = [
  { id: "hod_permission", label: "HOD Permission Letter" },
  { id: "company_request", label: "Company Request Letter" },
  { id: "parent_consent", label: "Parent Consent Form" },
  { id: "post_iv_report", label: "Post-IV Report Draft" },
];

export function TripDocumentsPage() {
  const { tripId } = useParams();
  const { user } = useAuth();
  const [trip, setTrip] = useState<TripDetail | null>(null);
  const [docType, setDocType] = useState<DocType>("hod_permission");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void phase3Api
      .getTrip(Number(tripId))
      .then((res) => setTrip(res.data))
      .finally(() => setLoading(false));
  }, [tripId]);

  if (loading || !trip || !user) {
    return (
      <AppShell>
        <div className="flex items-center justify-center py-24 text-brand-blue">
          <Spinner size="lg" />
        </div>
      </AppShell>
    );
  }

  const todayStr = new Date().toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <AppShell>
      <div className="mx-auto max-w-4xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link
            to={`/trips/${trip.id}`}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-navy"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Trip
          </Link>
          <Button fullWidth={false} onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print / Save as PDF
          </Button>
        </div>

        <div className="flex flex-wrap gap-2 print:hidden">
          {DOC_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setDocType(t.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold ${
                docType === t.id
                  ? "bg-navy text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:text-navy"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              {t.label}
            </button>
          ))}
        </div>

        {/* Printable Letterhead Sheet */}
        <article className="rounded-card border border-slate-200 bg-white p-8 font-serif text-slate-800 shadow-card sm:p-12 print:border-0 print:p-0 print:shadow-none">
          <header className="border-b-2 border-navy pb-4 text-center font-sans">
            <h1 className="text-xl font-bold uppercase tracking-wide text-navy">
              {user.college}
            </h1>
            <p className="text-xs font-semibold text-slate-500">
              Department of {user.department} · Industrial Visit Documentation
            </p>
          </header>

          <p className="mt-6 text-right text-sm">Date: {todayStr}</p>

          {docType === "hod_permission" && (
            <div className="mt-6 space-y-4 text-[15px] leading-relaxed">
              <p>
                <strong>To,</strong>
                <br />
                The Head of Department,
                <br />
                Department of {user.department}, {user.college}.
              </p>
              <p>
                <strong>Subject:</strong> Request for permission to conduct Industrial Visit —{" "}
                <em>{trip.title}</em> ({trip.destination_city})
              </p>
              <p>Respected Sir/Madam,</p>
              <p>
                We respectfully request your approval to organize an academic Industrial Visit
                titled <strong>{trip.title}</strong> to <strong>{trip.destination_city}</strong>{" "}
                from <strong>{trip.start_date}</strong> to <strong>{trip.end_date}</strong> for a
                cohort of up to <strong>{trip.max_students}</strong> students ({trip.member_count}{" "}
                currently enrolled on CampusIV, Join Code: <code>{trip.join_code}</code>).
              </p>
              <p>
                The visit aims to provide practical industry exposure aligned with our{" "}
                {user.department} curriculum. Safety protocols, verified student rosters, and
                parent consent forms are being tracked digitally on CampusIV.
              </p>
              <p>Kindly grant us permission and issue the institutional authorization letter.</p>
              <div className="pt-10 grid grid-cols-2 gap-8 text-sm">
                <div>
                  <p>_________________________</p>
                  <p className="font-bold">{user.full_name}</p>
                  <p>Trip Lead / Student Coordinator</p>
                  <p>{user.phone} · {user.email}</p>
                </div>
                <div className="text-right">
                  <p>_________________________</p>
                  <p className="font-bold">Head of Department</p>
                  <p>{user.department}</p>
                </div>
              </div>
            </div>
          )}

          {docType === "company_request" && (
            <div className="mt-6 space-y-4 text-[15px] leading-relaxed">
              <p>
                <strong>To,</strong>
                <br />
                The HR / Academic Relations Team,
                <br />
                {trip.destination_city}.
              </p>
              <p>
                <strong>Subject:</strong> Official Request for Industrial Visit Slot —{" "}
                {user.college} ({user.department})
              </p>
              <p>Dear Sir/Madam,</p>
              <p>
                Greetings from <strong>{user.college}</strong>. We are planning an educational
                Industrial Visit for <strong>{trip.max_students}</strong> {user.year}{" "}
                <strong>{user.department}</strong> students in {trip.destination_city} between{" "}
                <strong>{trip.start_date}</strong> and <strong>{trip.end_date}</strong>.
              </p>
              <p>
                We assure strict adherence to your campus security, dress code, photography, and
                EHS guidelines. Please let us know a convenient date, time slot, and batch limit.
              </p>
              <div className="pt-10 text-sm">
                <p>Warm regards,</p>
                <p className="mt-6 font-bold">{user.full_name}</p>
                <p>{user.college} · {user.department}</p>
                <p>{user.email} · {user.phone}</p>
              </div>
            </div>
          )}

          {docType === "parent_consent" && (
            <div className="mt-6 space-y-4 text-[15px] leading-relaxed">
              <h2 className="text-center font-sans text-lg font-bold uppercase text-navy">
                Parent / Guardian Consent Form
              </h2>
              <p>
                I hereby give my consent for my ward <strong>_________________________</strong>{" "}
                (Roll No: <strong>______________</strong>, {user.department}, {user.year}) to
                participate in the college Industrial Visit <strong>{trip.title}</strong> to{" "}
                <strong>{trip.destination_city}</strong> scheduled from{" "}
                <strong>{trip.start_date}</strong> to <strong>{trip.end_date}</strong>.
              </p>
              <p>
                I understand that the student will follow all institutional discipline, travel, and
                host-company safety guidelines during the trip.
              </p>
              <div className="mt-6 space-y-2 rounded-lg border border-slate-300 p-4 text-sm">
                <p><strong>Parent / Guardian Name:</strong> ___________________________________</p>
                <p><strong>Emergency Contact Number:</strong> _________________________________</p>
                <p><strong>Medical / Dietary Notes:</strong> ___________________________________</p>
              </div>
              <div className="pt-10 grid grid-cols-2 gap-8 text-sm">
                <div>
                  <p>_________________________</p>
                  <p className="font-bold">Student Signature</p>
                </div>
                <div className="text-right">
                  <p>_________________________</p>
                  <p className="font-bold">Parent / Guardian Signature</p>
                </div>
              </div>
            </div>
          )}

          {docType === "post_iv_report" && (
            <div className="mt-6 space-y-4 text-[15px] leading-relaxed">
              <h2 className="text-center font-sans text-lg font-bold uppercase text-navy">
                Industrial Visit Summary Report
              </h2>
              <table className="w-full border border-slate-300 text-sm">
                <tbody>
                  <tr className="border-b border-slate-200">
                    <th className="bg-slate-50 p-2 text-left w-1/3">Trip Title</th>
                    <td className="p-2">{trip.title}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <th className="bg-slate-50 p-2 text-left">Destination &amp; Dates</th>
                    <td className="p-2">
                      {trip.destination_city} ({trip.start_date} to {trip.end_date})
                    </td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <th className="bg-slate-50 p-2 text-left">Cohort Size</th>
                    <td className="p-2">{trip.member_count} participants ({user.department})</td>
                  </tr>
                  <tr>
                    <th className="bg-slate-50 p-2 text-left">Status</th>
                    <td className="p-2 uppercase font-semibold">{trip.status}</td>
                  </tr>
                </tbody>
              </table>
              <p><strong>Key Technical Learnings &amp; Takeaways:</strong></p>
              <div className="h-24 rounded-lg border border-dashed border-slate-300 p-3 text-xs text-slate-400">
                Record industrial insights, lab demonstrations, and Q&amp;A takeaways here.
              </div>
              <p><strong>Participants Verified on Roster:</strong></p>
              <ul className="list-disc pl-6 text-sm">
                {trip.members.map((m) => (
                  <li key={m.id}>
                    {m.full_name} ({m.department}, {m.year}) — Consent: {m.consent_status}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </article>
      </div>
    </AppShell>
  );
}
