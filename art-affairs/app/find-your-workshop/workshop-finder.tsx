"use client";

import Image from "next/image";
import Link from "next/link";
import type { Route } from "next";
import { useMemo, useState } from "react";
import { Arrow } from "@/components/icons";
import { WorkshopCard } from "@/components/workshop-card";
import type { WorkshopView } from "@/lib/workshops";
import {
  discountedCents,
  packageIdForMood,
  recommendationPackages,
} from "@/lib/recommendation-packages";
import { inr } from "@/lib/workshops";

type Answers = {
  mood: string;
  activity: string;
  company: string;
  budget: string;
};
type Choice = { value: string; title: string; detail: string; icon: string };
const initial: Answers = { mood: "", activity: "", company: "", budget: "" };
const questions: Array<{
  key: keyof Answers;
  eyebrow: string;
  title: string;
  choices: Choice[];
}> = [
  {
    key: "mood",
    eyebrow: "Start with a feeling",
    title: "What would you like from the experience?",
    choices: [
      {
        value: "calm",
        title: "Slow down",
        detail: "A soothing, mindful creative break",
        icon: "◌",
      },
      {
        value: "stress",
        title: "Stress Buster",
        detail: "Switch off, unwind and reset creatively",
        icon: "☼",
      },
      {
        value: "express",
        title: "Express Yourself",
        detail: "Turn feelings and ideas into something visible",
        icon: "✎",
      },
      {
        value: "learn",
        title: "Learn something new",
        detail: "A guided technique or fresh skill",
        icon: "✦",
      },
      {
        value: "social",
        title: "Meet and connect",
        detail: "A lively, shared experience",
        icon: "◎",
      },
      {
        value: "play",
        title: "Simply have fun",
        detail: "Colour, experimentation and play",
        icon: "◇",
      },
    ],
  },
  {
    key: "activity",
    eyebrow: "Choose your medium",
    title: "What are you most curious to try?",
    choices: [
      {
        value: "painting",
        title: "Painting & colour",
        detail: "Canvas, acrylic, watercolour and more",
        icon: "▨",
      },
      {
        value: "craft",
        title: "Craft & making",
        detail: "Hands-on objects and mixed media",
        icon: "✂",
      },
      {
        value: "social",
        title: "Social experiences",
        detail: "Creative dates and group activities",
        icon: "♡",
      },
      {
        value: "any",
        title: "Surprise me",
        detail: "I am open to anything creative",
        icon: "?",
      },
    ],
  },
  {
    key: "company",
    eyebrow: "Your creative company",
    title: "Who are you planning to bring?",
    choices: [
      {
        value: "solo",
        title: "Just me",
        detail: "A little time for myself",
        icon: "1",
      },
      {
        value: "couple",
        title: "My partner",
        detail: "A creative date together",
        icon: "2",
      },
      {
        value: "friends",
        title: "Friends",
        detail: "A memorable group plan",
        icon: "3+",
      },
      {
        value: "family",
        title: "Family",
        detail: "Something welcoming across ages",
        icon: "⌂",
      },
    ],
  },
  {
    key: "budget",
    eyebrow: "Set a comfortable range",
    title: "What would you like to spend per person?",
    choices: [
      {
        value: "under-800",
        title: "Under ₹800",
        detail: "Easy creative plans",
        icon: "₹",
      },
      {
        value: "800-1200",
        title: "₹800–₹1,200",
        detail: "Our most popular range",
        icon: "₹₹",
      },
      {
        value: "over-1200",
        title: "₹1,200+",
        detail: "Premium and longer experiences",
        icon: "₹₹₹",
      },
      {
        value: "any",
        title: "Flexible",
        detail: "Show the strongest matches",
        icon: "∞",
      },
    ],
  },
];

