// app/how-to-use/page.tsx – Step-by-step student user guide for ChronoTriage AI

import Link from "next/link";
import {
  UserCheck,
  SlidersHorizontal,
  PlusCircle,
  Flame,
  Clock,
  Leaf,
  CalendarDays,
  TrendingUp,
  MessageSquare,
  MailCheck,
  Download,
  ArrowRight,
  BookOpen,
} from "lucide-react";

const STEPS = [
  {
    num: "01",
    title: "Create your study profile (or start as guest)",
    icon: UserCheck,
    href: "/login",
    cta: "Go to Sign in / Register",
    summary:
      "Sign up in 10 seconds to keep your deadlines in an isolated browser workspace, or jump straight in as a guest.",
    bullets: [
      "Enter your first name, optional Date of Birth & Gender, email, and a strong password (8+ chars with uppercase, lowercase, number, and symbol), then verify your 6-digit email OTP.",
      "Each account has its own private storage slot — multiple students using the same browser cannot see each other's tasks.",
      "Forgot your password? Click 'Forgot password?' on Sign In, verify the 6-digit email OTP, and set a new password.",
    ],
  },
  {
    num: "02",
    title: "Set your realistic weekly & daily capacity",
    icon: SlidersHorizontal,
    href: "/app/settings",
    cta: "Adjust Capacity in Settings",
    summary:
      "Tell ChronoTriage how many hours you can actually study each week so it knows when your schedule is overloaded.",
    bullets: [
      "Weekly capacity hours (1–80, default 20h): powers your Dashboard Load Meter and decides when 'Safe to Skip' activates.",
      "Daily study hours (0.5–16, default 3h): controls Calendar workload shading and Forecast start-early recommendations.",
      "Switch Light, Dark, or System study theme anytime from Settings or the moon/sun icon in the top bar.",
    ],
  },
  {
    num: "03",
    title: "Add deadlines & priority weights",
    icon: PlusCircle,
    href: "/app/tasks",
    cta: "Open Task Manager",
    summary:
      "Click '+ Add task' in the top bar (or try 'Load demo data' in Settings first to explore sample student deadlines).",
    bullets: [
      "Pick a quick template (Assignment, Exam / Quiz, Lab Report, Reading, Club / Extra), fill in Title, Course tag, Due date, and Hours.",
      "Choose Low, Medium, High, or Critical priority (or fine-tune 1–10) and see your suggested bucket before saving — or use 'Save & add another' to enter a full week quickly.",
      "Every task title and note is automatically sanitized to keep your workspace clean and safe.",
    ],
  },
  {
    num: "04",
    title: "Follow your 3 priority buckets on the Dashboard",
    icon: Flame,
    href: "/app",
    cta: "Open Dashboard",
    summary:
      "ChronoTriage scores every open task deterministically using urgency, importance, and estimated effort — and explains why.",
    bullets: [
      "Must Do (Red): Tasks due within 1 day with high importance (≥5), or any deadline with priority score ≥ 20.",
      "Schedule Later (Amber): Important upcoming work that fits in your capacity — start soon, not necessarily tonight.",
      "Safe to Skip (Green): Only suggested when ALL 4 hold: score < 8, importance ≤ 3, nothing depends on it, and your week exceeds capacity. You can override any bucket anytime.",
    ],
  },
  {
    num: "05",
    title: "Spot crunch weeks & ask ChronoBot",
    icon: CalendarDays,
    href: "/app/forecast",
    cta: "View 4-Week Forecast",
    summary:
      "Look beyond today using the workload-tinted Calendar, 4-Week Crunch Forecast, ChronoBot chat, and spoken briefing.",
    bullets: [
      "Calendar (/app/calendar): Each date is tinted by total study effort; click any day to inspect or manage tasks due then.",
      "Forecast (/app/forecast): Flags upcoming weeks above 100% capacity or 3+ important deadlines clustered within 3 days, with suggested 'Start by' dates.",
      "ChronoBot & Voice Briefing: Click 'Ask ChronoBot' bottom-right to ask about your board or test what-if tasks, or play the spoken daily briefing on the Dashboard.",
    ],
  },
  {
    num: "06",
    title: "Verify your email for daily plan reminders",
    icon: MailCheck,
    href: "/app/settings#reminder-email",
    cta: "Verify Email in Settings",
    summary:
      "Confirm email ownership once via a 6-digit OTP so reminders are only ever sent to verified addresses.",
    bullets: [
      "Open Settings → Reminder email, type your email, and click 'Send verification code'.",
      "Check your inbox for the 6-digit confirmation code from chronotriage.ai@gmail.com (valid for 10 minutes) and click 'Confirm'.",
      "Once the green 'Email verified' badge appears, click 'Email me today's plan' on the Dashboard anytime to receive a clean Must Do & Safe to Skip summary.",
    ],
  },
] as const;

