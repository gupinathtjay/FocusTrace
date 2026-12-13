import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Info, Filter } from 'lucide-react';
import { ChartCanvas } from '../components/common/ChartCanvas';
import { EmptyState, KpiCard, Panel, SectionSkeleton } from '../components/common/States';
import { apiRequest } from '../services/api';
import type { ConfidenceLevel, InterventionAnalyticsPayload } from '../types/focustrace';

function formatRate(val: number | null): string {
  return val === null ? 'Insufficient data' : `${val}%`;
}

function formatDuration(sec: number | null): string {
  if (sec === null) return 'Insufficient data';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

function confidenceText(conf: ConfidenceLevel, sampleSize: number): string {
  return `${conf.toLowerCase()} confidence · n=${sampleSize}`;
}

export function InterventionAnalyticsPage({
  refreshSignal,
}: {
  refreshSignal: number;
}) {
  const [range, setRange] = useState<'today' | '7d' | '30d' | '90d' | 'custom'>('30d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [appName, setAppName] = useState('ALL');
  const [quoteCategory, setQuoteCategory] = useState('ALL');
  const [strictnessLevel, setStrictnessLevel] = useState<string>('ALL');
  const [deviceId, setDeviceId] = useState('ALL');

  const [data, setData] = useState<InterventionAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [recomputing, setRecomputing] = useState(false);

  const loadAnalytics = useCallback(async () => {
    const params = new URLSearchParams();
    params.set('range', range);
    if (range === 'custom' && startDate) params.set('startDate', startDate);
    if (range === 'custom' && endDate) params.set('endDate', endDate);
    if (appName !== 'ALL') params.set('appName', appName);
    if (quoteCategory !== 'ALL') params.set('quoteCategory', quoteCategory);
    if (strictnessLevel !== 'ALL') params.set('strictnessLevel', strictnessLevel);
    if (deviceId !== 'ALL') params.set('deviceId', deviceId);

    setLoading(true);
    try {
      const res = await apiRequest<InterventionAnalyticsPayload>(
        `/api/analytics/interventions?${params.toString()}`
      );
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [range, startDate, endDate, appName, quoteCategory, strictnessLevel, deviceId]);

  useEffect(() => {
    loadAnalytics().catch(() => setLoading(false));
  }, [loadAnalytics, refreshSignal]);

  const handleRecompute = async () => {
    setRecomputing(true);
    try {
      await apiRequest('/api/analytics/interventions/recompute', { method: 'POST' });
      await loadAnalytics();
    } finally {
      setRecomputing(false);
    }
  };

  // Chart 1: Intervention Effectiveness Over Time (Line)
  const effectivenessTrendChart = useMemo(() => {
    const series = data?.trends.daily ?? [];
    return {
      labels: series.map((d) => d.dateKey.slice(5)),
      datasets: [
        {
          label: 'Response Rate (%)',
          data: series.map((d) => d.responseRate ?? 0),
          borderColor: '#3B82F6',
          backgroundColor: 'rgba(59, 130, 246, 0.14)',
          tension: 0.25,
          fill: false,
        },
        {
          label: 'Focus Conversion (%)',
          data: series.map((d) => d.focusConversionRate ?? 0),
          borderColor: '#10B981',
          backgroundColor: 'rgba(16, 185, 129, 0.15)',
          tension: 0.25,
          fill: true,
        },
        {
          label: 'Task Completion (%)',
          data: series.map((d) => d.taskCompletionRate ?? 0),
          borderColor: '#8B5CF6',
          backgroundColor: 'rgba(139, 92, 246, 0.12)',
          tension: 0.25,
          fill: false,
        },
      ],
    };
  }, [data]);

  // Chart 2: Success Rate by Strictness Level (Bar)
  const levelBarChart = useMemo(() => {
    const lvls = data?.strategies.levels ?? [];
    return {
      labels: lvls.map((l) => `${l.label} (n=${l.interventionsCount})`),
      datasets: [
        {
          label: 'Positive Response / Focus (%)',
          data: lvls.map((l) => l.successRate ?? 0),
          backgroundColor: '#10B981',
        },
        {
          label: 'Dismissal Rate (%)',
          data: lvls.map((l) => l.dismissalRate ?? 0),
          backgroundColor: '#F59E0B',
        },
      ],
    };
  }, [data]);

  // Chart 3: Motivational Quotation Category Performance (Bar)
  const quoteCategoryChart = useMemo(() => {
    const cats = data?.quotations.byCategory ?? [];
    return {
      labels: cats.map((c) => `${c.categorySlug.replace(/_/g, ' ')} (n=${c.displaysCount})`),
      datasets: [
        {
          label: 'Focus Conversion (%)',
          data: cats.map((c) => c.focusConversionRate ?? 0),
          backgroundColor: '#3B82F6',
        },
        {
          label: 'Effectiveness Rate (%)',
          data: cats.map((c) => c.effectivenessRate ?? 0),
          backgroundColor: '#10B981',
        },
      ],
    };
  }, [data]);

  // Chart 5: Intervention Outcome Distribution (Pie)
  const outcomePieChart = useMemo(() => {
    const dist = (data?.overview.outcomeDistribution ?? []).filter((o) => o.count > 0);
    const colors: Record<string, string> = {
      SUCCESSFUL_INTERVENTION: '#10B981',
      TASK_COMPLETION: '#3B82F6',
      PARTIAL_SUCCESS: '#06B6D4',
      SNOOZED: '#F59E0B',
      DISMISSED: '#64748B',
      CONTINUED_DISTRACTION: '#EF4444',
      EXPIRED: '#475569',
      INCONCLUSIVE: '#334155',
    };
    return {
      labels: dist.map((d) => `${d.category.replace(/_/g, ' ')} (${d.count})`),
      datasets: [
        {
          data: dist.map((d) => d.count),
          backgroundColor: dist.map((d) => colors[d.category] || '#6B7280'),
          borderColor: '#111827',
          borderWidth: 2,
        },
      ],
    };
  }, [data]);

  // Chart 6: Average Return-to-Focus Time Trend (Line)
  const returnTimeLineChart = useMemo(() => {
    const series = data?.trends.daily ?? [];
    return {
      labels: series.map((d) => d.dateKey.slice(5)),
      datasets: [
        {
          label: 'Avg Return-to-Focus (sec)',
          data: series.map((d) => d.avgReturnToFocusSec ?? 0),
          borderColor: '#F59E0B',
          backgroundColor: 'rgba(245, 158, 11, 0.14)',
          tension: 0.25,
          fill: true,
        },
      ],
    };
  }, [data]);

  // Chart 7: A* Recommended Task Completion Rate (Bar)
  const astarTaskChart = useMemo(() => {
    const rows = data?.astarEffectiveness.taskBreakdown ?? [];
    return {
      labels: rows.map((r) => (r.title.length > 22 ? `${r.title.slice(0, 22)}...` : r.title)),
      datasets: [
        {
          label: 'Interventions Showing Task',
          data: rows.map((r) => r.attempts),
          backgroundColor: '#3B82F6',
        },
        {
          label: 'Completed After Intervention',
          data: rows.map((r) => r.completed),
          backgroundColor: '#10B981',
        },
      ],
    };
  }, [data]);

  // Chart 8: AO* Strategy Outcome Comparison (Bar)
  const aostarStrategyChart = useMemo(() => {
    const strats = data?.strategies.aostarStrategies ?? [];
    return {
      labels: strats.map((s) => `${s.strategyName} (n=${s.interventionsCount})`),
      datasets: [
        {
          label: 'Success Rate (%)',
          data: strats.map((s) => s.successRate ?? 0),
          backgroundColor: '#8B5CF6',
        },
        {
          label: 'Focus Conversion (%)',
          data: strats.map((s) => s.focusConversionRate ?? 0),
          backgroundColor: '#10B981',
        },
      ],
    };
  }, [data]);

  if (loading && !data) {
    return <SectionSkeleton rows={6} />;
  }

  const heatmapMax = Math.max(
    1,
    ...(data?.timeframes.distractionHeatmap ?? []).flatMap((row) => [
      row.morning,
      row.afternoon,
      row.evening,
      row.night,
      row.late_night,
    ])
  );

  return (
    <div className="space-y-6">
      {/* Header + Methodology Notice */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Intervention Effectiveness Analytics
          </h2>
          <p className="text-xs text-[#9CA3AF]">
            Measured outcomes over your {data?.settings.observationWindowMin ?? 30}-minute observation window · Period: {data?.filtersApplied.periodLabel}
          </p>
        </div>
        <button
          type="button"
          onClick={handleRecompute}
          disabled={recomputing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#111827] px-3.5 py-2 text-xs font-medium text-white hover:border-slate-600 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${recomputing ? 'animate-spin' : ''}`} />
          <span>{recomputing ? 'Recomputing...' : 'Recompute & Sync Feedback'}</span>
        </button>
      </div>

      {/* Section 9 & 19.10: Filtering Controls (9 Filters) */}
      <Panel
        title="Analytical Filters"
        subtitle="Slice historical intervention effectiveness by timeframe, target app, quotation category, intensity, or device"
        action={<Filter className="h-4 w-4 text-[#9CA3AF]" />}
      >
        <div className="flex flex-wrap gap-2 mb-4">
          {(
            [
              ['today', 'Today'],
              ['7d', 'Last 7 Days'],
              ['30d', 'Last 30 Days'],
              ['90d', 'Last 90 Days'],
              ['custom', 'Custom Range'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setRange(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                range === key
                  ? 'bg-[#3B82F6] text-white'
                  : 'border border-slate-700 text-[#9CA3AF] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {range === 'custom' && (
            <>
              <div>
                <label htmlFor="flt-start" className="block text-xs text-[#9CA3AF] mb-1">
                  Start Date
                </label>
                <input
                  id="flt-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-1.5 font-mono text-xs text-white"
                />
              </div>
              <div>
                <label htmlFor="flt-end" className="block text-xs text-[#9CA3AF] mb-1">
                  End Date
                </label>
                <input
                  id="flt-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-1.5 font-mono text-xs text-white"
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="flt-app" className="block text-xs text-[#9CA3AF] mb-1">
              Application / Site
            </label>
            <select
              id="flt-app"
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-1.5 text-xs text-white"
            >
              <option value="ALL">All Applications</option>
              {(data?.filterOptions.apps ?? []).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="flt-qcat" className="block text-xs text-[#9CA3AF] mb-1">
              Quotation Category
            </label>
            <select
              id="flt-qcat"
              value={quoteCategory}
              onChange={(e) => setQuoteCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-1.5 text-xs text-white"
            >
              <option value="ALL">All Quote Categories</option>
              {(data?.filterOptions.quoteCategories ?? []).map((c) => (
                <option key={c} value={c}>
                  {c.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="flt-lvl" className="block text-xs text-[#9CA3AF] mb-1">
              Intervention Intensity
            </label>
            <select
              id="flt-lvl"
              value={strictnessLevel}
              onChange={(e) => setStrictnessLevel(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-1.5 text-xs text-white"
            >
              <option value="ALL">All Levels (1–4)</option>
              <option value="1">Level 1 — Gentle</option>
              <option value="2">Level 2 — Moderate</option>
              <option value="3">Level 3 — Strict</option>
              <option value="4">Level 4 — Deep Focus</option>
            </select>
          </div>

          <div>
            <label htmlFor="flt-dev" className="block text-xs text-[#9CA3AF] mb-1">
              Device Source
            </label>
            <select
              id="flt-dev"
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#080B12] px-3 py-1.5 text-xs text-white"
            >
              <option value="ALL">All Devices</option>
              {(data?.filterOptions.devices ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Panel>

      {/* Section 1: Overview Metrics Summary (7 KPI cards with sample size + confidence) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          label="Total Interventions"
          value={data?.overview.totalInterventions ?? 0}
          subtext={`Valid: ${data?.overview.totalValidInterventions ?? 0} · Eligible: ${data?.overview.eligibleInterventions ?? 0}`}
        />
        <KpiCard
          label="Response Rate"
          value={formatRate(data?.overview.responseRate ?? null)}
          accent="blue"
          subtext={confidenceText(data?.overview.confidence ?? 'INSUFFICIENT', data?.overview.totalValidInterventions ?? 0)}
        />
        <KpiCard
          label="Focus Conversion"
          value={formatRate(data?.overview.focusConversionRate ?? null)}
          accent="emerald"
          subtext={`${data?.overview.focusConversions ?? 0} sessions · n=${data?.overview.eligibleInterventions ?? 0}`}
        />
        <KpiCard
          label="Task Completion Conv."
          value={formatRate(data?.overview.taskCompletionRate ?? null)}
          accent="purple"
          subtext={`${data?.overview.taskCompletions ?? 0} completed · n=${data?.overview.eligibleInterventions ?? 0}`}
        />
        <KpiCard
          label="Dismissal Rate"
          value={formatRate(data?.overview.dismissalRate ?? null)}
          accent="amber"
          subtext={`${data?.overview.dismissals ?? 0} dismissed · ${data?.overview.totalValidInterventions ?? 0} valid`}
        />
        <KpiCard
          label="Continued Distraction"
          value={formatRate(data?.overview.distractionContinueRate ?? null)}
          accent="amber"
          subtext={`${data?.overview.continuedDistractions ?? 0} continued · n=${data?.overview.eligibleInterventions ?? 0}`}
        />
        <KpiCard
          label="Avg Return-to-Focus"
          value={formatDuration(data?.overview.avgReturnToFocusSec ?? null)}
          accent="emerald"
          subtext={`Measured across ${data?.overview.measuredReturnsCount ?? 0} returns`}
        />
        <div className="rounded-xl border border-slate-800/90 bg-[#111827] p-4 flex flex-col justify-between">
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#3B82F6]">
            <Info className="h-3.5 w-3.5 shrink-0" />
            <span>Statistical Integrity</span>
          </div>
          <p className="mt-2 text-xs text-[#9CA3AF] leading-relaxed">
            {data?.methodologyNote}
          </p>
        </div>
      </div>

      {/* Section 2: Personalized Insights */}
      <Panel
        title="Personalized Evidence-Based Insights"
        subtitle="Generated strictly from observed sample counts and timeframe comparisons (never assumptions)"
      >
        <div className={(data?.insights.length ?? 0) <= 1 ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 md:grid-cols-2 gap-3'}>
          {(data?.insights ?? []).map((ins) => (
            <div
              key={ins.insightKey}
              className="rounded-lg border border-slate-800 bg-[#0B0F19] p-3.5 flex flex-col justify-between gap-2"
            >
              <p className="text-sm text-[#F9FAFB] leading-relaxed">{ins.message}</p>
              <div className="flex items-center justify-between text-xs font-mono text-[#9CA3AF]">
                <span>{ins.category}</span>
                <span>
                  n={ins.sampleSize} · {ins.confidence} · {ins.periodLabel}
                </span>
              </div>
            </div>
          ))}
        </div>
      </Panel>

      {/* Section 3 & 8: Effectiveness Over Time (Line) + Outcome Distribution (Pie) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8">
          <Panel
            title="Intervention Effectiveness Over Time"
            subtitle="Daily response, focus conversion, and task completion conversion rates"
          >
            {(data?.trends.daily.length ?? 0) === 0 ? (
              <EmptyState
                title="No daily intervention data in selected filter window"
                description="Trigger and respond to interventions to populate time-series effectiveness charts."
              />
            ) : (
              <ChartCanvas
                type="line"
                data={effectivenessTrendChart}
                height={240}
                ariaLabel="Intervention effectiveness over time line chart"
              />
            )}
          </Panel>
        </div>
        <div className="lg:col-span-4">
          <Panel
            title="Outcome Distribution (8 Categories)"
            subtitle={`n=${data?.overview.totalInterventions ?? 0} total events`}
          >
            {(data?.overview.totalInterventions ?? 0) === 0 ? (
              <EmptyState
                title="No outcome records yet"
                description="Outcome categories populate as FocusTrace observes responses."
              />
            ) : (
              <ChartCanvas
                type="pie"
                data={outcomePieChart}
                height={240}
                ariaLabel="Intervention outcome distribution pie chart"
              />
            )}
          </Panel>
        </div>
      </div>

      {/* Section 4 & 5: Best/Least Effective Quotations & Category Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6">
          <Panel
            title="Motivational Quotation Category Performance"
            subtitle={`Minimum ranking threshold: n>=${data?.quotations.minSampleThreshold ?? 3} displays per quote`}
          >
            {(data?.quotations.byCategory.length ?? 0) === 0 ? (
              <EmptyState
                title="No quotation display data yet"
                description="Contextual quotations will appear here as interventions occur."
              />
            ) : (
              <ChartCanvas
                type="bar"
                data={quoteCategoryChart}
                height={230}
                ariaLabel="Quotation category performance bar chart"
              />
            )}
          </Panel>
        </div>

        <div className="lg:col-span-6">
          <Panel
            title="Top & Low Performing Quotations (Confidence-Filtered)"
            subtitle={`Only quotations shown at least ${data?.quotations.minSampleThreshold ?? 3} times are ranked`}
          >
            {(data?.quotations.topEffective.length ?? 0) === 0 ? (
              <EmptyState
                title="Not enough quotation samples to rank yet"
                description={`At least ${data?.quotations.minSampleThreshold ?? 3} displays per quotation are required before ranking to prevent single-interaction luck.`}
              />
            ) : (
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-medium text-[#10B981] mb-2">Highest Effectiveness</div>
                  <ul className="space-y-2">
                    {data!.quotations.topEffective.map((q) => (
                      <li
                        key={q.quoteId}
                        className="rounded-lg border border-slate-800 bg-[#0B0F19] p-2.5 text-xs"
                      >
                        <div className="text-[#F9FAFB]">“{q.quoteText}”</div>
                        <div className="mt-1 font-mono text-[#9CA3AF] flex flex-wrap gap-3">
                          <span>{q.categorySlug.replace(/_/g, ' ')}</span>
                          <span className="text-[#10B981]">{formatRate(q.effectivenessRate)}</span>
                          <span>n={q.displaysCount} ({q.confidenceLevel})</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>

                {data!.quotations.leastEffective.length > 0 && (
                  <div>
                    <div className="text-xs font-medium text-[#F59E0B] mb-2">Lowest Effectiveness (Needs Rotation)</div>
                    <ul className="space-y-2">
                      {data!.quotations.leastEffective.slice(0, 3).map((q) => (
                        <li
                          key={q.quoteId}
                          className="rounded-lg border border-slate-800 bg-[#0B0F19] p-2.5 text-xs"
                        >
                          <div className="text-[#E5E7EB]">“{q.quoteText}”</div>
                          <div className="mt-1 font-mono text-[#9CA3AF] flex flex-wrap gap-3">
                            <span>{q.categorySlug.replace(/_/g, ' ')}</span>
                            <span className="text-[#F59E0B]">{formatRate(q.effectivenessRate)}</span>
                            <span>Dismissed: {q.dismissalsCount} · n={q.displaysCount}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </Panel>
        </div>
      </div>

      {/* Section 6 & Chart 4: Time-of-Day Effectiveness + 7x5 Distraction Heatmap */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7">
          <Panel
            title="Time-of-Day Effectiveness Breakdown"
            subtitle="Local timezone behavior across morning, afternoon, evening, night, and late-night periods"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[#9CA3AF]">
                    <th className="py-2 pr-3">Period</th>
                    <th className="py-2 px-2 font-mono">Events</th>
                    <th className="py-2 px-2 font-mono">Success</th>
                    <th className="py-2 px-2 font-mono">Focus Conv.</th>
                    <th className="py-2 px-2 font-mono">Dismissal</th>
                    <th className="py-2 pl-2 font-mono">Avg Return</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {(data?.timeframes.periods ?? []).map((p) => (
                    <tr key={p.period}>
                      <td className="py-2 pr-3 font-medium text-white capitalize">
                        {p.period.replace('_', ' ')}
                      </td>
                      <td className="py-2 px-2 font-mono text-[#D1D5DB]">{p.totalInterventions}</td>
                      <td className="py-2 px-2 font-mono text-[#10B981]">{formatRate(p.successRate)}</td>
                      <td className="py-2 px-2 font-mono text-[#3B82F6]">{formatRate(p.focusConversionRate)}</td>
                      <td className="py-2 px-2 font-mono text-[#F59E0B]">{formatRate(p.dismissalRate)}</td>
                      <td className="py-2 pl-2 font-mono text-[#D1D5DB]">{formatDuration(p.avgReturnToFocusSec)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono text-[#9CA3AF] border-t border-slate-800 pt-3">
              <div>Most successful: {data?.timeframes.mostSuccessfulPeriod ?? 'Insufficient data'}</div>
              <div>Peak distraction: {data?.timeframes.mostCommonDistractionPeriod ?? 'Insufficient data'}</div>
              <div>Highest dismissal: {data?.timeframes.highestDismissalPeriod ?? 'Insufficient data'}</div>
              <div>Best focus start: {data?.timeframes.highestFocusConversionPeriod ?? 'Insufficient data'}</div>
            </div>
          </Panel>
        </div>

        <div className="lg:col-span-5">
          <Panel
            title="Distraction Timing Heatmap (Day × Timeframe)"
            subtitle="Intensity shows recorded intervention volume per day and time block"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-center text-xs font-mono">
                <thead>
                  <tr className="text-[#9CA3AF]">
                    <th className="py-1.5 text-left">Day</th>
                    <th className="py-1.5">AM</th>
                    <th className="py-1.5">PM</th>
                    <th className="py-1.5">EVE</th>
                    <th className="py-1.5">NGT</th>
                    <th className="py-1.5">LATE</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.timeframes.distractionHeatmap ?? []).map((row) => (
                    <tr key={row.day}>
                      <td className="py-1 text-left text-[#D1D5DB]">{row.day}</td>
                      {(['morning', 'afternoon', 'evening', 'night', 'late_night'] as const).map((band) => {
                        const count = row[band];
                        const ratio = count / heatmapMax;
                        const bg =
                          count === 0
                            ? 'bg-[#080B12] text-[#4B5563]'
                            : ratio > 0.65
                            ? 'bg-red-500/40 text-white'
                            : ratio > 0.3
                            ? 'bg-amber-500/35 text-amber-100'
                            : 'bg-blue-500/25 text-blue-100';
                        return (
                          <td key={band} className="p-1">
                            <div className={`rounded py-1.5 ${bg}`}>{count}</div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      </div>

      {/* Section 7 & 8: Intervention Intensity (Level 1-4) + AO* Strategy Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6">
          <Panel
            title="Strictness Level Effectiveness (Levels 1–4)"
            subtitle={data?.strategies.recommendedLevelSummary}
          >
            <ChartCanvas
              type="bar"
              data={levelBarChart}
              height={220}
              ariaLabel="Strictness level effectiveness bar chart"
            />
          </Panel>
        </div>

        <div className="lg:col-span-6">
          <Panel
            title="AO* Strategy Outcome Comparison"
            subtitle="Observed conversion rates across AO* intervention graph branches"
          >
            {(data?.strategies.aostarStrategies.length ?? 0) === 0 ? (
              <EmptyState
                title="No AO* strategy runs recorded yet"
                description="Trigger interventions or AO* planning to compare strategies."
              />
            ) : (
              <ChartCanvas
                type="bar"
                data={aostarStrategyChart}
                height={220}
                ariaLabel="AO* strategy comparison bar chart"
              />
            )}
          </Panel>
        </div>
      </div>

      {/* Section 9 & 10: A* Recommendation Effectiveness + Avg Return-to-Focus Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6">
          <Panel
            title="A* Task Recommendation Effectiveness"
            subtitle={`Completed recommended tasks: ${data?.astarEffectiveness.completedCount ?? 0} / ${data?.astarEffectiveness.totalRecommendations ?? 0} (${formatRate(data?.astarEffectiveness.completionRate ?? null)})`}
          >
            {(data?.astarEffectiveness.taskBreakdown.length ?? 0) === 0 ? (
              <EmptyState
                title="No A* task recommendations tracked yet"
                description="Trigger interventions when tasks are pending to measure A* follow-through."
              />
            ) : (
              <ChartCanvas
                type="bar"
                data={astarTaskChart}
                height={220}
                ariaLabel="A* recommended task completion bar chart"
              />
            )}
          </Panel>
        </div>

        <div className="lg:col-span-6">
          <Panel
            title="Average Return-to-Focus Time Trend"
            subtitle="Lower return-to-focus seconds indicate faster recovery from distraction"
          >
            {(data?.trends.daily.length ?? 0) === 0 ? (
              <EmptyState
                title="No return-to-focus timing records yet"
                description="Return times record automatically when focus starts or tasks complete after an intervention."
              />
            ) : (
              <ChartCanvas
                type="line"
                data={returnTimeLineChart}
                height={220}
                ariaLabel="Average return-to-focus time line chart"
              />
            )}
          </Panel>
        </div>
      </div>

      {/* Section 11 & 12: Algorithm Feedback Log & Recent Intervention Outcome Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5">
          <Panel
            title="A* & AO* Historical Feedback Loop"
            subtitle="Verified evidence snapshots fed into Python A* & AO* cost/benefit weights"
          >
            {(data?.astarEffectiveness.recentFeedbackRecords.length ?? 0) === 0 ? (
              <EmptyState
                title="No historical feedback snapshots yet"
                description="Once at least 3 interventions or focus blocks are recorded, click 'Recompute & Sync Feedback' or run A*/AO*."
              />
            ) : (
              <ul className="divide-y divide-slate-800/80">
                {data!.astarEffectiveness.recentFeedbackRecords.map((f) => (
                  <li key={f.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between font-mono text-[#3B82F6]">
                      <span>{f.algorithm} · {f.parameterKey}</span>
                      <span className="text-[#9CA3AF]">n={f.evidenceSampleSize} ({f.confidence})</span>
                    </div>
                    <p className="mt-1 text-[#E5E7EB]">{f.adjustmentSummary}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="lg:col-span-7">
          <Panel
            title="Recent Intervention Outcomes"
            subtitle="Privacy-conscious cross-device log (app/domain, strategy, outcome — zero keystrokes/messages)"
          >
            {(data?.recentEvents.length ?? 0) === 0 ? (
              <EmptyState
                title="No intervention events match your current filters"
                description="Try expanding the date range or clicking 'Test App Guard' in the top bar."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-[#9CA3AF]">
                      <th className="py-2 pr-2">App</th>
                      <th className="py-2 px-2">Device</th>
                      <th className="py-2 px-2">Time</th>
                      <th className="py-2 px-2">Level / Strategy</th>
                      <th className="py-2 px-2">Outcome</th>
                      <th className="py-2 pl-2 font-mono">Return</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data!.recentEvents.slice(0, 15).map((ev) => (
                      <tr key={ev.id}>
                        <td className="py-2 pr-2 font-medium text-white">{ev.appName}</td>
                        <td className="py-2 px-2 text-[#9CA3AF] truncate max-w-[120px]">{ev.deviceLabel}</td>
                        <td className="py-2 px-2 font-mono text-[#9CA3AF] capitalize">{ev.timeOfDay.replace('_', ' ')}</td>
                        <td className="py-2 px-2 text-[#D1D5DB]">L{ev.strictnessLevel} · {ev.aostarStrategy || 'Adaptive'}</td>
                        <td className="py-2 px-2 font-mono text-[#10B981]">
                          {ev.outcomeCategory.replace(/_/g, ' ')}
                        </td>
                        <td className="py-2 pl-2 font-mono text-[#D1D5DB]">{formatDuration(ev.returnToFocusSec)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
