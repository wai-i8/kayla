import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { BabyRecord } from '../types';
import { dateInputValue, formatTime } from '../lib/date';
import { buildFeedDurationSeries, earliestFeedDate, getFeedDateRange, getFeedMeals } from '../lib/feedDuration';
import type { FeedDateRange, FeedDurationPoint, FeedGrouping, FeedPeriod } from '../lib/feedDuration';
import { Icon } from './Icon';

const periods: Array<[FeedPeriod, string]> = [
  ['today', '今日'], ['yesterday', '昨日'], ['7days', '近 7 日'], ['30days', '近 30 日'],
  ['thisMonth', '今個月'], ['all', '全部'], ['date', '指定日'], ['custom', '自訂'],
];

const groupings: Array<[FeedGrouping, string]> = [
  ['meal', '每餐'], ['day', '每日'], ['week', '每星期'], ['month', '每月'],
];

const numbers = new Intl.NumberFormat('en-GB');
const fullDate = new Intl.DateTimeFormat('zh-HK', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });

function rangeLabel({ start, end }: FeedDateRange) {
  const first = fullDate.format(new Date(start));
  return start === end ? first : `${first} – ${fullDate.format(new Date(end))}`;
}

function shortDate(date: string) {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

function makePlot(points: FeedDurationPoint[], width: number, grouping: FeedGrouping) {
  const isMeal = grouping === 'meal';
  const showMealDates = isMeal && points[0].start !== points[points.length - 1].start;
  const height = width < 480 ? 196 : 234;
  const top = 25;
  const bottom = height - (showMealDates ? 48 : 29);
  const maximum = points.reduce((largest, point) => Math.max(largest, point.seconds ?? 0), 0);
  const magnitude = Math.max(1, 10 ** Math.floor(Math.log10(maximum / 4)));
  const step = Math.ceil(([1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= maximum / 4) ?? 10) * magnitude);
  const left = Math.max(42, numbers.format(step * 4).length * 7 + 12);
  const right = width - (grouping === 'month' ? 26 : 20);
  const last = points.length - 1;
  const x = (index: number) => last ? left + (right - left) * index / last : (left + right) / 2;
  const y = (seconds: number) => bottom - (bottom - top) * seconds / (step * 4);
  const tickCount = Math.min(last + 1, 7, Math.floor((right - left) / (grouping === 'month' ? 76 : 61)) + 1);
  const xTicks = Array.from({ length: tickCount }, (_, index) => tickCount === 1 ? 0 : Math.round(last * index / (tickCount - 1)));
  const yTicks = Array.from({ length: 5 }, (_, index) => step * index);

  const runs: Array<Array<{ x: number; y: number }>> = [];
  let run: (typeof runs)[number] | undefined;
  points.forEach(({ seconds }, index) => {
    if (seconds === null) {
      run = undefined;
      return;
    }
    if (!run) {
      run = [];
      runs.push(run);
    }
    run.push({ x: x(index), y: y(seconds) });
  });

  const areas: string[] = [];
  const lines: string[] = [];
  const dots: Array<{ x: number; y: number }> = [];
  for (const coordinates of runs) {
    if (coordinates.length === 1 || points.length <= 32) dots.push(...coordinates);
    if (coordinates.length < 2) continue;
    const line = `M${coordinates.map((point) => `${point.x},${point.y}`).join('L')}`;
    lines.push(line);
    areas.push(`${line}V${bottom}H${coordinates[0].x}Z`);
  }

  return { height, top, bottom, left, right, x, y, xTicks, yTicks, showMealDates, areas: areas.join(' '), lines: lines.join(' '), dots };
}

function DurationPlot({ points, grouping }: { points: FeedDurationPoint[]; grouping: FeedGrouping }) {
  const gradientId = useId();
  const chart = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(300);
  const [selected, setSelected] = useState<number | null>(null);

  useLayoutEffect(() => {
    const element = chart.current;
    if (!element) return;
    const updateWidth = () => setWidth(element.clientWidth || 300);
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const plot = useMemo(() => makePlot(points, width, grouping), [points, width, grouping]);
  const last = points.length - 1;
  const latest = points.reduce((index, point, current) => point.seconds === null ? index : current, 0);
  const activeIndex = selected === null ? latest : Math.min(selected, last);
  const active = points[activeIndex];
  const activeX = plot.x(activeIndex);

  function selectAtPointer(event: PointerEvent<SVGSVGElement>) {
    const offsetX = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const index = Math.round(last * (offsetX - plot.left) / (plot.right - plot.left));
    setSelected(Math.min(last, Math.max(0, index)));
  }

  function selectWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    const target = { ArrowLeft: activeIndex - 1, ArrowRight: activeIndex + 1, Home: 0, End: last }[event.key];
    if (typeof target !== 'number') return;
    event.preventDefault();
    setSelected(Math.min(last, Math.max(0, target)));
  }

  return (
    <>
      <div ref={chart} className="feed-duration-plot" role="group" tabIndex={0} onKeyDown={selectWithKeyboard} aria-label="餵奶時間折線圖。用左右方向鍵逐點查看。">
        <svg
          viewBox={`0 0 ${width} ${plot.height}`}
          aria-hidden="true"
          onPointerDown={selectAtPointer}
          onPointerMove={(event) => { if (event.pointerType !== 'touch') selectAtPointer(event); }}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" x2="0" y1={plot.top} y2={plot.bottom} gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="var(--sage)" stopOpacity=".3" />
              <stop offset="1" stopColor="var(--sage)" stopOpacity=".04" />
            </linearGradient>
          </defs>
          <text x="2" y="10">秒</text>
          {plot.yTicks.map((tick) => (
            <g key={tick}>
              <line className="feed-duration-grid" x1={plot.left} x2={plot.right} y1={plot.y(tick)} y2={plot.y(tick)} />
              <text x={plot.left - 9} y={plot.y(tick)} textAnchor="end" dominantBaseline="middle">{numbers.format(tick)}</text>
            </g>
          ))}
          {plot.xTicks.map((index) => {
            const point = points[index];
            const time = point.occurredAt === undefined ? null : formatTime(point.occurredAt);
            const label = grouping === 'month' ? point.start.slice(0, 7).replace('-', '/') : shortDate(point.start);
            return (
              <g key={index} textAnchor="middle">
                <text x={plot.x(index)} y={plot.bottom + 19}>{time && !plot.showMealDates ? time : label}</text>
                {plot.showMealDates && <text x={plot.x(index)} y={plot.bottom + 34}>{time}</text>}
              </g>
            );
          })}
          <path d={plot.areas} fill={`url(#${gradientId})`} />
          <path className="feed-duration-line" d={plot.lines} />
          {plot.dots.map((dot, index) => <circle className="feed-duration-dot" key={index} cx={dot.x} cy={dot.y} r="3" />)}
          <line className="feed-duration-crosshair" x1={activeX} x2={activeX} y1={plot.top} y2={plot.bottom} />
          {active.seconds !== null && <circle className="feed-duration-marker" cx={activeX} cy={plot.y(active.seconds)} r="5" />}
        </svg>
      </div>
      <div className="feed-duration-reading" aria-live="polite" aria-atomic="true">
        <span>{rangeLabel(active)}{active.occurredAt !== undefined && ` · ${formatTime(active.occurredAt)}`}</span>
        {active.seconds === null ? <span>未有填時間</span> : (
          <span>
            <strong>{numbers.format(active.seconds)} 秒</strong>
            {grouping !== 'meal' && <small>{active.timedMeals} 餐有填時間</small>}
          </span>
        )}
      </div>
    </>
  );
}

export function FeedDurationChart({ records, initialDate }: { records: BabyRecord[]; initialDate: string | null }) {
  const titleId = useId();
  const today = dateInputValue();
  const [period, setPeriod] = useState<FeedPeriod>(initialDate ? 'date' : '7days');
  const [grouping, setGrouping] = useState<FeedGrouping>(initialDate ? 'meal' : 'day');
  const [specifiedDate, setSpecifiedDate] = useState(initialDate ?? today);
  const [custom, setCustom] = useState<FeedDateRange>({ start: initialDate ?? today, end: today });
  const meals = useMemo(() => getFeedMeals(records), [records]);
  const range = getFeedDateRange(period, today, period === 'date' ? { start: specifiedDate, end: specifiedDate } : custom, meals[0]?.date);
  const points = range ? buildFeedDurationSeries(meals, range, grouping) : [];
  const total = points.reduce((sum, point) => sum + (point.seconds ?? 0), 0);

  return (
    <section className="feed-duration-card" aria-labelledby={titleId}>
      <header className="feed-duration-header">
        <div className="feed-duration-title">
          <span className="record-icon tone-peach"><Icon name="bottle" size={19} /></span>
          <div>
            <h2 id={titleId}>餵奶時間走勢</h2>
            {range && <p>{rangeLabel(range)}</p>}
          </div>
        </div>
        <div className="feed-duration-total">
          <span>時段總計</span>
          {total > 0 ? <strong>{numbers.format(total)} <small>秒</small></strong> : <strong>—</strong>}
        </div>
      </header>

      <div className="feed-duration-periods" role="group" aria-label="圖表日期範圍">
        {periods.map(([value, label]) => (
          <button type="button" key={value} aria-pressed={period === value} onClick={() => setPeriod(value)}>{label}</button>
        ))}
      </div>

      {period === 'date' && (
        <div className="feed-duration-dates">
          <label className="field">
            <span>指定日期</span>
            <input type="date" min={earliestFeedDate} max={today} value={specifiedDate} onChange={(event) => setSpecifiedDate(event.target.value)} />
          </label>
        </div>
      )}
      {period === 'custom' && (
        <div className="feed-duration-dates">
          <label className="field">
            <span>開始日期</span>
            <input type="date" min={earliestFeedDate} max={today} value={custom.start} onChange={(event) => setCustom({ ...custom, start: event.target.value })} />
          </label>
          <label className="field">
            <span>結束日期</span>
            <input type="date" min={earliestFeedDate} max={today} value={custom.end} onChange={(event) => setCustom({ ...custom, end: event.target.value })} />
          </label>
        </div>
      )}

      <div className="feed-duration-grouping">
        <span>每點代表</span>
        <div className="segmented" role="group" aria-label="每點代表">
          {groupings.map(([value, label]) => (
            <button type="button" key={value} className={grouping === value ? 'selected' : ''} aria-pressed={grouping === value} onClick={() => setGrouping(value)}>{label}</button>
          ))}
        </div>
      </div>

      {range && total > 0 ? (
        <DurationPlot key={`${grouping}-${period}-${range.start}-${range.end}`} points={points} grouping={grouping} />
      ) : (
        <p className="feed-duration-empty" role="status">
          {range ? '呢個時段未有填餵奶時間嘅紀錄。' : period === 'date' ? '請揀有效嘅日期。' : '請揀有效嘅開始同結束日期。結束日期可以係同一日或之後。'}
        </p>
      )}
    </section>
  );
}
