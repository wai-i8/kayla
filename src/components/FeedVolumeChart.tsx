import { useLanguage } from '../i18n/LanguageProvider';
import type { Language } from '../i18n/locale';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { BabyRecord } from '../types';
import { dateInputValue, formatTime } from '../lib/date';
import { buildFeedVolumeSeries, earliestFeedDate, getFeedDateRange, getFeedMeals } from '../lib/feedVolume';
import type { FeedDateRange, FeedGrouping, FeedPeriod, FeedVolumePoint } from '../lib/feedVolume';
import { Icon } from './Icon';

const periods: Array<[FeedPeriod, string]> = [
  ['today', '今日'], ['yesterday', '昨日'], ['7days', '近 7 日'], ['30days', '近 30 日'],
  ['thisMonth', '今個月'], ['all', '全部'], ['date', '指定日'], ['custom', '自訂'],
];

const groupings: Array<[FeedGrouping, string]> = [
  ['meal', '每餐'], ['day', '每日'], ['week', '每星期'], ['month', '每月'],
];

const numbers = new Intl.NumberFormat('en-GB');
function rangeLabel({ start, end }: FeedDateRange, language: Language) {
  const fullDate = new Intl.DateTimeFormat(language, { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });
  const first = fullDate.format(new Date(start));
  return start === end ? first : `${first} – ${fullDate.format(new Date(end))}`;
}

