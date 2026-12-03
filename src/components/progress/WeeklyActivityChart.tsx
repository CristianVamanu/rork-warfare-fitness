'use client';

/** Minutes trained on each day of this week, as glowing bars. */
export default function WeeklyActivityChart({ data }: { data: { date: string; minutes: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.minutes));
  return (
    <div className="flex items-end gap-2 h-[130px]" role="img" aria-label={`Minutes trained this week: ${data.map((d) => `${d.date} ${d.minutes}`).join(', ')}`}>
      {data.map((d) => (
        <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full gap-1">
          <span className="text-[10px] font-bold text-white tabular-nums">{d.minutes > 0 ? d.minutes : ''}</span>
          <div className="w-full max-w-[26px] rounded-t-md transition-[height] duration-700"
            style={{ height: `${Math.max(d.minutes > 0 ? 6 : 2, (d.minutes / max) * 82)}%`, background: d.minutes > 0 ? 'linear-gradient(180deg, var(--accent), rgb(var(--accent-rgb) / 0.35))' : 'var(--progress-track)', boxShadow: d.minutes > 0 ? '0 0 10px rgb(var(--accent-rgb) / 0.5)' : undefined }} />
          <span className="text-[10px] text-text-tertiary">{d.date}</span>
        </div>
      ))}
    </div>
  );
}
