import { useDrafts } from '../hooks/useDeviceDrafts';
import { DeviceDraftList } from '../components/DeviceDraftList';
import { useLanguage } from '../i18n/LanguageProvider';
import { LocalizedError, localizeContent, translateError, type Language, type Translate } from '../i18n/locale';
import scheduleEnglish from '../i18n/schedule.en.json';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type {
  AuthUser,
  BabyProfile,
  FamilyTask,
  FamilyTaskInput,
  ScheduleItemState,
  ScheduleItemStateInput,
  ScheduleItemStates,
  ScheduleItemStatus,
} from '../types';
import { HEALTH_SCHEDULE, type HealthScheduleDefinition } from '../data/healthSchedule';
import { Icon } from '../components/Icon';
import { StepInput } from '../components/StepInput';

interface CalendarPageProps {
  profile: BabyProfile | null;
  scheduleItemStates: ScheduleItemStates;
  familyTasks: FamilyTask[];
  currentUser: AuthUser;
  onOpenSettings: () => void;
  onSaveScheduleItemState: (id: string, input: ScheduleItemStateInput) => Promise<void>;
  onAddFamilyTask: (input: FamilyTaskInput) => Promise<unknown>;
  onUpdateFamilyTask: (id: string, input: FamilyTaskInput) => Promise<void>;
  onToggleFamilyTask: (id: string, completed?: boolean) => Promise<void>;
  onDeleteFamilyTask: (id: string) => Promise<void>;
}

type ScheduleFilter = 'all' | 'next' | 'booked' | 'completed' | 'conditional';

const UK_TIME_ZONE = 'Europe/London';
const MS_PER_DAY = 86_400_000;
function formatCalendarDate(date: Date, language: Language, short = false) {
  return new Intl.DateTimeFormat(language, {
    timeZone: UK_TIME_ZONE,
    day: 'numeric',
    month: short ? 'short' : 'long',
    year: short ? undefined : 'numeric',
  }).format(date);
}

const statusLabels: Record<ScheduleItemStatus, string> = {
  pending: '待安排',
  booked: '已預約',
  completed: '已完成',
  'not-applicable': '不適用',
};

const categoryLabels: Record<HealthScheduleDefinition['category'], string> = {
  check: '檢查／篩查',
  visit: '健康跟進',
  vaccine: '疫苗',
  admin: '家庭安排',
  treatment: '預防護理',
};

function parseIsoDate(value: string) {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
}

function addDays(dateOfBirth: string, days: number) {
  const date = parseIsoDate(dateOfBirth);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

function referenceDateLabel(item: HealthScheduleDefinition, dateOfBirth: string, language: Language, t: Translate) {
  if (item.timingMode === 'seasonal') return t('足 6 個月後嘅流感季（以 GP／NHS 邀請為準）');
  const start = addDays(dateOfBirth, item.startDay);
  const end = addDays(dateOfBirth, item.endDay);
  if (item.startDay === item.endDay) return formatCalendarDate(start, language);
  return t('{0} 至 {1}', formatCalendarDate(start, language, true), formatCalendarDate(end, language));
}

function referenceTimestamp(item: HealthScheduleDefinition, dateOfBirth: string) {
  return addDays(dateOfBirth, item.startDay).getTime();
}

function daysFromToday(timestamp: number) {
  const nowParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: UK_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(Date.now());
  const values = Object.fromEntries(nowParts.map((part) => [part.type, part.value]));
  const today = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), 12);
  return Math.ceil((timestamp - today) / MS_PER_DAY);
}

function dueText(days: number, t: Translate) {
  if (days === 0) return t('今日');
  if (days === 1) return t('聽日');
  if (days > 1) return t('{0} 日後', days);
  if (days === -1) return t('昨日');
  return t('已過 {0} 日', Math.abs(days));
}

function stateFor(item: HealthScheduleDefinition, states: ScheduleItemStates): ScheduleItemState | undefined {
  return states[item.id];
}

function isAutomaticallyApplicable(item: HealthScheduleDefinition, profile: BabyProfile | null) {
  return typeof item.autoApplicableGestationalWeeksBelow === 'number'
    && typeof profile?.gestationalWeeks === 'number'
    && profile.gestationalWeeks < item.autoApplicableGestationalWeeksBelow;
}