export default function HowToUsePage() {
  return (
    <div className="max-w-[920px] mx-auto px-4 md:px-6 lg:px-8 py-8 md:py-12 space-y-10 pb-24 sm:pb-12">
      {/* Header */}
      <div className="space-y-4 pb-6 border-b border-[var(--border)]">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--primary)]/10 text-[var(--primary)] border border-[var(--primary)]/20">
          <BookOpen size={14} aria-hidden="true" />
          Step-by-step student guide
        </span>
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="space-y-2">
            <h1 className="text-[28px] leading-[34px] md:text-[34px] md:leading-[40px] font-bold text-[var(--text)]">
              How to Use ChronoTriage AI
            </h1>
            <p className="text-sm md:text-base text-[var(--muted)] max-w-2xl">
              From adding your first assignment to spotting crunch weeks and verifying email reminders — everything takes under 2 minutes.
            </p>
          </div>
          <Link href="/app" className="btn-primary gap-2 whitespace-nowrap self-start sm:self-auto">
            Open planner
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Category visual legend */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3" aria-label="Priority bucket summary">
        <div className="card p-4 border-l-4 border-l-[var(--must)] space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-[var(--must)]">
            <Flame size={14} aria-hidden="true" />
            Must Do
          </div>
          <p className="text-xs text-[var(--muted)]">
            Urgent + high importance, or score ≥ 20. Tackle these first today.
          </p>
        </div>
        <div className="card p-4 border-l-4 border-l-[var(--later)] space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-[var(--later)]">
            <Clock size={14} aria-hidden="true" />
            Schedule Later
          </div>
          <p className="text-xs text-[var(--muted)]">
            Medium priority work that fits comfortably in your weekly study limit.
          </p>
        </div>
        <div className="card p-4 border-l-4 border-l-[var(--skip)] space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase text-[var(--skip)]">
            <Leaf size={14} aria-hidden="true" />
            Safe to Skip
          </div>
          <p className="text-xs text-[var(--muted)]">
            Low impact, no dependents, shown only when your week is over capacity.
          </p>
        </div>
      </section>

      {/* Numbered 6-Step Guide */}
      <section className="space-y-5" aria-label="Step by step workflow">
        {STEPS.map((step) => {
          const Icon = step.icon;
          return (
            <article key={step.num} className="card p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-xl bg-[var(--primary)]/10 text-[var(--primary)] font-heading font-bold text-sm flex items-center justify-center shrink-0">
                    {step.num}
                  </span>
                  <div>
                    <h2 className="text-lg font-bold text-[var(--text)] flex items-center gap-2">
                      <Icon size={18} className="text-[var(--primary)] shrink-0" aria-hidden="true" />
                      <span>{step.title}</span>
                    </h2>
                    <p className="text-sm text-[var(--muted)] mt-0.5">{step.summary}</p>
                  </div>
                </div>
                <Link
                  href={step.href}
                  className="btn-secondary text-xs min-h-[38px] px-3 whitespace-nowrap self-start sm:self-center gap-1.5"
                >
                  {step.cta}
                  <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>

              <ul className="list-disc pl-6 space-y-1.5 text-sm text-[var(--text)]/90">
                {step.bullets.map((b) => (
                  <li key={b} className="leading-relaxed">
                    {b}
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </section>

      {/* Quick Tips / Data Portability */}
      <section className="card p-6 bg-[var(--primary)]/5 border-[var(--primary)]/25 space-y-4">
        <h2 className="text-lg font-bold text-[var(--text)] flex items-center gap-2">
          <TrendingUp size={18} className="text-[var(--primary)]" aria-hidden="true" />
          Good-to-know tips
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-[var(--muted)]">
          <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1">
            <p className="font-semibold text-[var(--text)] flex items-center gap-1.5">
              <Download size={15} className="text-[var(--primary)]" aria-hidden="true" />
              Back up before switching devices
            </p>
            <p className="text-xs leading-relaxed">
              Your tasks stay privately inside this browser&apos;s storage. Use{" "}
              <Link href="/app/settings" className="text-[var(--primary)] hover:underline">
                Settings → Export JSON
              </Link>{" "}
              to download a backup file anytime.
            </p>
          </div>
          <div className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--border)] space-y-1">
            <p className="font-semibold text-[var(--text)] flex items-center gap-1.5">
              <MessageSquare size={15} className="text-[var(--primary)]" aria-hidden="true" />
              Test what-if scenarios with ChronoBot
            </p>
            <p className="text-xs leading-relaxed">
              Not sure if adding a new project will push you into crunch? Ask ChronoBot on any page, or read the full formula on the{" "}
              <Link href="/about" className="text-[var(--primary)] hover:underline">
                About &amp; Scoring Rules
              </Link>{" "}
              page.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
