import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Layers,
  LockKeyhole,
  SearchCheck,
  ShieldCheck,
} from 'lucide-react';
import { ItemThumbnail } from './ItemThumbnail';
import type { RecentRecoveryItem } from '../lib/api';
import type { AppRoute } from './Navbar';
import type { ItemCategory, MatchingWeights, PublicStats } from '../types/domain';

interface LandingPageProps {
  stats: PublicStats;
  recentRecoveries: RecentRecoveryItem[];
  weights: MatchingWeights;
  onNavigate: (route: AppRoute) => void;
}

const WORKFLOW_STEPS = [
  {
    number: '01',
    title: 'Report With Structured Details',
    description:
      'Submit lost or found reports with photographs, approximate timestamps, campus zone, and private ownership clues kept hidden from public search.',
  },
  {
    number: '02',
    title: 'Multi-Signal Weighted AI Matching',
    description:
      'Agent 1 extracts visual and semantic tags while Agent 2 scores every pair across image similarity, description semantics, category, location, timeline, and brand/color.',
  },
  {
    number: '03',
    title: 'Private Ownership Verification',
    description:
      'Agent 3 generates undisclosed verification questions from private finder notes. High-value or uncertain claims route automatically to human administrators.',
  },
  {
    number: '04',
    title: 'Coordinated Safe Desk Handover',
    description:
      'Once verified and approved, Agent 5 schedules pickup at a designated campus safety desk and records dual-party recovery confirmation.',
  },
];

const DEMO_TESTIMONIALS = [
  {
    quote:
      'Lost my leather wallet outside the Student Union before an afternoon lab. FindIt AI matched the found report in under twenty minutes and verified the metro pass inside without exposing any details publicly.',
    name: 'Alex Rivera',
    role: 'B.S. Computer Science Student',
    org: 'Excelsior Campus Demo',
  },
  {
    quote:
      'Our front-desk staff used to sort through unindexed binders. Having private verification questions plus mandatory admin approval for electronics cut disputed claims to zero.',
    name: 'Jordan Vance',
    role: 'Campus Safety Coordinator',
    org: 'Student Union Recovery Desk (Demo)',
  },
  {
    quote:
      'Turning in wireless earbuds takes sixty seconds, and I never have to share my personal phone number with strangers—coordination happens cleanly through the safety desk.',
    name: 'Maya Chen',
    role: 'Operations Volunteer',
    org: 'Science Library Commons (Demo)',
  },
];

const FAQS = [
  {
    q: 'Does a high AI match percentage prove ownership?',
    a: 'No. The weighted percentage is strictly a ranking signal to surface likely candidates. Ownership must always be confirmed through private verification questions and, for high-value items, administrator approval.',
  },
  {
    q: 'Are private clues or identity card numbers ever shown publicly?',
    a: 'Never. Private ownership clues, internal wallet contents, storage shelf locations, and full contact details are stripped by the backend before any public browse or match listing is returned.',
  },
  {
    q: 'How do the six AI agents coordinate a recovery?',
    a: 'Each responsibility is separated into deterministic stages: Report Analysis, Matching, Verification Q&A, Notification Dispatch, Recovery Coordination, and Admin Review flagging high-value or conflicting submissions.',
  },
  {
    q: 'Can administrators adjust matching weights for different venues?',
    a: 'Yes. Authorized coordinators can tune image, description, category, location, date/time, and brand/color weights in the Admin Console, and every adjustment is recorded in the audit log.',
  },
];

