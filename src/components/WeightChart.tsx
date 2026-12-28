import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { BabyProfile, BabyRecord } from '../types';
import { useLanguage } from '../i18n/LanguageProvider';
import { getBabyAge } from '../lib/babyAge';
import { formatTime } from '../lib/date';
import { formatWeightKg } from '../lib/records';
import {
  centiles, correctionDays, firstReferenceDay, lastReferenceDay, referenceWeights, weightCentile, weightHistory,
  type WeightPoint, type WeightReference,
} from '../lib/weight';
import { Icon } from './Icon';

function makePlot(points: WeightPoint[], sex: WeightReference, offset: number, width: number) {
  const left = 30;
  const right = width - 42;
  const top = 20;
  const bottom = width < 480 ? 262 : 318;
  const lastDay = points[points.length - 1].day;
  const weeks = lastDay <= 91;
  const unit = weeks ? 7 : 365.25 / 12;
  const end = Math.max(offset + 42, Math.ceil(lastDay / unit) * unit);
  const x = (day: number) => left + (right - left) * day / end;
  const maxTicks = Math.max(2, Math.min(10, Math.floor((right - left) / 46)));
  const tickStep = [1, 2, 3, 4, 6, 8, 12, 24].find(n => end / unit / n <= maxTicks) ?? Math.ceil(end / unit / maxTicks);
  const ticks = Array.from({ length: 1 + Math.floor(end / unit / tickStep) }, (_, i) => i * tickStep);

  const startDay = offset + firstReferenceDay;
  const endDay = Math.min(Math.floor(end), offset + lastReferenceDay);
  const samples = Math.min(200, endDay - startDay);
  const rows = Array.from({ length: samples + 1 }, (_, i) => {
    const day = startDay + Math.round((endDay - startDay) * i / samples);
    return { day, values: referenceWeights(sex, day - offset)! };
  });
  const last = rows[rows.length - 1];
  const min = points.reduce((v, p) => Math.min(v, p.kg), rows[0].values[0]);
  const max = points.reduce((v, p) => Math.max(v, p.kg), last.values[centiles.length - 1]);
  const step = [0.5, 1, 2, 3, 4, 5].find(n => max - min <= n * 6) ?? 5;
  const low = Math.max(0, min - step * 0.3);
  const high = max + step * 0.3;
  const y = (kg: number) => bottom - (bottom - top) * (kg - low) / (high - low);
  const kgTicks = [];
  for (let kg = Math.ceil(low / step) * step; kg <= high; kg += step) kgTicks.push(kg);
  // Keep labels separate even when a measurement expands the vertical scale.
  let previous = bottom + 14;
  const curves = centiles.map((label, index) => {
    const endY = y(last.values[index]);
    const labelY = Math.max(top + (centiles.length - 1 - index) * 14, Math.min(previous - 14, endY));
    previous = labelY;
    const path = rows.map(row => x(row.day).toFixed(2) + ',' + y(row.values[index]).toFixed(2)).join(' ');
    return { label, path, endY, labelY };
  });
  const dots = points.map(p => ({ x: x(p.day), y: y(p.kg) }));
  return { curves, dots, top, bottom, left, right, x, y, kgTicks, ticks, weeks, unit, curveEnd: x(endDay) };
}