function scheduleTimestamp(item: HealthScheduleDefinition, state: ScheduleItemState | undefined, dateOfBirth: string) {
  return state?.appointmentDate ? parseIsoDate(state.appointmentDate).getTime() : referenceTimestamp(item, dateOfBirth);
}

function displayScheduleDate(item: HealthScheduleDefinition, state: ScheduleItemState | undefined, dateOfBirth: string, language: Language, t: Translate) {
  if (state?.appointmentDate) {
    const appointment = formatCalendarDate(parseIsoDate(state.appointmentDate), language);
    return state.appointmentTime ? `${appointment} | ${state.appointmentTime}` : appointment;
  }
  return referenceDateLabel(item, dateOfBirth, language, t);
}

function summaryTimingText(item: HealthScheduleDefinition, state: ScheduleItemState | undefined, dateOfBirth: string, t: Translate) {
  if (state?.appointmentDate) return dueText(daysFromToday(parseIsoDate(state.appointmentDate).getTime()), t);
  const untilStart = daysFromToday(addDays(dateOfBirth, item.startDay).getTime());
  if (item.timingMode === 'seasonal') return untilStart > 0 ? dueText(untilStart, t) : t('等 GP／NHS 按流感季確認');
  const untilEnd = daysFromToday(addDays(dateOfBirth, item.endDay).getTime());
  if (untilStart <= 0 && untilEnd >= 0) return t('現正適合安排');
  return untilStart > 0 ? dueText(untilStart, t) : t('參考時段已過');
}