export function LandingPage({
  stats,
  recentRecoveries,
  weights,
  onNavigate,
}: LandingPageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const weightRows = [
    { label: 'Image Similarity', value: weights.imageWeight },
    { label: 'Description Semantics', value: weights.descriptionWeight },
    { label: 'Category Alignment', value: weights.categoryWeight },
    { label: 'Location Proximity', value: weights.locationWeight },
    { label: 'Date & Time Proximity', value: weights.datetimeWeight },
    { label: 'Brand & Color Match', value: weights.brandColorWeight },
  ];

  return (
    <main className="bg-slate-50">
      {/* 1. Hero Section */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-center"
            >
              <p className="text-xs font-medium tracking-wide text-blue-700 mb-3">
                Intelligent Campus &amp; Community Recovery
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-900 leading-[1.1] max-w-xl"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
              >
                Lost Something? Let AI Help You Find It.
              </h1>
              <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                FindIt AI pairs multimodal image and semantic text matching with private ownership verification and coordinated safety-desk handovers—so belongings return to their rightful owners without exposing personal data.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('report-lost')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  Report Lost Item
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('report-found')}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
                >
                  Report Found Item
                </button>
              </div>

              <p className="mt-5 text-xs text-slate-500">
                Multimodal matching · Private verification questions · Mandatory admin review for high-value items
              </p>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6"
            >
              <div className="h-full min-h-[280px] rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_findit_showcase_1796884733251.jpg"
                    alt="University student union welcome desk with organized lost and found recovery tray"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full min-h-[280px] bg-gradient-to-br from-slate-900 to-blue-900 flex items-center justify-center p-8 text-white">
                    <div className="max-w-sm text-center space-y-2">
                      <ShieldCheck className="w-10 h-10 mx-auto text-blue-300" aria-hidden="true" />
                      <p className="font-display font-semibold text-lg">Verified Recovery Desk</p>
                      <p className="text-sm text-slate-300">
                        Centralized intake, weighted AI ranking, and secure physical handover.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>

          {/* Full-width 4-column KPI Strip below Hero split */}
          <div className="mt-12 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <p className="text-xs font-medium text-slate-500">Active Lost Reports</p>
              <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {stats.totalLostReports}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Cataloged Found Items</p>
              <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {stats.totalFoundReports}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">AI Candidate Matches</p>
              <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-blue-700 tabular-nums">
                {stats.totalMatchesFound}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Verified Recoveries</p>
              <p className="mt-1 font-display text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                {stats.successfulRecoveries}
                <span className="ml-2 text-xs font-normal text-slate-500">
                  ({stats.avgMatchTimeMinutes}m avg match)
                </span>
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. How It Works */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-blue-700 mb-2">Deterministic Agentic Pipeline</p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            How FindIt AI recovers items safely
          </h2>
          <p className="mt-3 text-slate-600 text-base leading-relaxed">
            Every report moves through six specialized agents with strict privacy boundaries and human oversight for high-value belongings.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {WORKFLOW_STEPS.map((step) => (
            <div
              key={step.number}
              className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col justify-between"
            >
              <div>
                <span className="font-mono text-xs font-semibold text-blue-700 tabular-nums">
                  {step.number}.
                </span>
                <h3 className="mt-3 font-display text-base font-semibold text-slate-900">
                  {step.title}
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{step.description}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3. AI Matching Explanation */}
      <section className="bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5 space-y-5">
              <p className="text-xs font-medium text-blue-700">Transparent Scoring Architecture</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                Six weighted signals, zero blind auto-approvals
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Our weighted matching engine combines visual similarity, semantic embeddings, category affinity, campus zone proximity, temporal decay, and brand/color cues. The resulting percentage ranks candidates for review—it never replaces ownership proof.
              </p>
              <div className="space-y-3 pt-2">
                <div className="flex items-start gap-3">
                  <SearchCheck className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-sm text-slate-700">
                    Explains exact matching characteristics and conflicting differences for every pair.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <LockKeyhole className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-sm text-slate-700">
                    Generates private verification questions from hidden finder notes without revealing answers.
                  </p>
                </div>
                <div className="flex items-start gap-3">
                  <Layers className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-sm text-slate-700">
                    Weights are configurable live by administrators with automatic audit logging.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-slate-50 rounded-2xl border border-slate-200 p-6 sm:p-8">
              <div className="flex items-center justify-between pb-4 border-b border-slate-200">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Active Matching Weight Configuration
                </h3>
                <span className="font-mono text-xs text-slate-500 tabular-nums">Total: 100%</span>
              </div>
              <div className="mt-5 space-y-4">
                {weightRows.map((row) => (
                  <div key={row.label}>
                    <div className="flex items-center justify-between text-sm mb-1.5">
                      <span className="font-medium text-slate-700">{row.label}</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {row.value}%
                      </span>
                    </div>
                    <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-blue-700 rounded-full"
                        style={{ width: `${row.value}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <p className="mt-5 text-xs text-slate-500">
                Note: Match confidence indicates similarity ranking only and is never standalone proof of ownership.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Recent Recovered Items */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <p className="text-xs font-medium text-blue-700 mb-1">Verified Outcomes</p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Recent recovered items
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('browse')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap"
          >
            Browse all open reports
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {recentRecoveries.map((item) => (
            <article
              key={item.id}
              className="group bg-white rounded-xl border border-slate-200 overflow-hidden"
            >
              <ItemThumbnail
                src={item.imageUrl}
                alt={item.title}
                category={item.category as ItemCategory}
              />
              <div className="p-5">
                <h3 className="font-display font-semibold text-slate-900 text-base">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs text-slate-500">
                  <span>{item.category}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>Returned at {item.handoverLocation}</span>
                  {item.isDemo && (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>Demo Data</span>
                    </>
                  )}
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 5. Testimonials (Clearly Labeled Demo Content) */}
      <section className="bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
          <div className="flex flex-wrap items-baseline justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-medium text-blue-700 mb-1">Community Feedback</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                Designed for students and campus coordinators
              </h2>
            </div>
            <span className="text-xs text-slate-500">Clearly identified demo testimonials</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {DEMO_TESTIMONIALS.map((t) => (
              <blockquote
                key={t.name}
                className="bg-slate-50 rounded-xl border border-slate-200 p-6 flex flex-col justify-between"
              >
                <p className="text-sm text-slate-700 leading-relaxed">“{t.quote}”</p>
                <footer className="mt-5 pt-4 border-t border-slate-200">
                  <p className="text-sm font-semibold text-slate-900">{t.name}</p>
                  <p className="text-xs text-slate-500">
                    {t.role} · {t.org}
                  </p>
                </footer>
              </blockquote>
            ))}
          </div>
        </div>
      </section>

      {/* 6. FAQ */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 py-16 lg:py-20">
        <div className="text-center mb-10">
          <p className="text-xs font-medium text-blue-700 mb-2">Security &amp; Workflow</p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Frequently asked questions
          </h2>
        </div>

        <div className="divide-y divide-slate-200 bg-white rounded-xl border border-slate-200">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                >
                  <span className="text-sm sm:text-base font-semibold text-slate-900">{item.q}</span>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                  )}
                </button>
                {isOpen && (
                  <div className="px-6 pb-5 text-sm text-slate-600 leading-relaxed">{item.a}</div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-slate-900 text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <p className="font-display text-base font-bold text-white">FindIt AI</p>
            <p className="mt-1 text-xs text-slate-400">
              Intelligent Lost &amp; Found Platform · Privacy-first ownership verification and desk handover.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <button
              type="button"
              onClick={() => onNavigate('browse')}
              className="hover:text-white transition-colors"
            >
              Browse Catalog
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report-lost')}
              className="hover:text-white transition-colors"
            >
              Report Lost
            </button>
            <button
              type="button"
              onClick={() => onNavigate('report-found')}
              className="hover:text-white transition-colors"
            >
              Report Found
            </button>
            <a
              href="https://github.com"
              target="_blank"
              rel="noreferrer"
              className="hover:text-white transition-colors"
            >
              GitHub Repository
            </a>
          </div>
        </div>
      </footer>
    </main>
  );
}
