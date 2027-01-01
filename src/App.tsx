import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { DraftContext, useDeviceDrafts } from './hooks/useDeviceDrafts';
import { quickFeedInput, readDraft } from './lib/recordDraft';
import { useLanguage } from './i18n/LanguageProvider';
import { useAuth } from './hooks/useAuth';
import { useKaylaData } from './hooks/useKaylaData';
import { useKaylaPhotos } from './hooks/useKaylaPhotos';
import { useOwnerRole } from './hooks/useOwnerRole';
import { useScreenWakeLock } from './hooks/useScreenWakeLock';
import { isFeedStartDraft } from './lib/records';
import { applyTheme, getTheme, type Theme } from './lib/theme';
import type { BabyRecord, NewRecordInput, RecordFilter, RecordType, ViewKey } from './types';
import { LoginScreen } from './components/LoginScreen';
import { BottomNavigation, SideNavigation } from './components/Navigation';
import { QuickAddSheet } from './components/QuickAddSheet';
import { Icon } from './components/Icon';
import { LanguageSwitch } from './components/LanguageSwitch';

const TodayPage = lazy(() => import('./pages/TodayPage').then((module) => ({ default: module.TodayPage })));
const RecordsPage = lazy(() => import('./pages/RecordsPage').then((module) => ({ default: module.RecordsPage })));
const GuidePageView = lazy(() => import('./pages/GuidePage').then((module) => ({ default: module.GuidePageView })));
const CalendarPage = lazy(() => import('./pages/CalendarPage').then((module) => ({ default: module.CalendarPage })));
const BabyProfilePage = lazy(() => import('./pages/BabyProfilePage').then((module) => ({ default: module.BabyProfilePage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })));
const PhotosPage = lazy(() => import('./pages/PhotosPage').then((module) => ({ default: module.PhotosPage })));

