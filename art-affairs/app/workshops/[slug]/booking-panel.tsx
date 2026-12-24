"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { WorkshopView } from "@/lib/workshops";
import { inr } from "@/lib/workshops";
import { discountedCents, getRecommendationPackage } from "@/lib/recommendation-packages";

export function BookingPanel({ workshop, packageId, company, artOptions }: { workshop: WorkshopView; packageId?: string; company?: string; artOptions: WorkshopView[] }) {
  const router = useRouter();
  const isCoupleWorkshop = workshop.tags.includes("Couples workshop");
  // Couple workshop prices are fixed ticket prices approved for the event.
  // Recommendation discounts must not silently alter them through a query string.
  const recommendationPackage = isCoupleWorkshop ? undefined : getRecommendationPackage(packageId);
  const ticketPrice = recommendationPackage ? discountedCents(workshop.priceCents, recommendationPackage.discountPercent) : workshop.priceCents;
  const sessions = useMemo(
    () => nextSevenSessions(workshop.sessions),
    [workshop.sessions],
  );
  const [session, setSession] = useState(() => withTime(sessions[0], 13));
  const admissionCount = workshop.admissionCount || 1;
  const initialQuantity = admissionCount > 1 ? 1 : company === "couple" ? 2 : company === "family" || company === "friends" ? 4 : 1;
  const [quantity, setQuantity] = useState(initialQuantity);
  const [artSelections, setArtSelections] = useState(() => Array.from({ length: initialQuantity }, () => workshop.slug));
  const [open, setOpen] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function book(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    const form = new FormData(event.currentTarget);
    if (workshop.id.startsWith("workshop-")) {
      setComplete(true);
      setSaving(false);
      return;
    }
    const response = await fetch("/api/bookings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workshopId: workshop.id,
        sessionStartsAt: session,
        quantity,
        name: form.get("name"),
        email: form.get("email"),
        phone: form.get("phone"),
      }),
    });
    const result = await response.json();
    setSaving(false);
    if (!response.ok) {
      setError(result.error || "Could not complete booking.");
      return;
    }
    setComplete(true);
  }
  const selectionWorkshops = useMemo(
    () => isCoupleWorkshop
      ? Array.from({ length: quantity }, () => workshop)
      : artSelections.map((slug) => artOptions.find((item) => item.slug === slug) || workshop),
    [isCoupleWorkshop, quantity, artSelections, artOptions, workshop],
  );
  const total = useMemo(() => selectionWorkshops.reduce((sum, item) => {
    const price = recommendationPackage ? discountedCents(item.priceCents, recommendationPackage.discountPercent) : item.priceCents;
    return sum + price + item.feeCents;
  }, 0), [selectionWorkshops, recommendationPackage]);
  function changeQuantity(next: number) {
    const safe = Math.max(1, Math.min(next, Math.max(1, workshop.ticketsRemaining), 6));
    setQuantity(safe);
    setArtSelections((current) => Array.from({ length: safe }, (_, index) => current[index] || workshop.slug));
  }
  function selectArt(index: number, slug: string) {
    setArtSelections((current) => current.map((value, itemIndex) => itemIndex === index ? slug : value));
  }
  const chosenDate = new Date(session);
  const dateLabel = chosenDate.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const timeLabel = chosenDate.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
  return (
    <aside className="sticky top-5 overflow-hidden rounded-[24px] border border-black/10 bg-white p-5 text-[#171914] shadow-[0_20px_60px_rgba(20,20,16,.08)] md:p-7">
      <div className="border-b border-black/10 pb-6">
        <p className="text-[9px] font-semibold uppercase tracking-[.18em] text-black/40">
          Workshop booking
        </p>
        <h2 className="mt-3 text-[28px] font-semibold leading-tight tracking-[-.045em]">
          {workshop.title}
        </h2>
        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3 text-[12px] text-black/55">
          <span className="flex items-center gap-2">
            <span className="text-[18px] text-[#137D80]">⌛</span>
            {formatDuration(workshop.durationMinutes)}
          </span>
          <span className="flex items-center gap-2">
            <span className="grid h-5 w-5 place-items-center rounded-full border border-[#137D80] text-[10px] text-[#137D80]">
              ♙
            </span>
            Age limit: {workshop.ageLimit}
          </span>
        </div>
      </div>
      <section className="pt-6">
        <p className="rounded-[12px] bg-[#e8f8f7] px-4 py-3 text-[11px] font-semibold text-[#0d6668]">
          Available every day · 1:00 PM–5:00 PM
        </p>
        <p className="text-[12px] font-semibold">Select date</p>
        <div className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-2">
          {sessions.slice(0, 7).map((value) => {
            const date = new Date(value);
            const active = sameDay(session, value);
            return (
              <button
                type="button"
                key={value}
                onClick={() =>
                  setSession(withTime(value, new Date(session).getHours()))
                }
                aria-pressed={active}
                className={`min-w-[68px] cursor-pointer rounded-[13px] border px-3 py-3 text-center transition ${active ? "border-[#39C9C3] bg-[#39C9C3]" : "border-black/12 bg-white hover:border-black/35"}`}
              >
                <span className="block text-[9px] font-semibold uppercase text-black/55">
                  {date.toLocaleDateString("en-IN", { weekday: "short" })}
                </span>
                <b className="mt-1 block text-[20px] font-medium leading-none">
                  {date.getDate()}
                </b>
                <span className="mt-1 block text-[10px] text-black/55">
                  {date.toLocaleDateString("en-IN", { month: "short" })}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-4 text-[12px] font-semibold">Select time</p>
        <div className="mt-3 grid grid-cols-5 gap-2">
          {TIME_SLOTS.map((slot) => {
            const active = new Date(session).getHours() === slot.hour;
            return (
              <button
                type="button"
                key={slot.hour}
                onClick={() => setSession(withTime(session, slot.hour))}
                aria-pressed={active}
                className={`cursor-pointer rounded-full border px-2 py-2.5 text-[10px] font-semibold transition ${active ? "border-[#39C9C3] bg-[#39C9C3] text-black" : "border-black/12 bg-white hover:border-[#39C9C3]"}`}
              >
                {slot.label}
              </button>
            );
          })}
        </div>
      </section>
      <section className="mt-5">
        <p className="text-[12px] font-semibold">Venue</p>
        <div className="mt-3 rounded-[15px] border border-black/10 p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 gap-3">
              <span className="text-[18px] text-[#137D80]">⌖</span>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold">
                  {workshop.venue}
                </p>
                <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-black/45">
                  {workshop.address}
                </p>
              </div>
            </div>
            {workshop.mapUrl && (
              <a
                href={workshop.mapUrl}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 cursor-pointer text-[10px] font-semibold text-[#137D80] underline"
              >
                Map ↗
              </a>
            )}
          </div>
          <span className="mt-4 inline-flex rounded-full bg-[#39C9C3] px-4 py-2 text-[12px] font-semibold">
            {timeLabel}
          </span>
        </div>
      </section>
      <section className="mt-5">
        <p className="text-[12px] font-semibold">Select package</p>
        <div className="mt-3 rounded-[17px] border border-black/10 p-2">
          <div className="rounded-[15px] bg-[#39C9C3] p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                {recommendationPackage && <p className="mb-2 inline-flex rounded-full bg-black px-3 py-1 text-[9px] font-semibold text-white">{recommendationPackage.name} · 10% OFF</p>}
                <p className="text-[22px] font-semibold tracking-[-.04em]">
                  {recommendationPackage && <span className="mr-2 text-[13px] font-normal text-black/45 line-through">{inr(workshop.priceCents)}</span>}{inr(ticketPrice)}{" "}
                  <span className="text-[10px] font-normal">
                    {workshop.feeCents
                      ? `+ ${inr(workshop.feeCents)} fees`
                      : "· all inclusive"}
                  </span>
                </p>
                <p className="mt-3 flex items-center gap-2 text-[10px]">
                  <span className="h-2 w-2 rounded-full bg-[#137D80]" />
                  {workshop.ticketsRemaining > 0
                    ? `${workshop.ticketsRemaining} tickets available`
                    : "Sold out"}
                </p>
                <p className="mt-2 text-[12px] font-medium">{admissionCount > 1 ? `Couple ticket · admits ${admissionCount}` : "Single ticket · admits 1"}</p>
              </div>
              <div className="flex items-center gap-2 rounded-xl bg-white/45 p-1">
                <button
                  type="button"
                  onClick={() => changeQuantity(quantity - 1)}
                  disabled={quantity === 1}
                  aria-label="Remove ticket"
                  className="grid h-10 w-10 place-items-center rounded-lg bg-white/55 text-xl disabled:opacity-35"
                >
                  −
                </button>
                <b className="min-w-7 text-center text-[13px]">
                  {quantity.toString().padStart(2, "0")}
                </b>
                <button
                  type="button"
                  onClick={() => changeQuantity(quantity + 1)}
                  disabled={
                    quantity >=
                    Math.min(Math.max(1, workshop.ticketsRemaining), 6)
                  }
                  aria-label="Add ticket"
                  className="grid h-10 w-10 place-items-center rounded-lg bg-white/55 text-xl disabled:opacity-35"
                >
                  ＋
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
      {quantity > 1 && admissionCount === 1 && (
        <section className="mt-5 rounded-[17px] border border-black/10 bg-[#f7f7f2] p-4">
          <p className="text-[9px] font-semibold uppercase tracking-[.16em] text-[#137D80]">Personalise your group</p>
          <h3 className="mt-2 text-[18px] font-semibold tracking-[-.035em]">Who is creating what?</h3>
          <p className="mt-1 text-[10px] leading-4 text-black/50">Each person can choose a different art form for the same event slot.</p>
          <div className="mt-4 grid gap-3">
            {artSelections.map((slug, index) => {
              const selected = artOptions.find((item) => item.slug === slug) || workshop;
              const selectedPrice = recommendationPackage ? discountedCents(selected.priceCents, recommendationPackage.discountPercent) : selected.priceCents;
              return (
                <label key={index} className="rounded-[13px] border border-black/10 bg-white p-3 text-[11px] font-semibold">
                  <span className="flex items-center justify-between gap-3"><span>Participant {index + 1}</span><span className="text-[#137D80]">{inr(selectedPrice)}</span></span>
                  <select value={slug} onChange={(event) => selectArt(index, event.target.value)} className="mt-2 h-11 w-full cursor-pointer rounded-[10px] border border-black/15 bg-white px-3 text-[12px] font-medium outline-none focus:border-[#137D80]">
                    {artOptions.map((item) => <option key={item.slug} value={item.slug}>{item.title} · {inr(recommendationPackage ? discountedCents(item.priceCents, recommendationPackage.discountPercent) : item.priceCents)}</option>)}
                  </select>
                </label>
              );
            })}
          </div>
        </section>
      )}
      <section className="mt-5 rounded-[15px] border border-dashed border-black/15 p-4">
        <p className="text-[11px] font-semibold">
          {dateLabel}, {timeLabel} · {workshop.venue}
        </p>
        <div className="mt-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-[26px] font-semibold tracking-[-.045em]">
              {inr(total)}
            </p>
            <p className="text-[9px] text-black/45">
              for {quantity * admissionCount} participant{quantity * admissionCount > 1 ? "s" : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              router.push(
                `/workshops/${workshop.slug}/checkout?session=${encodeURIComponent(session)}&quantity=${quantity}&arts=${encodeURIComponent(artSelections.join(","))}${recommendationPackage ? `&package=${encodeURIComponent(packageId || "")}` : ""}`,
              )
            }
            disabled={workshop.ticketsRemaining < 1}
            className="rounded-full bg-[#39C9C3] px-7 py-3.5 text-[12px] font-semibold disabled:bg-black/10 disabled:text-black/35"
          >
            {workshop.ticketsRemaining > 0 ? "Book now" : "Sold out"}
          </button>
        </div>
      </section>
      <p className="mt-5 text-center text-[10px] text-black/45">
        Secure booking · Confirmation sent instantly
      </p>
      {open && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-5 text-black"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-[500px] rounded-[28px] bg-[#f5f5f0] p-7">
            {complete ? (
              <div className="py-10 text-center">
                <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-[#39C9C3] text-2xl">
                  ✓
                </span>
                <h2 className="mt-5 text-[36px] font-bold tracking-[-.05em]">
                  You’re on the list.
                </h2>
                <p className="mt-2 text-[12px] text-black/55">
                  A booking confirmation will be sent to your email.
                </p>
                <button
                  onClick={() => {
                    setOpen(false);
                    setComplete(false);
                  }}
                  className="mt-7 rounded-full bg-black px-6 py-3 text-[11px] text-white"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={book}>
                <div className="flex justify-between">
                  <div>
                    <p className="text-[9px] uppercase tracking-[.15em] text-black/45">
                      Complete booking
                    </p>
                    <h2 className="mt-2 text-[30px] font-bold tracking-[-.05em]">
                      Your details
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close booking"
                    className="h-9 w-9 rounded-full border border-black/15"
                  >
                    ×
                  </button>
                </div>
                <div className="mt-6 grid gap-4">
                  <Input name="name" label="Full name" type="text" />
                  <Input name="email" label="Email address" type="email" />
                  <Input name="phone" label="Phone number" type="tel" />
                </div>
                <div className="mt-6 flex justify-between rounded-xl bg-black/5 p-4 text-[12px]">
                  <span>
                    {quantity} ticket{quantity > 1 ? "s" : ""}
                  </span>
                  <b>{inr(total)}</b>
                </div>
                {error && (
                  <p role="alert" className="mt-4 text-[11px] text-red-700">
                    {error}
                  </p>
                )}
                <button
                  disabled={saving}
                  className="mt-5 w-full rounded-full bg-black py-4 text-[12px] text-white disabled:opacity-50"
                >
                  {saving ? "Confirming…" : "Confirm booking"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
function Input({
  name,
  label,
  type,
}: {
  name: string;
  label: string;
  type: string;
}) {
  return (
    <label className="text-[10px] font-semibold">
      {label}
      <input
        required
        name={name}
        type={type}
        className="mt-2 h-12 w-full rounded-xl border border-black/15 bg-white px-4 text-[13px] outline-none focus:border-black"
      />
    </label>
  );
}
function formatDuration(minutes: number) {
  const hours = minutes / 60;
  return Number.isInteger(hours)
    ? `${hours} hr${hours === 1 ? "" : "s"}`
    : `${minutes} min`;
}
const TIME_SLOTS = [
  { hour: 13, label: "1 PM" },
  { hour: 14, label: "2 PM" },
  { hour: 15, label: "3 PM" },
  { hour: 16, label: "4 PM" },
  { hour: 17, label: "5 PM" },
] as const;
function withTime(value: string, hour: number) {
  const date = new Date(value);
  date.setHours(hour, 0, 0, 0);
  return date.toISOString();
}
function sameDay(left: string, right: string) {
  const a = new Date(left);
  const b = new Date(right);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}
function nextSevenSessions(configured: string[]) {
  const today = new Date();
  today.setHours(13, 0, 0, 0);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() + index);
    return date.toISOString();
  });
}
