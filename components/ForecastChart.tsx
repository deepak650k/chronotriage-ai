// components/ForecastChart.tsx – CSS/SVG 4-week bar chart vs dashed capacity line + accessible table

import { AlertTriangle } from "lucide-react";
import type { WeekForecast } from "@/lib/forecast";
import { formatDate } from "@/lib/utils";

interface Props {
  weeks: WeekForecast[];
}

export default function ForecastChart({ weeks }: Props) {
  const capacities = weeks.map((w) => w.capacity);
  const hasMixedCapacities = new Set(capacities).size > 1;
  const capacity = weeks[0]?.capacity ?? 20;
  const maxHours = Math.max(
    ...weeks.map((w) => Math.max(w.capacity * 1.3, w.hours * 1.15)),
    10
  );
  const capacityLinePct = Math.min((capacity / maxHours) * 100, 100);

  return (
    <div className="space-y-6">
      {/* Visual CSS Bar Chart */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center justify-between text-xs text-[var(--muted)]">
          <span>Planned hours per week</span>
          <span className="flex items-center gap-2">
            <span className="inline-block w-4 border-t-2 border-dashed border-[var(--text)]" />
            {hasMixedCapacities
              ? "Per-week capacity target"
              : `Weekly capacity (${capacity} h)`}
          </span>
        </div>

        <div
          role="img"
          aria-label="4-week workload bar chart comparing planned hours to weekly capacity"
        >
          {/* Plot area: bars and capacity line share the exact same 0..maxHours coordinate box */}
          <div className="relative h-48 flex items-end justify-around gap-3 border-b border-[var(--border)]">
            {!hasMixedCapacities && (
              <div
                className="absolute left-0 right-0 border-t-2 border-dashed border-[var(--text)]/50 pointer-events-none z-10"
                style={{ bottom: `${capacityLinePct}%` }}
              >
                <span className="text-[10px] font-medium bg-[var(--surface)] px-1 text-[var(--muted)] -top-4 relative">
                  {capacity}h cap
                </span>
              </div>
            )}

            {weeks.map((w) => {
              const heightPct = Math.min((w.hours / maxHours) * 100, 100);
              const barCapPct = Math.min((w.capacity / maxHours) * 100, 100);
              return (
                <div
                  key={w.weekStart}
                  className="relative flex-1 flex flex-col items-center justify-end h-full"
                >
                  {hasMixedCapacities && (
                    <div
                      className="absolute left-1 right-1 border-t-2 border-dashed border-[var(--text)]/55 pointer-events-none z-10"
                      style={{ bottom: `${barCapPct}%` }}
                      title={`Capacity: ${w.capacity}h`}
                    >
                      <span className="text-[10px] font-medium bg-[var(--surface)] px-1 text-[var(--muted)] -top-4 relative">
                        {w.capacity}h cap
                      </span>
                    </div>
                  )}
                  <div className="flex items-center gap-1 text-xs font-semibold text-[var(--text)] mb-1">
                    {w.crunch && (
                      <AlertTriangle
                        size={13}
                        className="text-[var(--must)] shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {w.hours}h
                      {hasMixedCapacities ? ` / ${w.capacity}h` : ""}
                    </span>
                  </div>
                  <div
                    className={`w-full max-w-[64px] rounded-t-lg transition-all duration-300 ${
                      w.crunch ? "bg-[var(--must)]" : "bg-[var(--primary)]"
                    }`}
                    style={{
                      height: `${Math.max(heightPct, w.hours > 0 ? 4 : 1)}%`,
                    }}
                  />
                </div>
              );
            })}
          </div>

          {/* X-axis week labels */}
          <div className="flex justify-around gap-3 pt-2">
            {weeks.map((w, idx) => (
              <span
                key={w.weekStart}
                className="flex-1 text-xs text-[var(--muted)] text-center"
              >
                W{idx + 1} · {formatDate(w.weekStart).slice(0, 6)}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Accessible table alternative */}
      <div className="card overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <caption className="sr-only">
            4-week workload forecast table
          </caption>
          <thead>
            <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--muted)]">
              <th className="p-3 font-semibold">Week starting</th>
              <th className="p-3 font-semibold">Planned hours</th>
              <th className="p-3 font-semibold">Capacity</th>
              <th className="p-3 font-semibold">Load</th>
              <th className="p-3 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {weeks.map((w, idx) => (
              <tr key={w.weekStart}>
                <td className="p-3 font-medium text-[var(--text)]">
                  Week {idx + 1} ({formatDate(w.weekStart)})
                </td>
                <td className="p-3 text-[var(--muted)]">{w.hours} h</td>
                <td className="p-3 text-[var(--muted)]">{w.capacity} h</td>
                <td className="p-3 text-[var(--muted)]">
                  {Math.round(w.loadRatio * 100)}%
                </td>
                <td className="p-3">
                  {w.crunch ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--must)]">
                      <AlertTriangle size={13} aria-hidden="true" />
                      Crunch week
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-[var(--skip)]">
                      Manageable
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
