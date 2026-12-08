import { useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Bell,
  Brain,
  CheckCircle2,
  Compass,
  Eye,
  FileSearch,
  Lock,
  SearchCheck,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { DEMO_LANDING_STATS } from '../data/demoInvestigations';
import { DemoModeBanner, PrivacyShieldBadge } from '../components/ui/StateViews';

const PIPELINE_STEPS = [
  {
    id: 'vision',
    agent: 'VisionDetective',
    icon: Eye,
    latency: '640ms',
    headline: 'Extracts color clusters & perceptual dHash',
    detail:
      'Analyzes uploaded photos for dominant palette (#181B22, #22D3EE) and 64-bit dHash similarity without guessing hidden contents.',
    outputTag: 'dHash Δ = 3/64 · Quality 0.94',
  },
  {
    id: 'semantic',
    agent: 'SemanticDetective',
    icon: FileSearch,
    latency: '410ms',
    headline: 'Parses attributes & flags contradictions',
    detail:
      'Normalizes brand, model, and distinguishing marks while isolating untrusted descriptions from prompt injection.',
    outputTag: 'Sony WH-1000XM5 · Conflict caught on Bose',
  },
  {
    id: 'context',
    agent: 'ContextDetective',
    icon: Compass,
    latency: '290ms',
    headline: 'Validates campus walking graph & timeline',
    detail:
      'Verifies deterministic walking minutes between Engineering Quad and Main Library (6 min) plus +55 min chronological order.',
    outputTag: '6 min walk edge · Chronology valid',
  },
  {
    id: 'match',
    agent: 'MatchIntelligenceAgent',
    icon: Brain,
    latency: '520ms',
    headline: 'Fuses signals with missing-data fairness',
    detail:
      'Combines 6 weighted signal scores, redistributing weight when a report lacks a photo or brand instead of assigning zero.',
    outputTag: 'Match Index 88 / 100 (High)',
  },
  {
    id: 'verify',
    agent: 'OwnershipVerificationAgent',
    icon: ShieldCheck,
    latency: '610ms',
    headline: 'Challenges claimants without leaking clues',
    detail:
      'Generates blind verification prompts from isolated private_item_clues with a strict 3-attempt anti-bruteforce cap.',
    outputTag: '2 blind prompts · 0 secret leaks',
  },
  {
    id: 'notify',
    agent: 'NotificationAgent',
    icon: Bell,
    latency: '370ms',
    headline: 'Dispatches redacted recovery alerts',
    detail:
      'Sends deduplicated match notifications while withholding finder/owner contact details until verification & mutual consent.',
    outputTag: 'Deduplicated · PII masked',
  },
];

export function LandingPage() {
  const [activeStepIdx, setActiveStepIdx] = useState(0);
  const currentStep = PIPELINE_STEPS[activeStepIdx] ?? PIPELINE_STEPS[0]!;
  const StepIcon = currentStep.icon;

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100">
      {/* Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#070B14]/88 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-400/35 bg-cyan-500/12 text-cyan-300">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <span className="font-display block text-base font-bold tracking-tight text-slate-100">
                Findora AI
              </span>
              <span className="font-mono-tabular block text-[10px] tracking-wider text-slate-400">
                THE LOST &amp; FOUND DETECTIVE
              </span>
            </div>
          </Link>

          <nav aria-label="Landing navigation" className="hidden items-center gap-6 text-sm md:flex">
            <a href="#how-it-works" className="text-slate-300 transition hover:text-cyan-300">
              Agent Pipeline
            </a>
            <Link to="/matches" className="text-slate-300 transition hover:text-cyan-300">
              Match Discovery
            </Link>
            <Link to="/workspace" className="text-slate-300 transition hover:text-cyan-300">
              AI Workspace
            </Link>
            <a href="#trust-privacy" className="text-slate-300 transition hover:text-cyan-300">
              Privacy &amp; Trust
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              to="/auth"
              className="hidden rounded-lg border border-slate-800 bg-[#0D1322] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-slate-700 sm:inline-flex"
            >
              Sign In
            </Link>
            <Link
              to="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25"
            >
              Open Workbench
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-800/80 bg-forensic-grid">
        {/* Single restrained ambient glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-32 left-1/2 h-96 w-[720px] -translate-x-1/2 rounded-full bg-cyan-500/10 blur-[120px]"
        />

        <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:py-20">
          <div className="mb-8">
            <DemoModeBanner context="Interactive Phase 1 Product Preview — Click pipeline stages below to inspect real agent outputs" />
          </div>

          <div className="grid items-start gap-10 lg:grid-cols-12">
            {/* Left Editorial Positioning (7 cols) */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              className="min-w-0 lg:col-span-7"
            >
              <div className="mb-4 inline-flex flex-wrap items-center gap-2">
                <PrivacyShieldBadge label="Privacy-Preserving Campus Recovery" />
                <span className="font-mono-tabular rounded-md border border-violet-400/25 bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-300">
                  6 Specialized Investigation Agents
                </span>
              </div>

              <h1 className="font-display text-4xl font-bold tracking-tight text-slate-50 sm:text-5xl lg:text-[3.5rem] lg:leading-[1.06]">
                Your Campus. Your Belongings.{' '}
                <span className="text-cyan-300">Found Intelligently.</span>
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Students shouldn&apos;t scroll endlessly through chaotic lost-and-found feeds.
                Findora AI actively investigates every report—correlating visual fingerprints,
                semantic clues, and campus walking proximity while keeping private ownership proof
                strictly hidden until verified.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  to="/report/lost"
                  className="inline-flex items-center gap-2 rounded-lg bg-cyan-400 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-300"
                >
                  <SearchCheck className="h-4 w-4" aria-hidden="true" />
                  Report Lost Item
                </Link>
                <Link
                  to="/report/found"
                  className="inline-flex items-center gap-2 rounded-lg border border-blue-400/35 bg-blue-500/12 px-5 py-3 text-sm font-semibold text-blue-200 transition hover:bg-blue-500/22"
                >
                  Report Found Item
                </Link>
                <Link
                  to="/workspace"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0D1322] px-4 py-3 text-sm font-medium text-slate-200 transition hover:border-slate-600"
                >
                  Explore AI Detective Demo
                  <ArrowRight className="h-4 w-4 text-cyan-300" aria-hidden="true" />
                </Link>
              </div>

              {/* Demo Stats Strip */}
              <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {DEMO_LANDING_STATS.map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-slate-800/90 bg-[#0D1322]/90 px-4 py-3"
                  >
                    <p className="font-mono-tabular text-xl font-bold text-slate-100">
                      {stat.value}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-slate-300">{stat.label}</p>
                    <p className="font-mono-tabular mt-1 text-[10px] uppercase text-amber-300/90">
                      {stat.note}
                    </p>
                  </div>
                ))}
              </div>
            </motion.div>

            {/* Right Interactive Investigation Dossier Preview (5 cols) */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08 }}
              className="min-w-0 lg:col-span-5"
            >
              <div className="rounded-2xl border border-slate-800 bg-[#0D1322] p-5 shadow-2xl shadow-black/40">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3.5">
                  <div>
                    <span className="font-mono-tabular text-[11px] font-medium text-cyan-300">
                      CASE INV-2026-0419 · DEMO REPLAY
                    </span>
                    <h2 className="font-display mt-0.5 text-base font-semibold text-slate-100">
                      Sony WH-1000XM5 Investigation
                    </h2>
                  </div>
                  <span className="font-mono-tabular rounded-md border border-emerald-400/30 bg-emerald-500/12 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                    88 / 100
                  </span>
                </div>

                {/* Clickable Agent Stepper */}
                <div className="mt-4 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {PIPELINE_STEPS.map((step, idx) => {
                    const Icon = step.icon;
                    const active = idx === activeStepIdx;
                    return (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => setActiveStepIdx(idx)}
                        aria-pressed={active}
                        className={`flex flex-col items-center justify-center rounded-lg border px-2 py-2 text-center transition ${
                          active
                            ? 'border-cyan-400/50 bg-cyan-500/14 text-cyan-200'
                            : 'border-slate-800 bg-[#090E1A] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="font-mono-tabular mt-1 text-[10px] font-medium">
                          0{idx + 1}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Active Stage Output */}
                <div className="mt-4 rounded-xl border border-slate-800/90 bg-[#090E1A] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <StepIcon className="h-4 w-4 text-violet-300" aria-hidden="true" />
                      <span className="font-display text-sm font-semibold text-slate-100">
                        {currentStep.agent}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-[11px] text-slate-400">
                      {currentStep.latency}
                    </span>
                  </div>
                  <p className="mt-2 text-xs font-medium text-cyan-200">{currentStep.headline}</p>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                    {currentStep.detail}
                  </p>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-800/80 pt-2.5">
                    <span className="font-mono-tabular text-[11px] text-emerald-300">
                      {currentStep.outputTag}
                    </span>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  </div>
                </div>

                {/* Mini Evidence Pair Preview */}
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-slate-800 bg-[#090E1A] p-2.5">
                    <div className="aspect-[4/3] overflow-hidden rounded-lg bg-slate-900">
                      <img
                        src="/demo-evidence/lost-headphones.jpg"
                        alt="Lost matte-black Sony headphones with cyan compass decal"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <p className="mt-2 font-mono-tabular text-[10px] uppercase text-amber-300">
                      Lost · Eng Quad (14:15)
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-[#090E1A] p-2.5">
                    <div className="flex aspect-[4/3] flex-col items-center justify-center rounded-lg border border-dashed border-slate-700 bg-[#070B14] p-3 text-center">
                      <Compass className="h-5 w-5 text-cyan-300" aria-hidden="true" />
                      <p className="mt-1.5 text-[11px] font-medium text-slate-200">
                        Main Library 2F
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        6 min walk · +55 min delta
                      </p>
                    </div>
                    <p className="mt-2 font-mono-tabular text-[10px] uppercase text-cyan-300">
                      Found · Library Desk (15:10)
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2">
                  <Link
                    to="/matches"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-[#131B2E] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-400/40"
                  >
                    Inspect Match Signals
                  </Link>
                  <Link
                    to="/workspace"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-cyan-400/35 bg-cyan-500/12 px-3 py-2 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/20"
                  >
                    Open Live Trace
                  </Link>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* How the Multi-Agent Detective Works */}
      <section id="how-it-works" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="max-w-2xl">
          <span className="font-mono-tabular text-xs font-semibold tracking-wider uppercase text-cyan-300">
            Explicit Multi-Agent Orchestration
          </span>
          <h2 className="font-display mt-2 text-2xl font-bold text-slate-100 sm:text-3xl">
            Six bounded agents. Zero opaque black boxes.
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-slate-400">
            Every investigation writes structured inputs, timing, retries, and signal contributions
            to persistent execution records—inspectable inside the AI Detective Workspace.
          </p>
        </div>

        <div className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {PIPELINE_STEPS.map((step, idx) => {
            const Icon = step.icon;
            return (
              <div
                key={step.id}
                className="rounded-xl border border-slate-800/90 bg-[#0D1322] p-5 transition hover:border-slate-700"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-violet-400/25 bg-violet-500/10 text-violet-300">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <span className="font-mono-tabular text-xs text-slate-500">STAGE 0{idx + 1}</span>
                </div>
                <h3 className="font-display mt-4 text-base font-semibold text-slate-100">
                  {step.agent}
                </h3>
                <p className="mt-1 text-xs font-medium text-cyan-300">{step.headline}</p>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">{step.detail}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Trust & Privacy Section */}
      <section
        id="trust-privacy"
        className="border-t border-slate-800/80 bg-[#090E1A] py-16"
      >
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <span className="font-mono-tabular text-xs font-semibold tracking-wider uppercase text-emerald-300">
              Security &amp; Ownership Protection
            </span>
            <h2 className="font-display mt-2 text-2xl font-bold text-slate-100 sm:text-3xl">
              Built for adversarial campus reality.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              Public lost-and-found boards accidentally teach bad actors how to claim someone
              else&apos;s laptop or headphones. Findora AI isolates sensitive clues from day one.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
            <div className="rounded-xl border border-slate-800 bg-[#0D1322] p-5">
              <Lock className="h-5 w-5 text-cyan-300" aria-hidden="true" />
              <h3 className="font-display mt-3 text-sm font-semibold text-slate-100">
                Isolated Private Clues
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Serial numbers, lock-screen wallpapers, and hidden pouch contents live in a
                restricted server table—never exposed to finders or public search DTOs.
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-[#0D1322] p-5">
              <ShieldCheck className="h-5 w-5 text-emerald-300" aria-hidden="true" />
              <h3 className="font-display mt-3 text-sm font-semibold text-slate-100">
                3-Attempt Limit &amp; Escalation
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Repeated wrong verification guesses automatically lock the claim and escalate to
                Campus Moderators with full immutable audit logging.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-[#070B14] py-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-400 sm:px-6">
          <div className="flex items-center gap-2">
            <span className="font-display font-semibold text-slate-200">Findora AI</span>
            <span>·</span>
            <span>Your Campus. Your Belongings. Found Intelligently.</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Link to="/dashboard" className="hover:text-cyan-300">
              Dashboard
            </Link>
            <Link to="/matches" className="hover:text-cyan-300">
              Match Discovery
            </Link>
            <Link to="/workspace" className="hover:text-cyan-300">
              AI Workspace
            </Link>
            <span className="font-mono-tabular text-[11px] text-slate-500">
              Phase 1 UX Foundation
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