export default function App() {
  const { t } = useLanguage();
  const [theme, setTheme] = useState(getTheme);
  const authState = useAuth();
  const screenWakeLock = useScreenWakeLock(Boolean(authState.user));
  const data = useKaylaData(authState.user);
  const drafts = useDeviceDrafts(authState.user);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const album = useKaylaPhotos(authState.user);
  const isOwner = useOwnerRole(authState.user, authState.isDemo);
  const previewParams = new URLSearchParams(window.location.search);
  const previewView = previewParams.get('view');
  const allowedViews: ViewKey[] = ['today', 'records', 'guide', 'calendar', 'photos', 'profile', 'settings'];
  const [view, setView] = useState<ViewKey>(
    import.meta.env.DEV && allowedViews.includes(previewView as ViewKey) ? (previewView as ViewKey) : 'today',
  );
  const [quickAdd, setQuickAdd] = useState<{ initialType?: RecordType; editingRecord?: BabyRecord } | null>(
    import.meta.env.DEV && previewParams.has('add') ? {} : null,
  );
  const [recordsFilter, setRecordsFilter] = useState<RecordFilter>({ type: 'all', date: null });
  const [guideFocus, setGuideFocus] = useState<string | null>(
    import.meta.env.DEV ? previewParams.get('section') : null,
  );
  const [guidePageKey, setGuidePageKey] = useState(0);
  const [cameraFile, setCameraFile] = useState<File | null>(null);
  const quickCameraInput = useRef<HTMLInputElement>(null);

  const changeTheme = (nextTheme: Theme) => {
    applyTheme(nextTheme);
    setTheme(nextTheme);
  };

  const openQuickCamera = () => {
    if (quickCameraInput.current) quickCameraInput.current.value = '';
    quickCameraInput.current?.click();
  };

  const receiveCameraPhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const nextFile = event.target.files?.[0] || null;
    event.target.value = '';
    if (!nextFile) return;
    setCameraFile(nextFile);
    setView('photos');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const consumeCameraFile = useCallback(() => setCameraFile(null), []);

  const changeView = (nextView: ViewKey) => {
    if (nextView === 'records') setRecordsFilter({ type: 'all', date: null });
    if (nextView === 'guide' && view === 'guide') {
      setGuideFocus(null);
      setGuidePageKey((key) => key + 1);
    }
    setView(nextView);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openFilteredRecords = (filter: RecordFilter) => {
    setRecordsFilter(filter);
    setView('records');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openGuide = (sectionId?: string) => {
    setGuideFocus(sectionId || null);
    changeView('guide');
  };

  const clearGuideFocus = useCallback(() => setGuideFocus(null), []);

  const openQuickAdd = () => setQuickAdd({});
  const openEditRecord = (editingRecord: BabyRecord) => setQuickAdd({ editingRecord });
  const closeQuickAdd = () => setQuickAdd(null);

  if (authState.loading) {
    return <div className="app-loading"><span className="brand-mark">K</span><p>{t('正在確認私人登入…')}</p></div>;
  }

  if (!authState.user) return <LoginScreen onLogin={authState.login} />;
  const localRecords = drafts.items.flatMap(d => d.kind === 'record' ? [d.value] : []);
  const records = localRecords.length
    ? [...localRecords, ...data.records.filter(record => !localRecords.some(d => d.id === record.id))]
    : data.records;
  const pendingFeed = records.find((record) => (
    isFeedStartDraft(record) && (isOwner || record.createdBy === authState.user?.uid)
  ));
  const user = authState.user;
  const saveRecord = async (input: NewRecordInput, existing?: BabyRecord, fallback = input) => {
    const draft = readDraft(input);
    const keepLocal = async () => {
      const id = existing?.id ?? 'local-' + crypto.randomUUID();
      const value = {
        ...fallback, id, localDraft: true, createdAt: existing?.createdAt ?? Date.now(),
        createdBy: existing?.createdBy ?? user.uid, createdByLabel: existing?.createdByLabel ?? user.email?.split('@')[0],
        updatedAt: Date.now(),
      };
      await drafts.put({ kind: 'record', id: 'record-' + id, value });
      setNotice('草稿只儲存喺呢部裝置，未同步。');
    };
    if (draft && (input.details.note?.length ?? 0) > 1000) return keepLocal();
    try {
      if (!existing || existing.id.startsWith('local-')) await data.addRecord(input);
      else await data.updateRecord(existing.id, input);
    } catch (error) {
      if (!input.feedStarted) return keepLocal();
      throw error;
    }
    if (existing?.localDraft) await drafts.discard('record-' + existing.id);
    if (draft) setNotice('已儲存草稿，可以喺「紀錄」再修改。');
  };
  const startFeed = (amount: string) => saveRecord(quickFeedInput(amount, Date.now()));
  const finishFeed = async (recordId: string) => {
    const nappy = await data.finishFeed(recordId);
    // Keep the planned check as a normal shared draft, with the same
    // device-draft fallback as other records when syncing is unavailable.
    if (nappy) await saveRecord(nappy);
  };
  const deleteRecord = (id: string) => localRecords.some(d => d.id === id)
    ? drafts.discard('record-' + id) : data.deleteRecord(id);

  return (
    <div className="app-shell">
      {notice && <div className="draft-toast" role="status">{t(notice)}</div>}
      <SideNavigation active={view} onChange={changeView} onAdd={openQuickAdd} />
      <div className="app-content">
        <header className="desktop-topbar">
          <div><strong>{data.profile?.name || 'KAYLA Family'}</strong><span>{authState.isDemo ? t('示範模式') : t('私人家庭空間')}</span></div>
          <button className={`album-button ${view === 'photos' ? 'active' : ''}`} onClick={() => changeView('photos')} aria-label={t('開啟私人相簿')} aria-current={view === 'photos' ? 'page' : undefined} data-testid="desktop-open-photos"><img src={`${import.meta.env.BASE_URL}kayla-album.webp`} alt="" /></button>
          <button className="header-camera-button" type="button" onClick={openQuickCamera} aria-label={t('快捷影相')}><Icon name="camera" /></button>
          <button className="avatar-button" onClick={() => changeView('settings')} aria-label={t('開啟設定')}><Icon name="user" /></button>
          <LanguageSwitch />
        </header>
        {view !== 'today' && <div className="mobile-language-bar"><LanguageSwitch /></div>}

        {drafts.failed && <div className="global-error" role="alert">{t('未能讀取本機草稿，請檢查瀏覽器儲存空間。')}</div>}
        {data.error && <div className="global-error" role="alert"><Icon name="alert" />{t(data.error)}</div>}

        <main className="main-content">
          <DraftContext.Provider value={drafts}>
            {data.loading || drafts.loading ? (
              <div className="content-loading"><span /><p>{t('載入家庭資料…')}</p></div>
            ) : (
              <Suspense fallback={<div className="content-loading page-loading"><span /><p>{t('載入頁面…')}</p></div>}>
                {view === 'today' && <TodayPage profile={data.profile} records={records} onAdd={openQuickAdd} onAddNappy={() => setQuickAdd({ initialType: 'nappy' })} onStartFeed={startFeed} pendingFeed={pendingFeed} onFinishFeed={finishFeed} onOpenRecords={openFilteredRecords} onOpenGuide={openGuide} onOpenPhotos={() => changeView('photos')} onQuickCamera={openQuickCamera} onOpenProfile={() => changeView('profile')} onOpenSettings={() => changeView('settings')} onSaveProfile={data.saveProfile} />}
                {view === 'records' && <RecordsPage profile={data.profile} records={records} filter={recordsFilter} onFilterChange={setRecordsFilter} currentUserId={authState.user.uid} canManageAll={isOwner} onAdd={openQuickAdd} onStartFeed={startFeed} pendingFeed={pendingFeed} onFinishFeed={finishFeed} onEdit={openEditRecord} onDelete={deleteRecord} />}
                {view === 'guide' && <GuidePageView key={guidePageKey} initialSectionId={guideFocus} onSectionOpened={clearGuideFocus} />}
                {view === 'calendar' && (
                  <CalendarPage
                    profile={data.profile}
                    scheduleItemStates={data.scheduleItemStates}
                    familyTasks={data.familyTasks}
                    currentUser={authState.user}
                    onOpenSettings={() => changeView('settings')}
                    onSaveScheduleItemState={data.saveScheduleItemState}
                    onAddFamilyTask={data.addFamilyTask}
                    onUpdateFamilyTask={data.updateFamilyTask}
                    onToggleFamilyTask={data.toggleFamilyTask}
                    onDeleteFamilyTask={data.deleteFamilyTask}
                  />
                )}
                {view === 'photos' && <PhotosPage photos={album.photos} loading={album.loading} error={album.error} onAdd={album.addPhoto} onDelete={album.deletePhoto} onUpdate={album.updatePhoto} initialFile={cameraFile} onInitialFileConsumed={consumeCameraFile} />}
                {view === 'profile' && <BabyProfilePage profile={data.profile} onBack={() => changeView('today')} />}
                {view === 'settings' && <SettingsPage user={authState.user} profile={data.profile} isDemo={authState.isDemo} canEditProfile={isOwner} theme={theme} onThemeChange={changeTheme} screenWakeLock={screenWakeLock} onSaveProfile={data.saveProfile} onLogout={authState.logout} />}
              </Suspense>
            )}
          </DraftContext.Provider>
        </main>
      </div>

      <BottomNavigation active={view} onChange={changeView} onAdd={openQuickAdd} />
      <QuickAddSheet
        open={quickAdd !== null}
        initialType={quickAdd?.initialType}
        editingRecord={quickAdd?.editingRecord}
        quickOptions={data.quickOptions}
        onClose={closeQuickAdd}
        onSave={saveRecord}
        onDeleteQuickOption={data.deleteQuickOption}
      />
      <input ref={quickCameraInput} className="sr-only" type="file" accept="image/*" capture="environment" onChange={receiveCameraPhoto} tabIndex={-1} aria-hidden="true" />
    </div>
  );
}
