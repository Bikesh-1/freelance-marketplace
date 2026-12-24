"use client";

import { useEffect } from "react";
import Link from "next/link";
import { ArrowRight, BriefcaseBusiness, ShieldCheck, WalletCards } from "lucide-react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Navbar from "@/components/layout/navbar";
import { getDashboardRoute } from "@/lib/routes";

const benefits = [
  { icon: BriefcaseBusiness, title: "One clear workspace", text: "Post projects, discover opportunities and keep every conversation in one place." },
  { icon: ShieldCheck, title: "Work with confidence", text: "Keep project steps and approvals easy to follow from start to finish." },
  { icon: WalletCards, title: "Payments in view", text: "See your payment and escrow activity without searching through menus." },
];

export default function Home() {
  const router = useRouter();
  const { data: session, status } = useSession();

  useEffect(() => {
    if (status !== "authenticated") return;
    const role = session?.user?.role;
    if (role) router.replace(getDashboardRoute(role));
  }, [status, session?.user?.role, router]);

  if (status === "loading" || (status === "authenticated" && session?.user?.role)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f7f7f5] text-slate-900">
        <p className="text-sm font-medium">Taking you to your workspace…</p>
      </main>
    );
  }

  return (
    <div className="min-h-screen overflow-hidden bg-[#f7f7f5] text-slate-950">
      <Navbar />
      <main className="mx-auto max-w-7xl px-5 pb-20 pt-28 sm:px-8 lg:px-10 lg:pt-36">
        <section className="grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          <div>
            <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600">
              Freelancing, made straightforward
            </span>
            <h1 className="mt-6 max-w-3xl text-5xl font-semibold leading-[1.06] tracking-[-0.055em] sm:text-6xl lg:text-7xl">
              Good work starts with a <span className="text-slate-400">simple connection.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-slate-600 sm:text-lg">
              Find the right people, share clear project details and move work forward — all from one easy workspace.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/register" className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-slate-950 px-6 text-sm font-semibold text-white transition hover:bg-slate-800">
                Get started <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/login" className="inline-flex h-12 items-center justify-center rounded-xl border border-slate-300 bg-white px-6 text-sm font-semibold text-slate-800 transition hover:bg-slate-50">
                Sign in
              </Link>
            </div>
            <p className="mt-5 text-xs text-slate-500">For independent professionals and teams of every size.</p>
          </div>

          <div className="relative">
            <div className="absolute -right-12 -top-12 h-56 w-56 rounded-full bg-slate-200/60 blur-3xl" />
            <div className="relative rounded-[2rem] border border-slate-200 bg-white p-5 shadow-[0_24px_80px_rgba(15,23,42,0.08)] sm:p-7">
              <div className="flex items-center justify-between border-b border-slate-100 pb-5">
                <div>
                  <p className="text-xs font-medium text-slate-500">Your workspace</p>
                  <h2 className="mt-1 text-lg font-semibold">Everything in one place</h2>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600">Simple view</span>
              </div>
              <div className="mt-5 space-y-3">
                <div className="rounded-2xl bg-slate-950 p-5 text-white">
                  <p className="text-xs text-white/60">For clients</p>
                  <p className="mt-2 text-xl font-semibold">Bring your next idea to life.</p>
                  <p className="mt-1 text-sm text-white/65">Post a project and review proposals.</p>
                  <Link href="/register" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-white hover:text-white/75">Hire talent <ArrowRight className="h-4 w-4" /></Link>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-[#f8f8f6] p-5">
                  <p className="text-xs text-slate-500">For freelancers</p>
                  <p className="mt-2 text-xl font-semibold">Find work that fits your skills.</p>
                  <p className="mt-1 text-sm text-slate-600">Explore projects and manage applications.</p>
                  <Link href="/register" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-slate-950 hover:text-slate-600">Find opportunities <ArrowRight className="h-4 w-4" /></Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mt-24 border-t border-slate-200 pt-10">
          <div className="max-w-xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-slate-500">A better way to work</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Less complexity. More progress.</h2>
          </div>
          <div className="mt-9 grid gap-4 md:grid-cols-3">
            {benefits.map(({ icon: Icon, title, text }) => (
              <article key={title} className="rounded-2xl border border-slate-200 bg-white p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-900"><Icon className="h-5 w-5" /></span>
                <h3 className="mt-5 text-base font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{text}</p>
              </article>
            ))}
          </div>
        </section>
      </main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-6 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-10">
          <span className="font-semibold text-slate-900">Freelanzo</span>
          <span>Find work. Hire talent. Keep it simple.</span>
        </div>
      </footer>
    </div>
  );
}
