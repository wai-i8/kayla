import { useLanguage } from '../i18n/LanguageProvider';
import type { Language } from '../i18n/locale';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { BabyRecord } from '../types';
import { dateInputValue, formatTime } from '../lib/date';
import { buildFeedVolumeSeries, earliestFeedDate, getFeedDateRange, getFeedMeals } from '../lib/feedVolume';
import type { FeedDateRange, FeedGrouping, FeedPeriod, FeedVolumePoint } from '../lib/feedVolume';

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

function tickStep(maximum: number, intervals: number) {
  const target = Math.max(1, maximum / intervals);
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const factor = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((value) => value * magnitude >= target) ?? 10;
  return Math.ceil(factor * magnitude);
}

function makePlot(points: FeedVolumePoint[], width: number, grouping: FeedGrouping) {
  const isMeal = grouping === 'meal';
  const showMealDates = isMeal && points[0].start !== points[points.length - 1].start;
  const hasUnmeasured = points.some((point) => point.unmeasuredMeals > 0);
  const maximum = points.reduce((largest, point) => Math.max(largest, point.amountMl ?? 0), 0);
  const longest = points.reduce((largest, point) => Math.max(largest, point.durationMinutes ?? 0), 0);
  const top = 25;
  const bottom = maximum ? top + (width < 480 ? 122 : 154) : top;
  const unmeasuredY = bottom + 10;
  const step = tickStep(maximum, 4);
  // The minute scale shares the time axis but stays below the volume line and missing markers.
  const minuteStep = tickStep(longest, 2);
  const minuteMax = longest === 1 ? 1 : 2 * minuteStep;
  const minuteTicks = longest ? (longest === 1 ? [0, 1] : [0, minuteStep, minuteMax]) : [];
  const minuteHeight = width < 480 ? 48 : 60;
  const volumeEnd = bottom + (hasUnmeasured ? 16 : 0);
  const labelTop = longest ? volumeEnd + 28 + minuteHeight : volumeEnd;
  const height = labelTop + (showMealDates ? 48 : 29);
  const minuteY = (minutes: number) => labelTop - (minutes ? Math.max(1, minuteHeight * minutes / minuteMax) : 0);
  const minuteLabelWidth = numbers.format(minuteMax).length * 7;
  const left = Math.max(42, numbers.format(step * 4).length * 7 + 12);
  const right = width - (longest ? Math.max(46, minuteLabelWidth + 24) : grouping === 'month' ? 26 : 20);
  const last = points.length - 1;
  const spacing = (right - left) / Math.max(1, last);
  const barWidth = Math.min(26, spacing * 0.64);
  const showBarLabels = spacing >= minuteLabelWidth + 10;
  const x = (index: number) => last ? left + (right - left) * index / last : (left + right) / 2;
  const y = (amountMl: number) => bottom - (bottom - top) * amountMl / (step * 4);
  const tickCount = Math.min(last + 1, 7, Math.floor((right - left) / (grouping === 'month' ? 76 : 61)) + 1);
  const xTicks = Array.from({ length: tickCount }, (_, index) => tickCount === 1 ? 0 : Math.round(last * index / (tickCount - 1)));
  const yTicks = maximum ? Array.from({ length: 5 }, (_, index) => step * index) : [];

  const measured = points.flatMap(({ amountMl }, index) => amountMl === null ? [] : [{ index, x: x(index), y: y(amountMl) }]);
  const lines: string[] = [];
  const gaps: string[] = [];
  measured.slice(1).forEach((point, index) => {
    const previous = measured[index];
    const segment = `M${previous.x},${previous.y}L${point.x},${point.y}`;
    (point.index === previous.index + 1 ? lines : gaps).push(segment);
  });
  const dots = measured.filter((point, index) => points.length <= 32
    || (measured[index - 1]?.index !== point.index - 1 && measured[index + 1]?.index !== point.index + 1));
  const unmeasured = points.flatMap((point, index) => point.unmeasuredMeals ? [x(index)] : []);
  const bars = points.flatMap(({ durationMinutes }, index) => durationMinutes === null ? [] : [
    { index, x: x(index), y: minuteY(durationMinutes), minutes: durationMinutes },
  ]);

  return {
    height, top, bottom, left, right, x, y, xTicks, yTicks, labelTop, unmeasuredY, showMealDates,
    lines: lines.join(' '), gaps: gaps.join(' '), dots, unmeasured,
    minuteY, minuteTicks, minuteMax, bars, barWidth, showBarLabels,
  };
}