export function CalendarPage({
  profile,
  scheduleItemStates,
  familyTasks,
  currentUser,
  onOpenSettings,
  onSaveScheduleItemState,
  onAddFamilyTask,
  onUpdateFamilyTask,
  onToggleFamilyTask,
  onDeleteFamilyTask,
}: CalendarPageProps) {
  const { language, t } = useLanguage();
  const schedule = useMemo(() => language === 'en-GB' ? localizeContent(HEALTH_SCHEDULE, scheduleEnglish) : HEALTH_SCHEDULE, [language]);
  const [filter, setFilter] = useState<ScheduleFilter>('next');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingScheduleId, setEditingScheduleId] = useState<string | null>(null);
  const editingSchedule = schedule.find((item) => item.id === editingScheduleId);
  const drafts = useDrafts();
  const [editingTask, setEditingTask] = useState<FamilyTask | 'new' | null>(null);
  const [newTaskDraftId, setNewTaskDraftId] = useState<string | null>(null);
  const taskId = editingTask && editingTask !== 'new' ? editingTask.id : undefined;
  const taskDraftId = taskId ? 'task-' + taskId : newTaskDraftId;
  const taskDraft = drafts.items.find(item => item.kind === 'task' && item.id === taskDraftId);
  const scheduleDraft = drafts.items.find(item => item.kind === 'schedule' && item.id === 'schedule-' + editingScheduleId);
  const closeTask = () => { setEditingTask(null); setNewTaskDraftId(null); };

  const saveTask = async (input: FamilyTaskInput) => {
    if (!input.title.trim() || input.title.length > 120 || (input.notes?.length ?? 0) > 600
      || (input.location?.length ?? 0) > 100 || (input.dueTime && !input.dueDate) || (input.dueDate && input.dueDate.length !== 10)) {
      await drafts.put({ kind: 'task', id: taskDraftId ?? 'new-' + crypto.randomUUID(), value: input });
      return;
    }
    try {
      if (taskId) await onUpdateFamilyTask(taskId, input);
      else await onAddFamilyTask(input);
    } catch {
      await drafts.put({ kind: 'task', id: taskDraftId ?? 'new-' + crypto.randomUUID(), value: input });
      return;
    }
    if (taskDraft) await drafts.discard(taskDraft.id);
  };

  const saveSchedule = async (input: ScheduleItemStateInput) => {
    if (!editingSchedule) return;
    const id = editingSchedule.id;
    if ((input.location?.length ?? 0) > 100 || (input.notes?.length ?? 0) > 600
      || (!input.appointmentDate && (input.status === 'booked' || input.appointmentTime))
      || (input.appointmentDate && (input.appointmentDate.length !== 10 || input.status === 'not-applicable' || input.status === 'pending'))
      || (input.status === 'not-applicable' && input.location)) {
      await drafts.put({ kind: 'schedule', id: 'schedule-' + id, value: input });
      return;
    }
    try {
      await onSaveScheduleItemState(id, input);
    } catch {
      await drafts.put({ kind: 'schedule', id: 'schedule-' + id, value: input });
      return;
    }
    if (scheduleDraft) await drafts.discard(scheduleDraft.id);
  };
  const [taskActionId, setTaskActionId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const dateOfBirth = profile?.dateOfBirth;
  const universalItems = schedule.filter((item) => item.audience === 'universal');
  const completedCount = universalItems.filter((item) => stateFor(item, scheduleItemStates)?.status === 'completed').length;
  const progress = universalItems.length ? Math.round((completedCount / universalItems.length) * 100) : 0;

  const nextItem = useMemo(() => {
    if (!dateOfBirth) return null;
    const candidates = schedule
      .filter((item) => {
        const state = stateFor(item, scheduleItemStates);
        if (state?.status === 'completed' || state?.status === 'not-applicable') return false;
        return item.audience === 'universal' || Boolean(state) || isAutomaticallyApplicable(item, profile);
      });
    const overdue = candidates
      .filter((item) => {
        const state = stateFor(item, scheduleItemStates);
        return state?.status !== 'booked'
          && item.timingMode !== 'seasonal'
          && addDays(dateOfBirth, item.endDay).getTime() < Date.now() - MS_PER_DAY;
      })
      .sort((a, b) => addDays(dateOfBirth, b.endDay).getTime() - addDays(dateOfBirth, a.endDay).getTime());
    if (overdue.length) return overdue[0];

    return candidates
      .sort((a, b) => scheduleTimestamp(a, stateFor(a, scheduleItemStates), dateOfBirth) - scheduleTimestamp(b, stateFor(b, scheduleItemStates), dateOfBirth))[0] || null;
  }, [dateOfBirth, profile, schedule, scheduleItemStates]);

  const visibleSchedule = useMemo(() => {
    if (!dateOfBirth) return [];
    return schedule
      .filter((item) => {
        const state = stateFor(item, scheduleItemStates);
        if (filter === 'booked') return state?.status === 'booked';
        if (filter === 'completed') return state?.status === 'completed';
        if (filter === 'conditional') return item.audience === 'conditional';
        if (filter === 'next') return (item.audience === 'universal' || Boolean(state) || isAutomaticallyApplicable(item, profile)) && state?.status !== 'completed' && state?.status !== 'not-applicable';
        return true;
      })
      .sort((a, b) => scheduleTimestamp(a, stateFor(a, scheduleItemStates), dateOfBirth) - scheduleTimestamp(b, stateFor(b, scheduleItemStates), dateOfBirth));
  }, [dateOfBirth, filter, profile, schedule, scheduleItemStates]);

  const sortedTasks = useMemo(() => [...familyTasks].sort((a, b) => {
    if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate) return -1;
    if (b.dueDate) return 1;
    return b.createdAt - a.createdAt;
  }), [familyTasks]);

  const taskTitle = (task: FamilyTask) => task.id.startsWith('demo-task-') ? t(task.title) : task.title;

  const toggleTask = async (task: FamilyTask) => {
    setTaskActionId(task.id);
    setActionError('');
    try {
      await onToggleFamilyTask(task.id, !task.completed);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '未能更新待辦，請再試。');
    } finally {
      setTaskActionId(null);
    }
  };

  const deleteTask = async (task: FamilyTask) => {
    if (!window.confirm(t('確定刪除「{0}」？', taskTitle(task)))) return;
    setTaskActionId(task.id);
    setActionError('');
    try {
      await onDeleteFamilyTask(task.id);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '未能刪除待辦，請再試。');
    } finally {
      setTaskActionId(null);
    }
  };

  return (
    <div className="page calendar-page">
      <header className="page-header calendar-page-header">
        <div>
          <p className="eyebrow">HEALTH SCHEDULE & FAMILY TO-DOS</p>
          <h1>{t('健康日程')}</h1>
          <p>{t('將英格蘭初生 BB 嘅常規檢查、疫苗同屋企安排放埋一齊；實際預約仍以 NHS／GP 通知為準。')}</p>
        </div>
        <span className="calendar-sync-note"><Icon name="shield" size={16} />{t('私人家庭空間')}</span>
      </header>

      <DeviceDraftList items={drafts.items.flatMap(draft => {
        if (draft.kind === 'schedule') {
          const item = schedule.find(entry => 'schedule-' + entry.id === draft.id);
          return item ? [{ id: draft.id, label: item.title, open: () => setEditingScheduleId(item.id) }] : [];
        }
        if (draft.kind !== 'task') return [];
        const task = familyTasks.find(entry => 'task-' + entry.id === draft.id);
        return [{ id: draft.id, label: (draft.value.title || draft.value.notes || t('家庭待辦')).slice(0, 60), open: () => {
          if (!task) setNewTaskDraftId(draft.id);
          setEditingTask(task || 'new');
        } }];
      })} />

      {!dateOfBirth ? (
        <div className="large-empty calendar-empty">
          <span className="large-empty-icon"><Icon name="calendar" /></span>
          <h2>{t('先設定 BB 出生日期')}</h2>
          <p>{t('設定後會自動計出健康檢查同疫苗參考日期，之後可以填返診所實際安排。')}</p>
          <button className="primary-button" onClick={onOpenSettings}>{t('設定 BB 資料')}</button>
        </div>
      ) : (
        <>
          <section className="health-summary-card" aria-label={t('健康日程摘要')}>
            <div className="health-summary-copy">
              <span className="health-summary-icon"><Icon name={nextItem?.category === 'vaccine' || nextItem?.category === 'treatment' ? 'medicine' : 'calendar'} /></span>
              <div>
                <p className="eyebrow">NEXT FOR {profile?.name?.toUpperCase() || 'BABY'}</p>
                {nextItem ? (
                  <>
                    <h2>{nextItem.title}</h2>
                    <p>{displayScheduleDate(nextItem, stateFor(nextItem, scheduleItemStates), dateOfBirth, language, t)} | {summaryTimingText(nextItem, stateFor(nextItem, scheduleItemStates), dateOfBirth, t)}</p>
                  </>
                ) : (
                  <><h2>{t('暫時冇待辦常規項目')}</h2><p>{t('已完成嘅項目仍可喺「全部」入面查看同修改。')}</p></>
                )}
              </div>
            </div>
            <div className="health-progress">
              <div><span>{t('常規進度')}</span><strong>{completedCount} / {universalItems.length}</strong></div>
              <div className="health-progress-track" role="progressbar" aria-label={t('常規健康日程完成進度')} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{ width: `${progress}%` }} /></div>
              {nextItem && <button className="secondary-button" onClick={() => { setExpandedId(nextItem.id); setEditingScheduleId(nextItem.id); }}>{t('查看／安排')}</button>}
            </div>
          </section>

          <section className="health-schedule-panel">
            <div className="section-heading health-section-heading">
              <div><p className="eyebrow">BIRTH TO 6 MONTHS</p><h2>{t('BB 健康時間線')}</h2></div>
              <span>{t('{0} 項', visibleSchedule.length)}</span>
            </div>
            <div className="health-filter-scroller" aria-label={t('篩選健康日程')}>
              {([
                ['next', t('待處理')],
                ['all', t('全部')],
                ['booked', t('已預約')],
                ['completed', t('已完成')],
                ['conditional', t('部分 BB')],
              ] as const).map(([value, label]) => (
                <button key={value} className={filter === value ? 'active' : ''} onClick={() => setFilter(value)} aria-pressed={filter === value}>{label}</button>
              ))}
            </div>

            {visibleSchedule.length === 0 ? (
              <div className="health-empty-filter"><Icon name="check" /><strong>{t('呢個分類暫時冇項目')}</strong><button className="text-button" onClick={() => setFilter('all')}>{t('查看全部日程')}</button></div>
            ) : (
              <div className="health-timeline">
                {visibleSchedule.map((item) => {
                  const state = stateFor(item, scheduleItemStates);
                  const status = state?.status || 'pending';
                  const expanded = expandedId === item.id;
                  const awaitingEligibility = item.audience === 'conditional' && !state && !isAutomaticallyApplicable(item, profile);
                  const overdue = status === 'pending' && !awaitingEligibility && item.timingMode !== 'seasonal' && addDays(dateOfBirth, item.endDay).getTime() < Date.now() - MS_PER_DAY;
                  return (
                    <article key={item.id} className={`health-event-card ${expanded ? 'expanded' : ''} status-${status}`}>
                      <span className="health-timeline-marker" aria-hidden="true"><span /></span>
                      <button className="health-event-summary" onClick={() => setExpandedId(expanded ? null : item.id)} aria-expanded={expanded}>
                        <span className={`health-category-icon category-${item.category}`}><Icon name={item.category === 'vaccine' || item.category === 'treatment' ? 'medicine' : item.category === 'admin' ? 'note' : item.category === 'visit' ? 'user' : 'shield'} size={20} /></span>
                        <span className="health-event-main">
                          <span className="health-event-badges">
                            <span className={`health-audience ${item.audience}`}>{item.audience === 'universal' ? t('所有 BB') : t('只適用部分 BB')}</span>
                            <span>{t(categoryLabels[item.category])}</span>
                            {overdue && <span className="health-overdue">{t('待核對')}</span>}
                          </span>
                          <strong>{item.title}</strong>
                          <span>{t(state?.appointmentDate ? '實際安排：{0}' : '參考時間：{0}', displayScheduleDate(item, state, dateOfBirth, language, t))}</span>
                        </span>
                        <span className={`health-status status-${status}`}><Icon name={status === 'completed' || status === 'not-applicable' ? 'check' : status === 'booked' ? 'calendar' : 'clock'} size={14} />{awaitingEligibility ? t('待確認是否適用') : t(statusLabels[status])}</span>
                        <Icon className="health-event-chevron" name="chevron" size={18} />
                      </button>

                      {expanded && (
                        <div className="health-event-details">
                          <p className="health-event-summary-text">{item.summary}</p>
                          <div className="health-event-facts">
                            <div><span>{t('官方參考時間')}</span><strong>{item.displayTiming}</strong><small>{referenceDateLabel(item, dateOfBirth, language, t)}</small></div>
                            {state?.location && <div><span>{t('地點')}</span><strong>{state.location}</strong></div>}
                            {state?.notes && <div><span>{t('家庭備註')}</span><strong>{state.notes}</strong></div>}
                          </div>
                          {item.conditionalNote && <div className="health-conditional-note"><Icon name="alert" size={17} /><span><strong>{t('適用情況')}</strong>{item.conditionalNote}</span></div>}
                          <div className="health-detail-grid">
                            <div><h4>{t('點解要做')}</h4><p>{item.why}</p></div>
                            <div><h4>{t('當日會做咩')}</h4><ul>{item.whatToExpect.map((point) => <li key={point}>{point}</li>)}</ul></div>
                            <div><h4>{t('事前準備')}</h4><ul>{item.prepare.map((point) => <li key={point}>{point}</li>)}</ul></div>
                            {item.followUp && <div><h4>{t('之後留意')}</h4><ul>{item.followUp.map((point) => <li key={point}>{point}</li>)}</ul></div>}
                          </div>
                          <div className="health-event-footer">
                            <div className="health-source-links">{item.sources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.label} ↗</a>)}</div>
                            <button className="primary-button" onClick={() => setEditingScheduleId(item.id)}><Icon name="edit" size={17} />{status === 'pending' ? t('安排／記錄') : t('修改安排')}</button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
            <div className="calendar-disclaimer"><Icon name="shield" size={17} /><span><strong>{t('參考日期唔等於預約。')}</strong> {t('等 GP、midwife 或 health visitor 通知後，請填返實際日期；BB 身體不適時唔好等下一個日程，應聯絡 NHS 111／GP，緊急情況打 999。')}</span></div>
          </section>

        </>
      )}

      <section className="family-tasks-card">
        <div className="section-heading health-section-heading">
          <div><p className="eyebrow">SHARED FAMILY TO-DOS</p><h2>{t('家庭待辦')}</h2></div>
          <button className="secondary-button family-add-task" onClick={() => setEditingTask('new')}><Icon name="plus" size={17} />{t('新增')}</button>
        </div>
        <p className="family-task-intro">{t('記低登記出生、覆診要問嘅問題、帶 Red Book 等私人安排；兩個家庭帳戶都會睇到更新。')}</p>
        {actionError && <div className="form-error" role="alert">{t(actionError)}</div>}
        {sortedTasks.length === 0 ? (
          <div className="family-task-empty"><span><Icon name="check" /></span><strong>{t('未有家庭待辦')}</strong><p>{t('加低下一次要做嘅事，屋企人就唔使靠記憶。')}</p><button className="text-button" onClick={() => setEditingTask('new')}>{t('新增第一項')}</button></div>
        ) : (
          <div className="family-task-list">
            {sortedTasks.map((task) => (
              <article key={task.id} className={task.completed ? 'completed' : ''}>
                <button className="family-task-check" onClick={() => toggleTask(task)} disabled={taskActionId === task.id} aria-label={t(task.completed ? '標記未完成：{0}' : '標記完成：{0}', taskTitle(task))} aria-pressed={task.completed}><Icon name="check" size={16} /></button>
                <button className="family-task-copy" onClick={() => setEditingTask(task)}>
                  <strong>{taskTitle(task)}</strong>
                  <span>{task.dueDate ? `${formatCalendarDate(parseIsoDate(task.dueDate), language)}${task.dueTime ? ` | ${task.dueTime}` : ''}` : t('未設定日期')}{task.location ? ` | ${task.location}` : ''}</span>
                  {task.notes && <small>{task.notes}</small>}
                </button>
                <button className="icon-button family-task-edit" onClick={() => setEditingTask(task)} aria-label={t('修改：{0}', taskTitle(task))}><Icon name="edit" size={17} /></button>
                <button className="icon-button family-task-delete" onClick={() => deleteTask(task)} disabled={taskActionId === task.id} aria-label={t('刪除：{0}', taskTitle(task))}><Icon name="trash" size={17} /></button>
              </article>
            ))}
          </div>
        )}
      </section>

      {editingSchedule && (
        <ScheduleEditor item={editingSchedule} state={scheduleDraft?.kind === 'schedule' ? scheduleDraft.value : stateFor(editingSchedule, scheduleItemStates)} referenceLabel={dateOfBirth ? referenceDateLabel(editingSchedule, dateOfBirth, language, t) : '—'} onClose={() => setEditingScheduleId(null)} onSave={saveSchedule} />
      )}
      {editingTask && (
        <TaskEditor task={taskDraft?.kind === 'task' ? taskDraft.value : editingTask === 'new' ? null : editingTask} currentUserLabel={currentUser.email?.split('@')[0] || t('家庭成員')} onClose={closeTask} onSave={saveTask} />
      )}
    </div>
  );
}

interface ScheduleEditorProps {
  item: HealthScheduleDefinition;
  state?: ScheduleItemStateInput;
  referenceLabel: string;
  onClose: () => void;
  onSave: (input: ScheduleItemStateInput) => Promise<void>;
}

function ScheduleEditor({ item, state, referenceLabel, onClose, onSave }: ScheduleEditorProps) {
  const { t } = useLanguage();
  const [status, setStatus] = useState<ScheduleItemStatus>(state?.status || 'pending');
  const [appointmentDate, setAppointmentDate] = useState(state?.appointmentDate || '');
  const [appointmentTime, setAppointmentTime] = useState(state?.appointmentTime || '');
  const [location, setLocation] = useState(state?.location || '');
  const [notes, setNotes] = useState(state?.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | LocalizedError>('');
  useDialog(onClose);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave({ status, appointmentDate: appointmentDate || undefined, appointmentTime: appointmentTime || undefined, location: location.trim() || undefined, notes: notes.trim() || undefined });
      onClose();
    } catch (saveError) {
      setError(saveError instanceof LocalizedError ? saveError : saveError instanceof Error ? saveError.message : '未能儲存安排，請再試。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop health-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="health-editor-sheet" role="dialog" aria-modal="true" aria-labelledby="schedule-editor-title">
        <div className="sheet-handle" />
        <header className="health-editor-header"><div><p className="eyebrow">HEALTH SCHEDULE</p><h2 id="schedule-editor-title">{item.title}</h2><p>{t('官方參考：{0}（{1}）', item.displayTiming, referenceLabel)}</p></div><button className="icon-button" onClick={onClose} aria-label={t('關閉')}><Icon name="close" /></button></header>
        <form noValidate className="health-editor-form" onSubmit={submit}>
          <fieldset className="choice-group"><legend>{t('目前狀態')}</legend><div className="health-status-options">
            {(['pending', 'booked', 'completed', ...(item.audience === 'conditional' ? ['not-applicable'] : [])] as ScheduleItemStatus[]).map((value) => <button type="button" key={value} className={status === value ? 'selected' : ''} onClick={() => setStatus(value)} aria-pressed={status === value}>{t(statusLabels[value])}</button>)}
          </div></fieldset>
          <div className="form-row two-columns health-date-fields">
            <label className="field">{t('實際日期')}<input type="date" value={appointmentDate} onChange={(event) => { setAppointmentDate(event.target.value); if (event.target.value && status === 'pending') setStatus('booked'); }} /></label>
            <StepInput type="time" label={t('時間（可留空）')} value={appointmentTime} onChange={setAppointmentTime} />
          </div>
          <label className="field">{t('地點（可留空）')}<input value={location} onChange={(event) => setLocation(event.target.value)} placeholder={t('例如：GP surgery／醫院')} /></label>
          <label className="field">{t('家庭備註（可留空）')}<textarea rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={t('例如：要帶 Red Book、想問醫生嘅問題')} /></label>
          {error && <div className="form-error" role="alert">{translateError(t, error)}</div>}
          <div className="health-editor-actions"><button type="button" className="secondary-button" onClick={onClose} disabled={saving}>{t('取消')}</button><button className="primary-button" disabled={saving}>{saving ? t('儲存中…') : t('儲存安排')}</button></div>
        </form>
      </section>
    </div>
  );
}

interface TaskEditorProps {
  task: FamilyTaskInput | null;
  currentUserLabel: string;
  onClose: () => void;
  onSave: (input: FamilyTaskInput) => Promise<unknown>;
}

function TaskEditor({ task, currentUserLabel, onClose, onSave }: TaskEditorProps) {
  const { t } = useLanguage();
  const [title, setTitle] = useState(task?.title || '');
  const [dueDate, setDueDate] = useState(task?.dueDate || '');
  const [dueTime, setDueTime] = useState(task?.dueTime || '');
  const [location, setLocation] = useState(task?.location || '');
  const [notes, setNotes] = useState(task?.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | LocalizedError>('');
  useDialog(onClose);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await onSave({ title: title.trim(), dueDate: dueDate || undefined, dueTime: dueTime || undefined, location: location.trim() || undefined, notes: notes.trim() || undefined });
      onClose();
    } catch (saveError) {
      setError(saveError instanceof LocalizedError ? saveError : saveError instanceof Error ? saveError.message : '未能儲存待辦，請再試。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop health-dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="health-editor-sheet compact" role="dialog" aria-modal="true" aria-labelledby="task-editor-title">
        <div className="sheet-handle" />
        <header className="health-editor-header"><div><p className="eyebrow">FAMILY TO-DO</p><h2 id="task-editor-title">{task ? t('修改家庭待辦') : t('新增家庭待辦')}</h2><p>{t('資料齊全後會同步俾家庭成員；今次由 {0} 更新。', currentUserLabel)}</p></div><button className="icon-button" onClick={onClose} aria-label={t('關閉')}><Icon name="close" /></button></header>
        <form noValidate className="health-editor-form" onSubmit={submit}>
          <label className="field">{t('待辦名稱')}<input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t('例如：登記出生／帶 Red Book')} /></label>
          <div className="form-row two-columns health-date-fields">
            <label className="field">{t('日期（可留空）')}<input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
            <StepInput type="time" label={t('時間（可留空）')} value={dueTime} onChange={setDueTime} />
          </div>
          <label className="field">{t('地點（可留空）')}<input value={location} onChange={(event) => setLocation(event.target.value)} placeholder={t('例如：Register Office／GP surgery')} /></label>
          <label className="field">{t('備註（可留空）')}<textarea rows={4} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
          {error && <div className="form-error" role="alert">{translateError(t, error)}</div>}
          <div className="health-editor-actions"><button type="button" className="secondary-button" onClick={onClose} disabled={saving}>{t('取消')}</button><button className="primary-button" disabled={saving}>{saving ? t('儲存中…') : task ? t('儲存修改') : t('新增待辦')}</button></div>
        </form>
      </section>
    </div>
  );
}

function useDialog(onClose: () => void) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);
}