export function WorkshopFinder({ workshops }: { workshops: WorkshopView[] }) {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answers>(initial);
  const complete = step === questions.length;
  const results = useMemo(
    () => rankWorkshops(workshops, answers).slice(0, 6),
    [workshops, answers],
  );
  const packageId = packageIdForMood(answers.mood);
  const selectedPackage = recommendationPackages[packageId];
  const question = questions[Math.min(step, questions.length - 1)];
  function choose(value: string) {
    setAnswers((current) => ({ ...current, [question.key]: value }));
  }
  function continueToNextQuestion() {
    if (!answers[question.key]) return;
    setStep((current) => Math.min(questions.length, current + 1));
  }
  function restart() {
    setAnswers(initial);
    setStep(0);
  }

  return (
    <section className="px-5 pb-24 pt-8 md:px-10 lg:px-16 lg:pb-32">
      <div className="mx-auto max-w-[1500px]">
        {!complete ? (
          <div className="grid gap-10 lg:grid-cols-[.9fr_1.1fr] lg:gap-12">
            <aside className="lg:sticky lg:top-10 lg:self-start">
              <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-black/45">
                Workshop matcher
              </p>
              <h1 className="mt-5 text-[clamp(52px,7vw,94px)] font-bold leading-[.84] tracking-[-.065em]">
                Find your
                <br />
                <span className="serif font-normal text-[#259f9a]">
                  creative fit.
                </span>
              </h1>
              <p className="mt-6 max-w-[390px] text-[13px] leading-6 text-black/55">
                Four quick choices. No account needed. We will match you with
                workshops from the live Art Affair calendar.
              </p>
              <div
                className="mt-10 flex gap-2"
                aria-label={`Question ${step + 1} of ${questions.length}`}
              >
                {questions.map((item, index) => (
                  <span
                    key={item.key}
                    className={`h-1.5 rounded-full transition-all ${index <= step ? "w-10 bg-[#39C9C3]" : "w-6 bg-black/10"}`}
                  />
                ))}
              </div>
              <p className="mt-3 text-[10px] font-semibold text-black/45">
                Step {step + 1} of {questions.length} · about 1 minute
              </p>
            </aside>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-[#259f9a]">
                {question.eyebrow}
              </p>
              <h2 className="mt-4 max-w-[800px] text-[clamp(38px,5vw,70px)] font-semibold leading-[.94] tracking-[-.055em]">
                {question.title}
              </h2>
              <div className="mt-9 grid gap-3 sm:grid-cols-2">
                {question.choices.map((choice) => {
                  const selected = answers[question.key] === choice.value;
                  return (
                  <button
                    key={choice.value}
                    type="button"
                    onClick={() => choose(choice.value)}
                    aria-pressed={selected}
                    className={`group relative min-h-[170px] cursor-pointer rounded-[24px] border-2 p-6 text-left transition hover:-translate-y-1 hover:border-[#259f9a] hover:bg-white hover:shadow-[0_20px_55px_rgba(20,40,38,.1)] ${selected ? "border-[#137D80] bg-[#dff4f2] shadow-[0_16px_40px_rgba(19,125,128,.12)]" : "border-transparent bg-[#f7f7f2]"}`}
                  >
                    {selected && <span className="absolute right-5 top-5 grid h-7 w-7 place-items-center rounded-full bg-[#137D80] text-[12px] text-white" aria-hidden="true">✓</span>}
                    <span className="grid h-11 w-11 place-items-center rounded-full bg-[#dff4f2] text-[15px] font-semibold text-[#167b77]">
                      {choice.icon}
                    </span>
                    <h3 className="mt-8 text-[22px] font-semibold tracking-[-.04em]">
                      {choice.title}
                    </h3>
                    <p className="mt-2 text-[11px] leading-5 text-black/45">
                      {choice.detail}
                    </p>
                  </button>
                  );
                })}
              </div>
              <div className="mt-7 flex items-center justify-between gap-4">
                {step > 0 ? <button type="button" onClick={() => setStep((value) => value - 1)} className="min-h-11 cursor-pointer rounded-full border border-black/15 px-5 text-[11px] font-semibold hover:border-black">← Back</button> : <span />}
                <button type="button" onClick={continueToNextQuestion} disabled={!answers[question.key]} className="min-h-11 cursor-pointer rounded-full bg-[#171914] px-7 text-[11px] font-semibold text-white disabled:cursor-not-allowed disabled:bg-black/10 disabled:text-black/35">{step === questions.length - 1 ? "Show my matches" : "Continue →"}</button>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <div className="grid gap-8 border-b border-black/10 pb-10 lg:grid-cols-[1fr_auto] lg:items-end">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[.2em] text-[#259f9a]">
                  Your recommendations
                </p>
                <h1 className="mt-5 text-[clamp(52px,8vw,106px)] font-bold leading-[.84] tracking-[-.07em]">
                  These feel like{" "}
                  <span className="serif font-normal">you.</span>
                </h1>
                <p className="mt-6 max-w-[620px] text-[14px] leading-6 text-black/55">
                  We matched your preferences with the current Art Affair
                  calendar. Your strongest match appears first.
                </p>
              </div>
              <button
                type="button"
                onClick={restart}
                className="h-12 cursor-pointer rounded-full border border-black/20 px-6 text-[11px] font-semibold hover:bg-black hover:text-white"
              >
                Retake quiz
              </button>
            </div>
            {results.length ? (
              <>
                <div className="mt-9 flex flex-col justify-between gap-5 rounded-[22px] bg-[#dff4f2] p-6 md:flex-row md:items-center md:p-8">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[.17em] text-[#167b77]">
                      Your exclusive recommendation offer
                    </p>
                    <h2 className="mt-2 text-[28px] font-semibold tracking-[-.045em]">
                      {selectedPackage.name}
                    </h2>
                    <p className="mt-2 text-[11px] text-black/50">
                      Book any recommended workshop below and save 10%.
                    </p>
                  </div>
                  <span className="w-fit rounded-full bg-[#39C9C3] px-5 py-3 text-[15px] font-bold">
                    10% OFF
                  </span>
                </div>
                <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {results.map((workshop, index) => (
                    <div key={workshop.id} className="relative">
                      <span className="absolute -left-2 -top-2 z-10 rounded-full bg-[#39C9C3] px-3 py-2 text-[9px] font-bold shadow-md">
                        {index === 0 ? "BEST MATCH" : `MATCH ${index + 1}`}
                      </span>
                      <WorkshopCard
                        workshop={workshop}
                        href={`/workshops/${workshop.slug}?package=${packageId}&company=${answers.company}` as Route}
                      />
                      <div className="pointer-events-none absolute bottom-[58px] right-4 z-10 rounded-full bg-[#171914] px-3 py-2 text-[9px] font-semibold text-white">
                        <span className="mr-1 text-white/45 line-through">
                          {inr(workshop.priceCents)}
                        </span>
                        {inr(discountedCents(workshop.priceCents, 10))}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-14 flex flex-col items-center rounded-[24px] bg-[#171914] p-8 text-center text-white md:p-11">
                  <p className="text-[10px] uppercase tracking-[.17em] text-white/45">
                    Want to see everything?
                  </p>
                  <h2 className="mt-4 text-[34px] font-semibold tracking-[-.05em]">
                    There is more to explore.
                  </h2>
                  <Link
                    href="/workshops"
                    className="mt-6 inline-flex cursor-pointer items-center gap-4 rounded-full bg-[#39C9C3] px-6 py-3.5 text-[12px] font-semibold text-black"
                  >
                    Browse all workshops <Arrow className="h-4 w-4" />
                  </Link>
                </div>
              </>
            ) : (
              <div className="mt-12 rounded-[24px] bg-white p-10 text-center">
                <h2 className="text-[28px] font-semibold">
                  New matches are coming soon.
                </h2>
                <Link
                  href="/workshops"
                  className="mt-5 inline-block text-[12px] font-semibold underline"
                >
                  Browse the calendar
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function rankWorkshops(workshops: WorkshopView[], answers: Answers) {
  return workshops
    .map((workshop) => ({ workshop, score: scoreWorkshop(workshop, answers) }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(b.workshop.featured) - Number(a.workshop.featured) ||
        a.workshop.priceCents - b.workshop.priceCents,
    )
    .map(({ workshop }) => workshop);
}

function scoreWorkshop(workshop: WorkshopView, answers: Answers) {
  const text =
    `${workshop.title} ${workshop.category} ${workshop.tags.join(" ")} ${workshop.shortDescription}`.toLowerCase();
  let score = workshop.featured ? 2 : 0;
  if (
    answers.activity === "painting" &&
    /(paint|canvas|acrylic|watercolor|colour|art)/.test(text)
  )
    score += 8;
  if (
    answers.activity === "craft" &&
    /(craft|clay|pottery|resin|embroidery|terrarium|mandala|candle|glass|yarn|mosaic)/.test(
      text,
    )
  )
    score += 8;
  if (
    answers.activity === "social" &&
    /(social|couple|date|friends|party|food)/.test(text)
  )
    score += 8;
  if (answers.activity === "any") score += 3;
  if (
    answers.mood === "calm" &&
    /(watercolor|mandala|pottery|terrarium|embroidery|painting)/.test(text)
  )
    score += 5;
  if (
    answers.mood === "stress" &&
    /(watercolor|mandala|pottery|terrarium|pour|painting|clay)/.test(text)
  )
    score += 7;
  if (
    answers.mood === "express" &&
    /(paint|canvas|acrylic|watercolor|colour|pour|art)/.test(text)
  )
    score += 7;
  if (
    answers.mood === "learn" &&
    /(workshop|art|craft|paint|clay|resin)/.test(text)
  )
    score += 4;
  if (
    answers.mood === "social" &&
    /(social|couple|date|friends|food)/.test(text)
  )
    score += 6;
  if (
    answers.mood === "play" &&
    /(pour|paint|colour|magic|clay|fluid)/.test(text)
  )
    score += 5;
  if (answers.company === "couple" && /(couple|date|wine|painting)/.test(text))
    score += 5;
  if (
    answers.company === "friends" &&
    /(social|friends|party|food|paint)/.test(text)
  )
    score += 4;
  if (
    answers.company === "family" &&
    (Number.parseInt(workshop.ageLimit, 10) <= 10 ||
      /(craft|clay|paint)/.test(text))
  )
    score += 4;
  if (answers.company === "solo") score += 2;
  const price = workshop.priceCents / 100;
  if (answers.budget === "under-800" && price < 800) score += 7;
  if (answers.budget === "800-1200" && price >= 800 && price <= 1200)
    score += 7;
  if (answers.budget === "over-1200" && price > 1200) score += 7;
  if (answers.budget === "any") score += 2;
  return score;
}