function VolumePlot({ points, grouping }: { points: FeedVolumePoint[]; grouping: FeedGrouping }) {
  const { language, t } = useLanguage();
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
  const latest = points.reduce((index, point, current) => point.amountMl === null && !point.unmeasuredMeals ? index : current, 0);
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
      <div ref={chart} className="feed-volume-plot" role="group" tabIndex={0} onKeyDown={selectWithKeyboard} aria-label={t('奶量折線圖同餵奶時間棒形圖。用左右方向鍵逐點查看。')}>
        <svg
          viewBox={`0 0 ${width} ${plot.height}`}
          aria-hidden="true"
          onPointerDown={selectAtPointer}
          onPointerMove={(event) => { if (event.pointerType !== 'touch') selectAtPointer(event); }}
        >
          {plot.yTicks.length > 0 && <text x="2" y="10">mL</text>}
          {plot.yTicks.map((tick) => (
            <g key={tick}>
              <line className="feed-volume-grid" x1={plot.left} x2={plot.right} y1={plot.y(tick)} y2={plot.y(tick)} />
              <text x={plot.left - 9} y={plot.y(tick)} textAnchor="end" dominantBaseline="middle">{numbers.format(tick)}</text>
            </g>
          ))}
          {plot.bars.length > 0 && (
            <g className="feed-duration-axis">
              <text x={width - 2} y={plot.minuteY(plot.minuteMax) - 14} textAnchor="end">{t('分鐘')}</text>
              {plot.minuteTicks.map((tick) => (
                <g key={tick}>
                  <line x1={plot.left - plot.barWidth / 2} x2={plot.right + plot.barWidth / 2} y1={plot.minuteY(tick)} y2={plot.minuteY(tick)} />
                  <text x={width - 2} y={plot.minuteY(tick)} textAnchor="end" dominantBaseline="middle">{numbers.format(tick)}</text>
                </g>
              ))}
            </g>
          )}
          {plot.xTicks.map((index) => {
            const point = points[index];
            const time = point.occurredAt === undefined ? null : formatTime(point.occurredAt);
            const label = grouping === 'month' ? point.start.slice(0, 7).replace('-', '/') : shortDate(point.start);
            return (
              <g key={index} textAnchor="middle">
                <text x={plot.x(index)} y={plot.labelTop + 19}>{time && !plot.showMealDates ? time : label}</text>
                {plot.showMealDates && <text x={plot.x(index)} y={plot.labelTop + 34}>{time}</text>}
              </g>
            );
          })}
          <path className="feed-volume-line" d={plot.lines} />
          {plot.gaps && <path className="feed-volume-gap" d={plot.gaps} />}
          {plot.dots.map((dot, index) => <circle className="feed-volume-dot" key={index} cx={dot.x} cy={dot.y} r="3" />)}
          <line className="feed-volume-crosshair" x1={activeX} x2={activeX} y1={plot.top} y2={plot.labelTop} />
          {plot.bars.map((bar) => (
            <rect key={bar.index} className={bar.index === activeIndex ? 'feed-duration-bar active' : 'feed-duration-bar'}
              x={bar.x - plot.barWidth / 2} y={bar.y} width={plot.barWidth} height={plot.labelTop - bar.y} rx={Math.min(3, plot.barWidth / 3)} />
          ))}
          {plot.bars.map((bar) => (plot.showBarLabels || bar.index === activeIndex) && (
            <text key={bar.index} className="feed-duration-label" x={bar.x} y={bar.y - 6} textAnchor="middle">{numbers.format(bar.minutes)}</text>
          ))}
          {plot.unmeasured.map((x) => <circle className="feed-volume-unmeasured" key={x} cx={x} cy={plot.unmeasuredY} r={activeX === x ? 4.5 : 3} />)}
          {active.amountMl !== null && <circle className="feed-volume-marker" cx={activeX} cy={plot.y(active.amountMl)} r="5" />}
        </svg>
      </div>
      {(plot.unmeasured.length > 0 || plot.gaps) && (
        <div className="feed-volume-legend">
          {plot.unmeasured.length > 0 && <span><i className="unmeasured-key" aria-hidden="true" />{t('未有填奶量')}</span>}
          {plot.gaps && <span><i className="gap-key" aria-hidden="true" />{t('跨過未有奶量資料嘅時段')}</span>}
        </div>
      )}
      <div className="feed-volume-reading" aria-live="polite" aria-atomic="true">
        <span>{rangeLabel(active, language)}{active.occurredAt !== undefined && ` | ${formatTime(active.occurredAt)}`}</span>
        {active.measuredMeals + active.unmeasuredMeals === 0 ? <small>{t('未有餵奶紀錄')}</small> : (
          <div className="feed-reading-values">
            <strong>{active.amountMl !== null ? `${numbers.format(active.amountMl)} mL` : t('未有填奶量')}</strong>
            <strong className="feed-duration-value">{active.durationMinutes !== null ? `${numbers.format(active.durationMinutes)} ${t('分鐘')}` : t('未有填餵奶時間')}</strong>
            {grouping !== 'meal' && (
              <small>
                {[
                  active.measuredMeals > 0 && t('{0} 餐有填奶量', active.measuredMeals),
                  active.unmeasuredMeals > 0 && t('{0} 餐未填奶量', active.unmeasuredMeals),
                  active.untimedMeals > 0 && t('{0} 餐未填餵奶時間', active.untimedMeals),
                ].filter(Boolean).join(' · ')}
              </small>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export function FeedVolumeChart({ records, initialDate }: { records: BabyRecord[]; initialDate: string | null }) {
  const { language, t } = useLanguage();
  const today = dateInputValue();
  const [period, setPeriod] = useState<FeedPeriod>(initialDate ? 'date' : '7days');
  const [grouping, setGrouping] = useState<FeedGrouping>(initialDate ? 'meal' : 'day');
  const [specifiedDate, setSpecifiedDate] = useState(initialDate ?? today);
  const [custom, setCustom] = useState<FeedDateRange>({ start: initialDate ?? today, end: today });
  const meals = useMemo(() => getFeedMeals(records), [records]);
  const range = getFeedDateRange(period, today, period === 'date' ? { start: specifiedDate, end: specifiedDate } : custom, meals[0]?.date);
  const points = range ? buildFeedVolumeSeries(meals, range, grouping) : [];
  const total = points.reduce((sum, point) => sum + (point.amountMl ?? 0), 0);
  const totalMinutes = points.reduce((sum, point) => sum + (point.durationMinutes ?? 0), 0);

  return (
    <section className="feed-volume-card" aria-label={t('奶量走勢')}>
      <header className="feed-volume-header">
        {range && <p>{rangeLabel(range, language)}</p>}
        <div className="feed-volume-total">
          <span><svg width="18" height="12" aria-hidden="true"><path d="M1 9 6 4 11 7 17 2" fill="none" stroke="currentColor" strokeWidth="2" /></svg>{t('已記錄奶量')}</span>
          {total > 0 ? <strong>{numbers.format(total)} <small>mL</small></strong> : <strong>—</strong>}
        </div>
        <div className="feed-volume-total feed-duration-value">
          <span><svg width="16" height="12" aria-hidden="true"><path d="M2 12V6 M8 12V1 M14 12V4" stroke="currentColor" strokeWidth="3" /></svg>{t('已記錄餵奶時間')}</span>
          {totalMinutes > 0 ? <strong>{numbers.format(totalMinutes)} <small>{t('分鐘')}</small></strong> : <strong>—</strong>}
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

      {range && points.some((point) => point.measuredMeals || point.unmeasuredMeals) ? (
        <VolumePlot key={`${grouping}-${period}-${range.start}-${range.end}`} points={points} grouping={grouping} />
      ) : (
        <p className="feed-volume-empty" role="status">
          {range ? t('未有餵奶紀錄') : period === 'date' ? t('請揀有效嘅日期。') : t('請揀有效嘅開始同結束日期。結束日期可以係同一日或之後。')}
        </p>
      )}
    </section>
  );
}