function WeightPlot({ points, sex, weeks }: { points: WeightPoint[]; sex: WeightReference; weeks?: number }) {
  const { t, language } = useLanguage();
  const offset = correctionDays(weeks);
  const chart = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(300);
  const [selected, setSelected] = useState<string | null>(null);
  useLayoutEffect(() => {
    const element = chart.current!;
    const resize = () => setWidth(element.clientWidth || 300);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const plot = useMemo(() => makePlot(points, sex, offset, width), [points, sex, offset, width]);
  const last = points.length - 1;
  const selectedIndex = points.findIndex(p => p.id === selected);
  const index = selectedIndex < 0 ? last : selectedIndex;
  const active = points[index];
  const marker = plot.dots[index];
  const values = referenceWeights(sex, active.day - offset);
  const rank = weightCentile(sex, active, weeks);
  const rankLabel = rank === null
    ? (active.birth && weeks === undefined ? t('填寫出生週數後可對照足月出生體重') : t('呢個日齡未有適用嘅百分位資料'))
    : rank < 0.1 ? t('低於第 0.1 百分位')
    : rank > 99.9 ? t('高於第 99.9 百分位')
    : t('約第 {0} 百分位', Number(rank.toFixed(1)));
  const dateLabel = new Intl.DateTimeFormat(language, { timeZone: 'UTC', dateStyle: 'medium' }).format(new Date(active.date));

  function selectAtPointer(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    let nearest = 0;
    let distance = Infinity;
    plot.dots.forEach((dot, i) => {
      const d = Math.hypot(dot.x - x, dot.y - y);
      if (d <= distance) {
        distance = d;
        nearest = i;
      }
    });
    setSelected(points[nearest].id);
  }

  function selectWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last }[event.key];
    if (typeof target !== 'number') return;
    event.preventDefault();
    setSelected(points[Math.max(0, Math.min(last, target))].id);
  }

  return (
    <>
      <div className="feed-volume-plot weight-plot" ref={chart} role="group" tabIndex={0} onKeyDown={selectWithKeyboard}
        aria-label={t('體重折線圖。用左右方向鍵逐點查看。')}>
        <svg viewBox={`0 0 ${width} ${plot.bottom + 32}`} aria-hidden="true" onPointerDown={selectAtPointer}
          onPointerMove={event => { if (event.pointerType !== 'touch') selectAtPointer(event); }}>
          <text x="2" y="10">kg</text>
          {plot.kgTicks.map(kg => (
            <g key={kg}>
              <line className="feed-volume-grid" x1={plot.left} x2={plot.right} y1={plot.y(kg)} y2={plot.y(kg)} />
              <text x={plot.left - 7} y={plot.y(kg)} textAnchor="end" dominantBaseline="middle">{kg}</text>
            </g>
          ))}
          {plot.ticks.map(tick => (
            <text key={tick} x={plot.x(tick * plot.unit)} y={plot.bottom + 20} textAnchor="middle">
              {plot.weeks ? t('{0} 週', tick) : t('{0} 個月', tick)}
            </text>
          ))}
          {plot.curves.map(({ label, path, endY, labelY }, i) => (
            <g key={label} className="weight-reference">
              <polyline points={path} strokeDasharray={i % 2 === 0 ? '4 3' : undefined} />
              <line x1={plot.curveEnd} x2={plot.curveEnd + 7} y1={endY} y2={labelY} />
              <text x={plot.curveEnd + 10} y={labelY} dominantBaseline="middle">{label}</text>
            </g>
          ))}
          <line className="feed-volume-crosshair" x1={marker.x} x2={marker.x} y1={plot.top} y2={plot.bottom} />
          <polyline className="feed-volume-line" points={plot.dots.map(dot => dot.x + ',' + dot.y).join(' ')} />
          {plot.dots.map((dot, i) => <circle className="feed-volume-dot" key={points[i].id} cx={dot.x} cy={dot.y} r="3.5" />)}
          <circle className="feed-volume-marker" cx={marker.x} cy={marker.y} r="6" />
        </svg>
      </div>
      <div className="weight-detail" aria-live="polite" aria-atomic="true">
        <div className="weight-reading">
          <button type="button" disabled={!index} aria-label={t('上一次磅重')} onClick={() => setSelected(points[index - 1].id)}><Icon name="chevron" size={18} /></button>
          <div>
            <span>{dateLabel}{active.time !== undefined && ' · ' + formatTime(active.time)}</span>
            <strong>{formatWeightKg(active.kg)} kg</strong>
            <span className={rank === null ? 'weight-rank unavailable' : 'weight-rank'}>{rankLabel}</span>
            <span>{active.birth ? (rank === null ? t('出生體重') : t('足月出生體重')) : t('出生後 {0} 日', active.day)}</span>
          </div>
          <button type="button" disabled={index === last} aria-label={t('下一次磅重')} onClick={() => setSelected(points[index + 1].id)}><Icon name="chevron" size={18} /></button>
        </div>
        {values && (
          <dl className="weight-quartiles">
            {[1, 2, 3].map(i => (
              <div key={i}><dt>{t('第 {0} 百分位', centiles[i])}</dt><dd>{values[i].toFixed(2)} kg</dd></div>
            ))}
          </dl>
        )}
      </div>
    </>
  );
}

export function WeightChart({ profile, records, until }: { profile: BabyProfile | null; records: BabyRecord[]; until: string | null }) {
  const { t } = useLanguage();
  const [sex, setSex] = useState<WeightReference>('girls');
  const points = useMemo(() => profile ? weightHistory(records, profile, until) : [], [records, profile, until]);
  const age = getBabyAge(profile?.dateOfBirth);
  const offset = correctionDays(profile?.gestationalWeeks);

  return (
    <section className="feed-volume-card weight-card" aria-label={t('體重走勢')}>
      {until && <p>{t('體重走勢截至 {0}', until)}</p>}
      {!age.valid || age.future ? (
        <p className="feed-volume-empty">{t('請先喺設定填寫正確出生日期，先可以按日齡對照體重。')}</p>
      ) : !points.length ? (
        <p className="feed-volume-empty">{t('填寫出生體重或新增磅重紀錄，就可以睇到體重走勢。')}</p>
      ) : (
        <>
          <header className="weight-header">
            <div>
              <strong>{profile?.name || t('體重')}</strong>
              <span>{t('UK-WHO 百分位線')}</span>
            </div>
            <div className="segmented" role="group" aria-label={t('體重參考圖')}>
              {(['girls', 'boys'] as const).map(value => (
                <button key={value} type="button" className={sex === value ? 'selected' : ''} aria-pressed={sex === value}
                  onClick={() => setSex(value)}>{value === 'girls' ? t('女童') : t('男童')}</button>
              ))}
            </div>
          </header>
          <WeightPlot points={points} sex={sex} weeks={profile?.gestationalWeeks} />
          <p>{t('第 50 百分位係同齡 BB 嘅體重中位數，唔係目標。')}
            {' '}{offset ? t('按出生週數估算，參考線由預產期後 2 星期至矯正年齡 4 歲。') : t('參考線按足月 BB 計，由出生後 2 星期至 4 歲。')}
            {' '}<a href="https://www.rcpch.ac.uk/resources/uk-who-growth-charts-0-4-years" target="_blank" rel="noreferrer">{t('英國生長圖')}</a>
            {' · '}<a href="https://www.who.int/tools/child-growth-standards/standards/weight-for-age" target="_blank" rel="noreferrer">{t('WHO 數據')}</a>
          </p>
        </>
      )}
    </section>
  );
}
