"use client";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Mark } from "@/components/icons";
import type { WorkshopView } from "@/lib/workshops";
import { inr } from "@/lib/workshops";

export function WorkshopDashboard({
  initialWorkshops,
}: {
  initialWorkshops: WorkshopView[];
}) {
  const pageSize = 20;
  const [workshops, setWorkshops] = useState(initialWorkshops);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<WorkshopView | null>(null);
  const [notice, setNotice] = useState("");
  const visible = useMemo(
    () =>
      workshops.filter((workshop) =>
        `${workshop.title} ${workshop.category} ${workshop.venue}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [workshops, query],
  );
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const paginated = useMemo(
    () => visible.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [visible, currentPage],
  );
  function flash(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
  }
  async function toggle(id: string, key: "featured" | "published") {
    const current = workshops.find((item) => item.id === id);
    if (!current) return;
    const value = !current[key];
    setWorkshops((items) =>
      items.map((item) => (item.id === id ? { ...item, [key]: value } : item)),
    );
    const response = await fetch(`/api/workshops/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ [key]: value }),
    });
    if (!response.ok) {
      setWorkshops((items) =>
        items.map((item) => (item.id === id ? current : item)),
      );
      flash("Could not save that change.");
      return;
    }
    flash(
      key === "published"
        ? "Publishing status updated."
        : "Homepage feature updated.",
    );
  }
  async function save(form: FormData) {
    const title = String(form.get("title"));
    const current = editing;
    try {
      const [portrait, featured, banner] = await Promise.all([
        upload(form.get("portraitImage")),
        upload(form.get("featuredImage")),
        upload(form.get("bannerImage")),
      ]);
      const reviews = String(form.get("reviews") || "")
        .split("\n")
        .map((line) => line.split("|").map((value) => value.trim()))
        .filter((parts) => parts[0] && parts[2])
        .map(([name, rating, comment]) => ({
          name,
          rating: Math.max(1, Math.min(5, Number(rating) || 5)),
          comment,
        }));
      const item: WorkshopView = {
        id: current?.id || `local-${Date.now()}`,
        slug:
          current?.slug ||
          title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, ""),
        title,
        category: String(form.get("category")),
        tags: String(form.get("tags"))
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        shortDescription: String(form.get("shortDescription")),
        description: String(form.get("description")),
        imageUrl: portrait || current?.imageUrl || null,
        featuredImageUrl: featured || current?.featuredImageUrl || null,
        bannerImageUrl: banner || current?.bannerImageUrl || null,
        galleryUrls: current?.galleryUrls || [],
        videoUrls: String(form.get("videoUrls") || "")
          .split("\n")
          .map((url) => url.trim())
          .filter(Boolean),
        reviews,
        venue: String(form.get("venue")),
        address: String(form.get("address")),
        mapUrl: String(form.get("mapUrl")) || null,
        priceCents: Number(form.get("price")) * 100,
        feeCents: Number(form.get("fees")) * 100,
        durationMinutes: Number(form.get("duration")),
        ageLimit: String(form.get("ageLimit")),
        capacity: Number(form.get("capacity")),
        ticketsRemaining:
          current?.ticketsRemaining ?? Number(form.get("capacity")),
        featured: form.get("featured") === "on",
        published: form.get("published") === "on",
        rating: reviews.length
          ? reviews.reduce((sum, review) => sum + review.rating, 0) /
            reviews.length
          : current?.rating || 0,
        sessions: String(form.get("sessions"))
          .split("\n")
          .map((date) => date.trim())
          .filter(Boolean)
          .map((date) => new Date(date).toISOString()),
      };
      setWorkshops((items) =>
        current
          ? items.map((old) => (old.id === current.id ? item : old))
          : [item, ...items],
      );
      setModal(false);
      setEditing(null);
      {
        const url = current ? `/api/workshops/${current.id}` : "/api/workshops";
        const response = await fetch(url, {
          method: current ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(item),
        });
        if (!response.ok) {
          flash("Workshop changed locally, but could not be saved.");
          return;
        }
        const saved = await response.json();
        if (!current)
          setWorkshops((items) =>
            items.map((old) => (old.id === item.id ? saved : old)),
          );
      }
      flash(current ? "Workshop updated." : "Workshop created.");
    } catch (error) {
      flash(
        error instanceof Error
          ? error.message
          : "Could not upload workshop media.",
      );
    }
  }
  return (
    <div className="min-h-screen bg-[#e8e8e2] text-[#151713]">
      <aside className="fixed inset-y-0 left-0 hidden w-[244px] flex-col bg-[#171914] px-6 py-7 text-white lg:flex">
        <Link href="/" className="mb-14 flex items-center">
          <Mark inverse />
        </Link>
        <p className="mb-3 text-[9px] uppercase tracking-[.2em] text-white/35">
          Workspace
        </p>
        <nav className="space-y-1 text-[13px]">
          <Link
            href="/dashboard"
            className="block rounded-xl px-4 py-3 text-white/55 hover:bg-white/10"
          >
            Collection
          </Link>
          <span className="flex justify-between rounded-xl bg-white px-4 py-3 text-black">
            <span>Workshops</span>
            <b>{workshops.length}</b>
          </span>
          <Link
            href="/workshops"
            className="block rounded-xl px-4 py-3 text-white/55 hover:bg-white/10"
          >
            View public calendar
          </Link>
          <span className="block rounded-xl px-4 py-3 text-white/35">
            Bookings
          </span>
        </nav>
        <div className="mt-auto rounded-2xl bg-[#39C9C3] p-4 text-black">
          <p className="text-[10px] font-semibold uppercase tracking-[.13em]">
            Workshop health
          </p>
          <p className="mt-3 text-[25px] font-semibold tracking-[-.05em]">
            {workshops.filter((item) => item.published).length} live
            <br />
            {workshops.filter((item) => item.featured).length} featured
          </p>
        </div>
      </aside>
      <main className="px-5 py-8 lg:ml-[244px] lg:px-10 lg:py-10">
        <div className="flex items-end justify-between gap-5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-black/45">
              Programming
            </p>
            <h1 className="mt-3 text-[clamp(48px,6vw,78px)] font-bold leading-[.86] tracking-[-.065em]">
              Workshop <span className="serif font-normal">calendar</span>
            </h1>
          </div>
          <button
            onClick={() => {
              setEditing(null);
              setModal(true);
            }}
            className="rounded-full bg-black px-5 py-3 text-[11px] text-white"
          >
            ＋ Add workshop
          </button>
        </div>
        <section className="mt-9 grid gap-3 sm:grid-cols-3">
          <Stat
            label="Published"
            value={workshops.filter((item) => item.published).length}
          />
          <Stat
            label="Seats available"
            value={workshops.reduce(
              (sum, item) => sum + item.ticketsRemaining,
              0,
            )}
          />
          <Stat
            label="Starting from"
            value={inr(Math.min(...workshops.map((item) => item.priceCents)))}
          />
        </section>
        <section className="mt-7 rounded-[22px] bg-[#f7f7f2] p-4 md:p-6">
          <div className="flex flex-col gap-3 border-b border-black/10 pb-5 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-[18px] font-semibold tracking-[-.03em]">
                All workshops
              </h2>
              <p className="mt-1 text-[10px] text-black/45">
                {visible.length}{" "}
                {visible.length === 1 ? "workshop" : "workshops"}
              </p>
            </div>
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Search title, category or venue"
              className="h-11 w-full rounded-full border border-black/15 bg-white px-4 text-[12px] outline-none md:w-72"
            />
          </div>
          <div className="divide-y divide-black/10">
            {paginated.map((workshop) => (
              <article
                key={workshop.id}
                className="grid grid-cols-[56px_1fr] items-center gap-4 py-4 sm:grid-cols-[56px_1fr_auto] lg:grid-cols-[56px_1fr_120px_90px_auto]"
              >
                <div className="relative h-14 w-14 overflow-hidden rounded-lg bg-black/5">
                  {workshop.imageUrl && (
                    <Image
                      src={workshop.imageUrl}
                      alt=""
                      fill
                      sizes="56px"
                      className="object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold">
                    {workshop.title}
                  </p>
                  <p className="mt-1 truncate text-[10px] text-black/45">
                    {workshop.category} · {workshop.venue}
                  </p>
                </div>
                <p className="hidden text-[11px] font-semibold lg:block">
                  {inr(workshop.priceCents)}
                </p>
                <p className="hidden text-[10px] text-black/45 lg:block">
                  {workshop.ticketsRemaining}/{workshop.capacity} seats
                </p>
                <div className="col-span-2 flex justify-end gap-2 sm:col-span-1">
                  <button
                    type="button"
                    aria-label={`${workshop.featured ? "Remove" : "Add"} ${workshop.title} ${workshop.featured ? "from" : "to"} homepage features`}
                    onClick={() => toggle(workshop.id, "featured")}
                    className={`h-9 cursor-pointer rounded-full px-3 text-[10px] ${workshop.featured ? "bg-[#39C9C3]" : "bg-black/5"}`}
                  >
                    {workshop.featured ? "★" : "☆"}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggle(workshop.id, "published")}
                    className={`h-9 cursor-pointer rounded-full px-3 text-[9px] font-semibold ${workshop.published ? "bg-black text-white" : "bg-black/5"}`}
                  >
                    {workshop.published ? "LIVE" : "DRAFT"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(workshop);
                      setModal(true);
                    }}
                    className="h-9 cursor-pointer rounded-full border border-black/15 px-3 text-[10px]"
                  >
                    Edit
                  </button>
                </div>
              </article>
            ))}
          </div>
          {visible.length === 0 ? (
            <div className="grid min-h-48 place-items-center text-center">
              <div>
                <p className="text-[14px] font-semibold">No workshops found</p>
                <p className="mt-2 text-[10px] text-black/45">
                  Try a different title, category or venue.
                </p>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 border-t border-black/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[10px] text-black/45">
                Showing {(currentPage - 1) * pageSize + 1}–
                {Math.min(currentPage * pageSize, visible.length)} of{" "}
                {visible.length}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  className="h-10 cursor-pointer rounded-full border border-black/15 px-4 text-[10px] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  ← Previous
                </button>
                <span className="min-w-16 text-center text-[10px] font-semibold">
                  {currentPage} / {pageCount}
                </span>
                <button
                  type="button"
                  disabled={currentPage === pageCount}
                  onClick={() =>
                    setPage((value) => Math.min(pageCount, value + 1))
                  }
                  className="h-10 cursor-pointer rounded-full border border-black/15 px-4 text-[10px] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  Next →
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
      {notice && (
        <div className="fixed bottom-5 right-5 rounded-full bg-black px-5 py-3 text-[11px] text-white">
          {notice}
        </div>
      )}
      {modal && (
        <Editor
          workshop={editing}
          onClose={() => {
            setModal(false);
            setEditing(null);
          }}
          onSave={save}
        />
      )}
    </div>
  );
}
function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-[18px] bg-white p-5">
      <p className="text-[9px] uppercase tracking-[.15em] text-black/45">
        {label}
      </p>
      <p className="mt-4 text-[30px] font-semibold tracking-[-.05em]">
        {value}
      </p>
    </div>
  );
}
function Editor({
  workshop,
  onClose,
  onSave,
}: {
  workshop: WorkshopView | null;
  onClose: () => void;
  onSave: (form: FormData) => void;
}) {
  const [tab, setTab] = useState<"details" | "media" | "reviews">("details");
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 p-3 md:p-6">
      <form
        action={onSave}
        className="mx-auto my-3 max-w-[1320px] rounded-[30px] bg-[#f5f5f0] p-5 md:p-8"
      >
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[9px] uppercase tracking-[.15em] text-black/45">
              Workshop editor
            </p>
            <h2 className="mt-2 text-[34px] font-bold tracking-[-.05em]">
              {workshop ? "Edit workshop" : "Add workshop"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-11 w-11 rounded-full border border-black/15 text-lg"
          >
            ×
          </button>
        </div>
        <div className="mt-6 flex gap-2 border-b border-black/10 pb-4">
          {(
            [
              ["details", "Details"],
              ["media", "Media"],
              ["reviews", "Reviews & videos"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              className={`rounded-full px-5 py-2.5 text-[11px] font-semibold ${tab === value ? "bg-black text-white" : "bg-white text-black/55"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          className={
            tab === "details"
              ? "mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3"
              : "hidden"
          }
        >
          <Field
            name="title"
            label="Title"
            defaultValue={workshop?.title}
            required
          />
          <Field
            name="category"
            label="Category"
            defaultValue={workshop?.category || "Art"}
            required
          />
          <Field
            name="tags"
            label="Tags (comma-separated)"
            defaultValue={workshop?.tags.join(", ")}
            required
          />
          <Field
            name="price"
            label="Ticket price (INR)"
            type="number"
            defaultValue={(workshop?.priceCents || 0) / 100}
            required
          />
          <Field
            name="fees"
            label="Booking fee (INR)"
            type="number"
            defaultValue={(workshop?.feeCents || 0) / 100}
          />
          <Field
            name="capacity"
            label="Capacity"
            type="number"
            defaultValue={workshop?.capacity || 20}
            required
          />
          <Field
            name="duration"
            label="Duration (minutes)"
            type="number"
            defaultValue={workshop?.durationMinutes || 60}
            required
          />
          <Field
            name="ageLimit"
            label="Age limit"
            defaultValue={workshop?.ageLimit || "10+"}
            required
          />
          <Field
            name="venue"
            label="Venue"
            defaultValue={workshop?.venue}
            required
          />
          <div className="xl:col-span-2">
            <Field
              name="address"
              label="Full address"
              defaultValue={workshop?.address}
              required
            />
          </div>
          <Field
            name="mapUrl"
            label="Map URL"
            defaultValue={workshop?.mapUrl || ""}
          />
          <Area
            name="shortDescription"
            label="About the event"
            defaultValue={workshop?.shortDescription}
          />
          <Area
            name="description"
            label="What to expect"
            defaultValue={workshop?.description}
          />
          <Area
            name="sessions"
            label="Sessions (one date/time per line)"
            defaultValue={workshop?.sessions
              .map((date) => date.slice(0, 16))
              .join("\n")}
          />
        </div>
        <div
          className={
            tab === "media" ? "mt-6 grid gap-5 lg:grid-cols-3" : "hidden"
          }
        >
          <UploadCard
            name="portraitImage"
            title="Portrait listing image"
            hint="Recommended 4:5 · Used on workshop cards"
            current={workshop?.imageUrl}
          />
          <UploadCard
            name="featuredImage"
            title="Homepage featured image"
            hint="Recommended 16:9 · Used on the home banner"
            current={workshop?.featuredImageUrl}
          />
          <UploadCard
            name="bannerImage"
            title="Detail page banner"
            hint="Recommended 3:2 · Used on the workshop detail page"
            current={workshop?.bannerImageUrl}
          />
        </div>
        <div className={tab === "reviews" ? "mt-6" : "hidden"}>
          <ReviewsVideosEditor workshop={workshop} />
        </div>
        <div className="mt-7 flex flex-col justify-between gap-4 border-t border-black/10 pt-5 sm:flex-row sm:items-center">
          <div className="flex gap-5">
            <Check
              name="featured"
              label="Feature on homepage"
              defaultChecked={workshop?.featured}
            />
            <Check
              name="published"
              label="Published"
              defaultChecked={workshop?.published}
            />
          </div>
          <button className="rounded-full bg-black px-9 py-4 text-[12px] text-white">
            Save workshop
          </button>
        </div>
      </form>
    </div>
  );
}
function UploadCard({
  name,
  title,
  hint,
  current,
}: {
  name: string;
  title: string;
  hint: string;
  current?: string | null;
}) {
  return (
    <label className="group rounded-[20px] border border-black/12 bg-white p-4">
      <span className="text-[12px] font-semibold">{title}</span>
      <span className="mt-1 block text-[10px] text-black/45">{hint}</span>
      <span className="relative mt-4 grid aspect-[4/3] place-items-center overflow-hidden rounded-xl bg-[#e8e8e2] text-center">
        {current ? (
          <Image
            src={current}
            alt=""
            fill
            sizes="360px"
            className="object-cover"
          />
        ) : (
          <span className="px-6 text-[11px] text-black/45">
            Choose an image to upload
          </span>
        )}
        <span className="absolute inset-x-3 bottom-3 rounded-full bg-black/80 px-4 py-2 text-[10px] text-white backdrop-blur">
          Upload new image
        </span>
      </span>
      <input
        name={name}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif"
        className="mt-3 block w-full text-[10px] file:mr-3 file:rounded-full file:border-0 file:bg-black file:px-4 file:py-2 file:text-[10px] file:text-white"
      />
    </label>
  );
}
function ReviewsVideosEditor({ workshop }: { workshop: WorkshopView | null }) {
  const [reviews, setReviews] = useState(() =>
    workshop?.reviews?.length ? workshop.reviews : [],
  );
  const [videos, setVideos] = useState(() =>
    workshop?.videoUrls?.length ? workshop.videoUrls : [],
  );
  const addReview = () =>
    setReviews((items) => [...items, { name: "", rating: 5, comment: "" }]);
  const updateReview = (
    index: number,
    value: Partial<(typeof reviews)[number]>,
  ) =>
    setReviews((items) =>
      items.map((item, position) =>
        position === index ? { ...item, ...value } : item,
      ),
    );
  return (
    <div className="grid gap-6 xl:grid-cols-[1.15fr_.85fr]">
      <section className="rounded-[22px] border border-black/10 bg-white p-5 md:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <div className="flex items-center gap-3">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-[#39C9C3] text-[15px]">
                ★
              </span>
              <div>
                <h3 className="text-[18px] font-semibold tracking-[-.03em]">
                  Participant reviews
                </h3>
                <p className="mt-1 text-[10px] text-black/45">
                  Publish genuine attendee feedback on the workshop page.
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={addReview}
            className="rounded-full border border-black/15 px-4 py-2.5 text-[10px] font-semibold hover:bg-black hover:text-white"
          >
            ＋ Add review
          </button>
        </div>
        <input
          type="hidden"
          name="reviews"
          value={reviews
            .filter((review) => review.name.trim() && review.comment.trim())
            .map(
              (review) =>
                `${review.name.trim()} | ${review.rating} | ${review.comment.trim().replace(/\n/g, " ")}`,
            )
            .join("\n")}
        />
        {reviews.length === 0 ? (
          <EmptyPanel
            icon="☆"
            title="No participant reviews yet"
            text="Add a testimonial when you have permission to publish it."
            action="Add first review"
            onClick={addReview}
          />
        ) : (
          <div className="mt-6 space-y-3">
            {reviews.map((review, index) => (
              <article key={index} className="rounded-[18px] bg-[#f1f1ec] p-4">
                <div className="flex items-start justify-between gap-4">
                  <span className="text-[9px] font-semibold uppercase tracking-[.13em] text-black/40">
                    Review {String(index + 1).padStart(2, "0")}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setReviews((items) =>
                        items.filter((_, position) => position !== index),
                      )
                    }
                    className="text-[10px] text-black/45 underline hover:text-red-700"
                  >
                    Remove
                  </button>
                </div>
                <div className="mt-4 grid gap-3 md:grid-cols-[1fr_190px]">
                  <Field
                    label="Participant name"
                    value={review.name}
                    onChange={(event) =>
                      updateReview(index, { name: event.target.value })
                    }
                    placeholder="e.g. Aarav Shah"
                  />
                  <label className="text-[10px] font-semibold">
                    Rating
                    <span className="mt-2 flex h-12 items-center gap-1 rounded-xl border border-black/15 bg-white px-3">
                      {[1, 2, 3, 4, 5].map((rating) => (
                        <button
                          key={rating}
                          type="button"
                          onClick={() => updateReview(index, { rating })}
                          aria-label={`${rating} star rating`}
                          className={`text-[20px] ${rating <= review.rating ? "text-[#a67d00]" : "text-black/15"}`}
                        >
                          ★
                        </button>
                      ))}
                    </span>
                  </label>
                </div>
                <Area
                  label="Review"
                  value={review.comment}
                  onChange={(event) =>
                    updateReview(index, { comment: event.target.value })
                  }
                  rows={3}
                  placeholder="What did the participant enjoy or learn?"
                />
              </article>
            ))}
          </div>
        )}
      </section>
      <section className="rounded-[22px] border border-black/10 bg-white p-5 md:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-[#7258b0] text-[13px] text-white">
              ▶
            </span>
            <div>
              <h3 className="text-[18px] font-semibold tracking-[-.03em]">
                Workshop videos
              </h3>
              <p className="mt-1 text-[10px] text-black/45">
                YouTube, Vimeo or a direct hosted video link.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setVideos((items) => [...items, ""])}
            className="rounded-full border border-black/15 px-4 py-2.5 text-[10px] font-semibold hover:bg-black hover:text-white"
          >
            ＋ Add video
          </button>
        </div>
        <input
          type="hidden"
          name="videoUrls"
          value={videos
            .map((url) => url.trim())
            .filter(Boolean)
            .join("\n")}
        />
        {videos.length === 0 ? (
          <EmptyPanel
            icon="▷"
            title="No videos attached"
            text="Add a process film, introduction or finished-work showcase."
            action="Add first video"
            onClick={() => setVideos([""])}
          />
        ) : (
          <div className="mt-6 space-y-3">
            {videos.map((url, index) => {
              const valid = !url || /^https?:\/\//i.test(url);
              const platform = videoPlatform(url);
              return (
                <article
                  key={index}
                  className="rounded-[18px] bg-[#f1f1ec] p-4"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="rounded-full bg-white px-3 py-1.5 text-[9px] font-semibold uppercase tracking-[.1em]">
                        {platform}
                      </span>
                      <span className="ml-2 text-[9px] text-black/40">
                        Video {index + 1}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setVideos((items) =>
                          items.filter((_, position) => position !== index),
                        )
                      }
                      className="text-[10px] text-black/45 underline hover:text-red-700"
                    >
                      Remove
                    </button>
                  </div>
                  <label className="mt-4 block text-[10px] font-semibold">
                    Video URL
                    <input
                      value={url}
                      onChange={(event) =>
                        setVideos((items) =>
                          items.map((item, position) =>
                            position === index ? event.target.value : item,
                          ),
                        )
                      }
                      placeholder="https://youtube.com/watch?v=…"
                      className={`mt-2 h-12 w-full rounded-xl border bg-white px-3 text-[12px] outline-none ${valid ? "border-black/15 focus:border-black" : "border-red-500"}`}
                    />
                  </label>
                  {!valid ? (
                    <p className="mt-2 text-[9px] text-red-700">
                      Enter a complete URL beginning with http:// or https://
                    </p>
                  ) : url ? (
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-flex items-center gap-2 text-[10px] font-semibold underline"
                    >
                      Preview video ↗
                    </a>
                  ) : (
                    <p className="mt-2 text-[9px] text-black/40">
                      Paste a public video link.
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
function EmptyPanel({
  icon,
  title,
  text,
  action,
  onClick,
}: {
  icon: string;
  title: string;
  text: string;
  action: string;
  onClick: () => void;
}) {
  return (
    <div className="mt-6 grid min-h-64 place-items-center rounded-[18px] border border-dashed border-black/20 bg-[#fafaf7] p-6 text-center">
      <div>
        <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-black/5 text-lg">
          {icon}
        </span>
        <p className="mt-4 text-[14px] font-semibold">{title}</p>
        <p className="mx-auto mt-2 max-w-64 text-[10px] leading-4 text-black/45">
          {text}
        </p>
        <button
          type="button"
          onClick={onClick}
          className="mt-5 rounded-full bg-black px-5 py-2.5 text-[10px] text-white"
        >
          {action}
        </button>
      </div>
    </div>
  );
}
function videoPlatform(url: string) {
  if (/youtu/i.test(url)) return "YouTube";
  if (/vimeo/i.test(url)) return "Vimeo";
  if (/\.(mp4|webm|mov)(\?|$)/i.test(url)) return "Direct video";
  return url ? "External video" : "New video";
}
function Field({
  label,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="text-[10px] font-semibold">
      {label}
      <input
        {...props}
        className="mt-2 h-12 w-full rounded-xl border border-black/15 bg-white px-3 text-[12px] outline-none"
      />
    </label>
  );
}
function Area({
  label,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return (
    <label className="text-[10px] font-semibold">
      {label}
      <textarea
        {...props}
        rows={4}
        className="mt-2 w-full rounded-xl border border-black/15 bg-white p-3 text-[12px] outline-none"
      />
    </label>
  );
}
function Check({
  label,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="flex items-center gap-2 text-[11px]">
      <input {...props} type="checkbox" className="accent-black" />
      {label}
    </label>
  );
}
async function upload(value: FormDataEntryValue | null) {
  if (!(value instanceof File) || value.size === 0) return null;
  const data = new FormData();
  data.set("file", value);
  const response = await fetch("/api/uploads", { method: "POST", body: data });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Image upload failed.");
  return String(result.url);
}
