"use client";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { WorkshopView } from "@/lib/workshops";
import { inr } from "@/lib/workshops";
import { discountedCents, getRecommendationPackage } from "@/lib/recommendation-packages";

export function CheckoutCard({
  workshop,
  selections,
  session,
  quantity,
  packageId,
}: {
  workshop: WorkshopView;
  selections: WorkshopView[];
  session: string;
  quantity: number;
  packageId?: string;
}) {
  const [customer, setCustomer] = useState({
    name: "",
    location: "",
    phone: "",
  });
  const date = new Date(session);
  const admissionCount = workshop.admissionCount || 1;
  const participantCount = quantity * admissionCount;
  const isCoupleWorkshop = workshop.tags.includes("Couples workshop");
  const recommendationPackage = isCoupleWorkshop ? undefined : getRecommendationPackage(packageId);
  const originalSubtotal = selections.reduce((sum, item) => sum + item.priceCents, 0);
  const subtotal = recommendationPackage ? discountedCents(originalSubtotal, recommendationPackage.discountPercent) : originalSubtotal;
  const discount = originalSubtotal - subtotal;
  const fees = selections.reduce((sum, item) => sum + item.feeCents, 0);
  const total = subtotal + fees;
  const bookingDate = date.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const bookingTime = date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const message = [
    `Hello Art Affair 👋`,
    `I would like to book the following workshop.`,
    ``,
    `*CUSTOMER DETAILS*`,
    `👤 *Name:* ${customer.name.trim()}`,
    `📞 *Phone:* ${customer.phone.trim()}`,
    `📍 *Location:* ${customer.location.trim()}`,
    ``,
    `*WORKSHOP DETAILS*`,
    `🎨 *Event:* ${quantity > 1 ? "Art Affair group workshop" : workshop.title}`,
    `📅 *Date:* ${bookingDate}`,
    `🕒 *Time:* ${bookingTime}`,
    `📌 *Venue:* ${workshop.venue}`,
    `🏢 *Address:* ${workshop.address}`,
    ``,
    `*BOOKING SUMMARY*`,
    `🎟️ *Tickets:* ${quantity}`,
    `👥 *Participants admitted:* ${participantCount}`,
    ``,
    `*ART SELECTIONS*`,
    ...(admissionCount === 1 ? selections.map((item, index) => `${index + 1}. Participant ${index + 1} - ${item.title}`) : [`1. ${workshop.title} - couple admission`]),
    ...(recommendationPackage ? [`🎁 *Package:* ${recommendationPackage.name}`, `🏷️ *Package discount:* -${inr(discount)} (10%)`] : []),
    `💵 *Ticket amount:* ${inr(subtotal)}`,
    `🧾 *Booking fee:* ${inr(fees)}`,
    `💰 *Total amount:* *${inr(total)}*`,
    ``,
    `Please complete the payment using the QR code shown on this checkout page.`,
    `After payment, please attach the payment screenshot in WhatsApp so we can verify your booking.`,
    `Please confirm availability and share the payment details. Thank you!`,
  ].join("\n");
  const whatsappUrl = `https://wa.me/919762006688?text=${encodeURIComponent(message)}`;
  return (
    <main className="min-h-screen bg-[#f4f5f3] px-4 py-4 md:px-6 md:py-6">
      <div className="mx-auto max-w-[1120px]">
        <section className="rounded-[24px] bg-white p-4 shadow-[0_16px_50px_rgba(20,20,16,.08)] md:p-6">
          <div className="mb-4 flex items-center justify-between gap-4">
            <Link
              href={`/workshops/${workshop.slug}`}
              className="inline-flex items-center gap-2 rounded-full border border-[#39C9C3] px-4 py-2 text-[12px] font-medium text-[#137D80]"
            >
              ← Back
            </Link>
            <span className="text-[10px] font-semibold uppercase tracking-[.2em] text-black/35">Secure booking</span>
          </div>
          <div className="grid items-center gap-4 border-b border-black/10 pb-5 md:grid-cols-[210px_1fr_auto]">
            <div className="relative aspect-[16/8] overflow-hidden rounded-[14px] bg-black/5">
              {workshop.imageUrl && (
                <Image
                  src={workshop.imageUrl}
                  alt={workshop.title}
                  fill
                  sizes="210px"
                  className={isCoupleWorkshop ? "object-contain" : "object-cover"}
                />
              )}
            </div>
            <div>
              <h1 className="serif text-[30px] leading-[.95] tracking-[-.035em] md:text-[34px]">
                {workshop.title}
              </h1>
              <p className="mt-3 text-[13px] text-black/50">
                {formatDuration(workshop.durationMinutes)} · {participantCount} participant
                {participantCount > 1 ? "s" : ""}
              </p>
            </div>
            <p className="text-[28px] font-semibold tracking-[-.045em] md:text-[30px]">
              {inr(total)}
            </p>
          </div>
          <div className="grid gap-6 lg:grid-cols-[1fr_390px] lg:items-start">
          <div>
          <div className="grid gap-x-10 gap-y-5 border-b border-black/10 py-6 text-[14px] md:grid-cols-[190px_1fr]">
            <p className="text-[12px] font-medium uppercase tracking-[.12em] text-black/45">Booking date</p>
            <p className="font-semibold md:text-right">{bookingDate}</p>
            <p className="text-[12px] font-medium uppercase tracking-[.12em] text-black/45">Location</p>
            <div className="md:text-right">
              <p className="font-semibold">
                {workshop.venue}, {workshop.address}
              </p>
              {workshop.mapUrl && (
                <a
                  href={workshop.mapUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-[11px] text-[#137D80] underline"
                >
                  Open map ↗
                </a>
              )}
            </div>
            <p className="text-[12px] font-medium uppercase tracking-[.12em] text-black/45">Time</p>
            <p className="font-semibold md:text-right">{bookingTime}</p>
            <p className="text-[12px] font-medium uppercase tracking-[.12em] text-black/45">Booking type</p>
            <p className="font-semibold md:text-right">
              {recommendationPackage?.name || "Workshop booking"} · {quantity} ticket{quantity > 1 ? "s" : ""} · admits {participantCount}
            </p>
          </div>
          {quantity > 1 && admissionCount === 1 && (
            <div className="border-b border-black/10 py-7">
              <p className="text-[10px] font-semibold uppercase tracking-[.16em] text-[#137D80]">Art selections</p>
              <div className="mt-4 grid gap-2 md:grid-cols-2">
                {selections.map((item, index) => (
                  <div key={`${item.slug}-${index}`} className="flex items-center justify-between gap-3 rounded-xl bg-[#f4f5f3] px-4 py-3 text-[12px]">
                    <span><b>Participant {index + 1}</b><span className="ml-2 text-black/55">{item.title}</span></span>
                    <span className="shrink-0">{inr(recommendationPackage ? discountedCents(item.priceCents, recommendationPackage.discountPercent) : item.priceCents)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <details className="border-b border-black/10 py-5">
            <summary className="text-[12px] font-semibold underline">
              Have a coupon code?
            </summary>
            <div className="mt-4 flex max-w-md gap-2">
              <input
                aria-label="Coupon code"
                placeholder="Enter code"
                className="h-11 min-w-0 flex-1 rounded-xl border border-black/15 px-4 text-[12px] outline-none"
              />
              <button
                type="button"
                className="rounded-xl bg-black px-5 text-[11px] text-white"
              >
                Apply
              </button>
            </div>
          </details>
          <div className="mt-7 rounded-[18px] border border-black/10 p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
              <h2 className="serif text-[25px] leading-none">Your total</h2>
                <p className="mt-2 text-[11px] text-black/45">
                  Includes {inr(fees)} booking fee
                </p>
              </div>
              <p className="text-[30px] font-semibold tracking-[-.04em]">
                {inr(total)}
              </p>
            </div>
            <details className="mt-4 border-t border-black/10 pt-4 text-[11px]">
              <summary className="text-black/50">See price breakdown</summary>
              <div className="mt-3 flex justify-between">
                <span>Tickets</span>
                <span>{inr(originalSubtotal)}</span>
              </div>
              {recommendationPackage && <div className="mt-2 flex justify-between text-[#137D80]"><span>Recommendation package · 10% off</span><span>-{inr(discount)}</span></div>}
              <div className="mt-2 flex justify-between">
                <span>Booking fee</span>
                <span>{inr(fees)}</span>
              </div>
            </details>
          </div>
          </div>
          <div>
          <div className="mt-6 grid gap-5 rounded-[18px] border border-[#39C9C3]/30 bg-[#f4fbfa] p-5 md:grid-cols-[180px_1fr] md:items-center">
            <div className="mx-auto w-[135px] overflow-hidden rounded-xl bg-white p-2 shadow-sm">
              <Image
                src="/payment-qr.jpeg"
                alt="Scan to pay Art Affair booking amount"
                width={900}
                height={1200}
                className="h-auto w-full"
              />
            </div>
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-[.16em] text-[#137D80]">Pay by UPI</p>
              <h2 className="serif mt-2 text-[25px] leading-none tracking-[-.02em]">Pay {inr(total)} by UPI</h2>
              <p className="mt-2 text-[12px] leading-relaxed text-black/55">
                Scan the QR using any UPI app. When you continue to WhatsApp, attach your payment screenshot to the same message so our team can confirm the booking.
              </p>
            </div>
          </div>
          <form
            action={whatsappUrl}
            target="_blank"
            className="mt-6 rounded-[18px] bg-[#f4f5f3] p-5"
          >
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-[.16em] text-black/40">
                Your details
              </p>
              <h2 className="serif mt-2 text-[27px] leading-none tracking-[-.03em]">
                Finish your booking
              </h2>
              <p className="mt-1 text-[10px] text-black/45">
                We’ll include these details in your WhatsApp request.
              </p>
            </div>
            <p className="mt-5 rounded-xl border border-dashed border-[#137D80]/35 bg-white px-4 py-3 text-[11px] leading-relaxed text-black/60">
              <b className="text-black">Payment proof:</b> After paying, attach the payment screenshot in WhatsApp before sending your booking request.
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <CustomerField
                label="Full name"
                name="name"
                value={customer.name}
                onChange={(value) =>
                  setCustomer((current) => ({ ...current, name: value }))
                }
                placeholder="Your name"
                autoComplete="name"
              />
              <CustomerField
                label="Your location"
                name="location"
                value={customer.location}
                onChange={(value) =>
                  setCustomer((current) => ({ ...current, location: value }))
                }
                placeholder="Area or city"
                autoComplete="address-level2"
              />
              <CustomerField
                label="Phone number"
                name="phone"
                value={customer.phone}
                onChange={(value) =>
                  setCustomer((current) => ({ ...current, phone: value }))
                }
                placeholder="+91 98765 43210"
                autoComplete="tel"
                type="tel"
              />
            </div>
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className={`mt-5 flex w-full items-center justify-center gap-2 rounded-full py-4 text-[14px] font-semibold shadow-[0_8px_20px_rgba(125,180,0,.18)] ${customer.name.trim() && customer.location.trim() && customer.phone.trim() ? "bg-[#39C9C3]" : "pointer-events-none bg-black/10 text-black/35"}`}
              aria-disabled={
                !customer.name.trim() ||
                !customer.location.trim() ||
                !customer.phone.trim()
              }
            >
              <span aria-hidden="true">◉</span>Continue on WhatsApp ·{" "}
              {inr(total)}
            </a>
          </form>
          <p className="mt-4 text-center text-[10px] text-black/45">
            Your booking details will be prepared for +91 97620 06688
          </p>
          </div>
          </div>
        </section>
      </div>
    </main>
  );
}
function CustomerField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  autoComplete,
  name,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  type?: string;
  autoComplete: string;
  name: string;
}) {
  return (
    <label className="text-[11px] font-semibold tracking-[-.01em]">
      {label}
      <input
        required
        name={name}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        className="mt-2 h-12 w-full rounded-xl border border-black/15 bg-white px-4 text-[13px] outline-none focus:border-black"
      />
    </label>
  );
}
function formatDuration(minutes: number) {
  const hours = minutes / 60;
  return Number.isInteger(hours)
    ? `${hours} hour${hours === 1 ? "" : "s"}`
    : `${minutes} minutes`;
}