function shortDate(date: string) {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

function makePlot(points: FeedVolumePoint[], width: number, grouping: FeedGrouping) {
  const isMeal = grouping === 'meal';
  const showMealDates = isMeal && points[0].start !== points[points.length - 1].start;
  const height = width < 480 ? 196 : 234;
  const top = 25;
  const bottom = height - (showMealDates ? 48 : 29);
  const maximum = points.reduce((largest, point) => Math.max(largest, point.amountMl ?? 0), 0);
  const magnitude = Math.max(1, 10 ** Math.floor(Math.log10(maximum / 4)));
  const step = Math.ceil(([1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= maximum / 4) ?? 10) * magnitude);
  const left = Math.max(42, numbers.format(step * 4).length * 7 + 12);
  const right = width - (grouping === 'month' ? 26 : 20);
  const last = points.length - 1;
  const x = (index: number) => last ? left + (right - left) * index / last : (left + right) / 2;
  const y = (amountMl: number) => bottom - (bottom - top) * amountMl / (step * 4);
  const tickCount = Math.min(last + 1, 7, Math.floor((right - left) / (grouping === 'month' ? 76 : 61)) + 1);
  const xTicks = Array.from({ length: tickCount }, (_, index) => tickCount === 1 ? 0 : Math.round(last * index / (tickCount - 1)));
  const yTicks = Array.from({ length: 5 }, (_, index) => step * index);

  const runs: Array<Array<{ x: number; y: number }>> = [];
  let run: (typeof runs)[number] | undefined;
  points.forEach(({ amountMl }, index) => {
    if (amountMl === null) {
      run = undefined;
      return;
    }
    if (!run) {
      run = [];
      runs.push(run);
    }
    run.push({ x: x(index), y: y(amountMl) });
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

function VolumePlot({ points, grouping }: { points: FeedVolumePoint[]; grouping: FeedGrouping }) {
  const { language, t } = useLanguage();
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
  const latest = points.reduce((index, point, current) => point.amountMl === null ? index : current, 0);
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
      <div ref={chart} className="feed-volume-plot" role="group" tabIndex={0} onKeyDown={selectWithKeyboard} aria-label={t('奶量折線圖。用左右方向鍵逐點查看。')}>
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
          <text x="2" y="10">mL</text>
          {plot.yTicks.map((tick) => (
            <g key={tick}>
              <line className="feed-volume-grid" x1={plot.left} x2={plot.right} y1={plot.y(tick)} y2={plot.y(tick)} />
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
          <path className="feed-volume-line" d={plot.lines} />
          {plot.dots.map((dot, index) => <circle className="feed-volume-dot" key={index} cx={dot.x} cy={dot.y} r="3" />)}
          <line className="feed-volume-crosshair" x1={activeX} x2={activeX} y1={plot.top} y2={plot.bottom} />
          {active.amountMl !== null && <circle className="feed-volume-marker" cx={activeX} cy={plot.y(active.amountMl)} r="5" />}
        </svg>
      </div>
      <div className="feed-volume-reading" aria-live="polite" aria-atomic="true">
        <span>{rangeLabel(active, language)}{active.occurredAt !== undefined && ` · ${formatTime(active.occurredAt)}`}</span>
        {active.amountMl === null ? <span>{t('未有填奶量')}</span> : (
          <span>
            <strong>{numbers.format(active.amountMl)} mL</strong>
            {grouping !== 'meal' && <small>{t('{0} 餐有填奶量', active.measuredMeals)}</small>}
          </span>
        )}
      </div>
    </>
  );
}

export function FeedVolumeChart({ records, initialDate }: { records: BabyRecord[]; initialDate: string | null }) {
  const { language, t } = useLanguage();
  const titleId = useId();
  const today = dateInputValue();
  const [period, setPeriod] = useState<FeedPeriod>(initialDate ? 'date' : '7days');
  const [grouping, setGrouping] = useState<FeedGrouping>(initialDate ? 'meal' : 'day');
  const [specifiedDate, setSpecifiedDate] = useState(initialDate ?? today);
  const [custom, setCustom] = useState<FeedDateRange>({ start: initialDate ?? today, end: today });
  const meals = useMemo(() => getFeedMeals(records), [records]);
  const range = getFeedDateRange(period, today, period === 'date' ? { start: specifiedDate, end: specifiedDate } : custom, meals[0]?.date);
  const points = range ? buildFeedVolumeSeries(meals, range, grouping) : [];
  const total = points.reduce((sum, point) => sum + (point.amountMl ?? 0), 0);

  return (
    <section className="feed-volume-card" aria-labelledby={titleId}>
      <header className="feed-volume-header">
        <div className="feed-volume-title">
          <span className="record-icon tone-peach"><Icon name="bottle" size={19} /></span>
          <div>
            <h2 id={titleId}>{t('奶量走勢')}</h2>
            {range && <p>{rangeLabel(range, language)}</p>}
          </div>
        </div>
        <div className="feed-volume-total">
          <span>{t('時段總計')}</span>
          {total > 0 ? <strong>{numbers.format(total)} <small>mL</small></strong> : <strong>—</strong>}
        </div>
      </header>

      <div className="feed-volume-periods" role="group" aria-label={t('圖表日期範圍')}>
        {periods.map(([value, label]) => (
          <button type="button" key={value} aria-pressed={period === value} onClick={() => setPeriod(value)}>{t(label)}</button>
        ))}
      </div>

      {period === 'date' && (
        <div className="feed-volume-dates">
          <label className="field">
            <span>{t('指定日期')}</span>
            <input type="date" min={earliestFeedDate} max={today} value={specifiedDate} onChange={(event) => setSpecifiedDate(event.target.value)} />
          </label>
        </div>
      )}
      {period === 'custom' && (
        <div className="feed-volume-dates">
          <label className="field">
            <span>{t('開始日期')}</span>
            <input type="date" min={earliestFeedDate} max={today} value={custom.start} onChange={(event) => setCustom({ ...custom, start: event.target.value })} />
          </label>
          <label className="field">
            <span>{t('結束日期')}</span>
            <input type="date" min={earliestFeedDate} max={today} value={custom.end} onChange={(event) => setCustom({ ...custom, end: event.target.value })} />
          </label>
        </div>
      )}

      <div className="feed-volume-grouping">
        <span>{t('每點代表')}</span>
        <div className="segmented" role="group" aria-label={t('每點代表')}>
          {groupings.map(([value, label]) => (
            <button type="button" key={value} className={grouping === value ? 'selected' : ''} aria-pressed={grouping === value} onClick={() => setGrouping(value)}>{t(label)}</button>
          ))}
        </div>
      </div>

      {range && total > 0 ? (
        <VolumePlot key={`${grouping}-${period}-${range.start}-${range.end}`} points={points} grouping={grouping} />
      ) : (
        <p className="feed-volume-empty" role="status">
          {range ? t('呢個時段未有填奶量嘅紀錄。') : period === 'date' ? t('請揀有效嘅日期。') : t('請揀有效嘅開始同結束日期。結束日期可以係同一日或之後。')}
        </p>
      )}
    </section>
  );
}
