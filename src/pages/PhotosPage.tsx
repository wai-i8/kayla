import { useDrafts } from '../hooks/useDeviceDrafts';
import { DeviceDraftList } from '../components/DeviceDraftList';
import { formTimestamp } from '../lib/recordDraft';
import { useLanguage } from '../i18n/LanguageProvider';
import type { Language, Translate } from '../i18n/locale';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { dateInputValue, formatLongDate, formatTime, inputsToTimestamp, startOfUkDay, timeInputValue } from '../lib/date';
import type { BabyPhoto, NewPhotoInput } from '../types';
import { Icon } from '../components/Icon';
import { PrivatePhotoImage } from '../components/PrivatePhotoImage';
import { StepInput } from '../components/StepInput';
import { useDialogFocus } from '../hooks/useDialogFocus';

interface PhotosPageProps {
  photos: BabyPhoto[];
  loading: boolean;
  error: string | null;
  onAdd: (input: NewPhotoInput) => Promise<void>;
  onDelete: (photo: BabyPhoto) => Promise<void>;
  onUpdate: (photo: BabyPhoto, patch: { caption?: string }) => Promise<void>;
  initialFile?: File | null;
  onInitialFileConsumed?: () => void;
}

function photoAlt(photo: BabyPhoto, language: Language, t: Translate) {
  const when = `${formatLongDate(photo.capturedAt, language)} ${formatTime(photo.capturedAt)}`;
  return photo.caption ? t('{0}，{1}', photo.caption, when) : t('Kayla 家庭相片，{0}', when);
}

function groupPhotos(photos: BabyPhoto[]) {
  const groups = new Map<string, BabyPhoto[]>();
  photos.forEach((photo) => {
    const date = dateInputValue(photo.capturedAt);
    groups.set(date, [...(groups.get(date) || []), photo]);
  });
  return [...groups.entries()];
}

export function PhotosPage({ photos, loading, error, onAdd, onDelete, onUpdate, initialFile, onInitialFileConsumed }: PhotosPageProps) {
  const { language, t } = useLanguage();
  const drafts = useDrafts();
  const [draftId, setDraftId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [date, setDate] = useState(dateInputValue());
  const [time, setTime] = useState(timeInputValue());
  const [caption, setCaption] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editCaption, setEditCaption] = useState('');
  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const uploadController = useRef<AbortController | null>(null);

  const ordered = useMemo(
    () => [...photos].sort((a, b) => b.capturedAt - a.capturedAt || b.createdAt - a.createdAt),
    [photos],
  );
  const groups = useMemo(() => groupPhotos(ordered), [ordered]);
  const viewingIndex = viewingId ? ordered.findIndex((photo) => photo.id === viewingId) : -1;
  const viewing = viewingIndex >= 0 ? ordered[viewingIndex] : null;
  const todayDate = dateInputValue();
  const yesterdayDate = dateInputValue(startOfUkDay(-1));

  const resetEditor = () => {
    setDraftId(null);
    setFile(null);
    setDate(dateInputValue());
    setTime(timeInputValue());
    setCaption('');
    setFormError('');
  };

  const closeAdd = () => {
    if (saving) return;
    setAddOpen(false);
    resetEditor();
  };
  const addDialogRef = useDialogFocus(addOpen, closeAdd, !saving);

  const closeViewer = () => {
    if (deleting) return;
    setViewingId(null);
    setDeleteConfirm(false);
    setDeleteError('');
    setEditOpen(false);
    setEditError('');
  };
  const closeDeleteConfirm = () => {
    if (deleting) return;
    setDeleteConfirm(false);
    setDeleteError('');
  };
  const viewerRef = useDialogFocus(Boolean(viewing) && !deleteConfirm, closeViewer, !deleting);
  const deleteDialogRef = useDialogFocus(Boolean(viewing) && deleteConfirm, closeDeleteConfirm, !deleting);

  useEffect(() => {
    if (!file) {
      setPreviewUrl('');
      return undefined;
    }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => () => uploadController.current?.abort(), []);

  useEffect(() => {
    if (!initialFile) return;
    setDraftId(null);
    setFile(initialFile);
    setDate(dateInputValue());
    setTime(timeInputValue());
    setCaption('');
    setFormError('');
    setAddOpen(true);
    onInitialFileConsumed?.();
  }, [initialFile, onInitialFileConsumed]);

  useEffect(() => {
    if (viewingId && !viewing) closeViewer();
  }, [viewingId, viewing]);

  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    const nextFile = event.target.files?.[0] || null;
    event.target.value = '';
    if (!nextFile) return;
    if (!nextFile.type.startsWith('image/')) {
      setFormError('請選擇相片檔案。');
      return;
    }
    setFile(nextFile);
    setFormError('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const capturedAt = formTimestamp(date, time);
    setSaving(true);
    setFormError('');
    const controller = new AbortController();
    uploadController.current = controller;
    try {
      const keepDraft = () => drafts.put({
        id: draftId ?? 'photo-' + crypto.randomUUID(), kind: 'photo', value: { file, date, time, caption },
      });
      if (!file || caption.length > 500 || !Number.isFinite(capturedAt) || capturedAt < Date.UTC(2000, 0, 1) || capturedAt > Date.now()) {
        await keepDraft();
      } else {
        try {
          await onAdd({ file, capturedAt, caption, signal: controller.signal });
        } catch (error) {
          if (controller.signal.aborted) throw error;
          await keepDraft();
          setAddOpen(false);
          resetEditor();
          return;
        }
        if (draftId) await drafts.discard(draftId);
      }
      setAddOpen(false);
      resetEditor();
    } catch (saveError) {
      setFormError(controller.signal.aborted
        ? '已取消上傳，未有新相片儲存。'
        : saveError instanceof Error && saveError.message
        ? saveError.message
        : '未能上傳相片，請檢查網絡、Storage Rules 同 CORS 設定。');
    } finally {
      if (uploadController.current === controller) uploadController.current = null;
      setSaving(false);
    }
  };

  const openEdit = () => {
    if (!viewing) return;
    const draft = drafts.items.find(item => item.id === 'caption-' + viewing.id);
    setEditCaption(draft?.kind === 'caption' ? draft.value : viewing.caption || '');
    setEditError('');
    setEditOpen(true);
  };

  const saveEdit = async () => {
    if (!viewing) return;
    setEditing(true);
    setEditError('');
    try {
      const id = 'caption-' + viewing.id;
      if (editCaption.length > 500) {
        await drafts.put({ kind: 'caption', id, value: editCaption });
      } else {
        try {
          await onUpdate(viewing, { caption: editCaption.trim() });
        } catch {
          await drafts.put({ kind: 'caption', id, value: editCaption });
          setEditOpen(false);
          return;
        }
        if (drafts.items.some(d => d.id === id)) await drafts.discard(id);
      }
      setEditOpen(false);
    } catch (saveError) {
      setEditError(saveError instanceof Error ? saveError.message : '未能儲存 caption，請再試。');
    } finally {
      setEditing(false);
    }
  };

  const confirmDelete = async () => {
    if (!viewing) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await onDelete(viewing);
      if (drafts.items.some(d => d.id === 'caption-' + viewing.id)) await drafts.discard('caption-' + viewing.id);
      setViewingId(null);
      setDeleteConfirm(false);
      setDeleteError('');
    } catch {
      setDeleteError('未能完成刪除；部分檔案可能已移除，但相片資料會保留方便你重試。');
    } finally {
      setDeleting(false);
    }
  };

  const moveViewer = (offset: number) => {
    if (viewingIndex < 0) return;
    const next = ordered[viewingIndex + offset];
    if (next) {
      setViewingId(next.id);
      setDeleteConfirm(false);
      setDeleteError('');
    }
  };

  return (
    <div className="page photos-page">
      <header className="page-header photo-page-header">
        <div><p className="eyebrow">PRIVATE FAMILY ALBUM</p><h1>{t('Kayla 相簿')}</h1><p>{t('相片同照顧紀錄分開，只限登入家庭成員查看。')}</p></div>
        <button type="button" className="primary-button photo-add-button" onClick={() => setAddOpen(true)} data-testid="open-photo-editor"><Icon name="plus" size={18} />{t('新增相片')}</button>
      </header>

      <div className="photo-privacy-note"><Icon name="shield" size={18} /><span>{t('相片先喺手機壓縮成私人 JPEG，再上傳到 Firebase Storage；唔會保存公開下載網址。')}</span></div>

      <DeviceDraftList items={drafts.items.flatMap(draft => draft.kind === 'photo' ? [{
        id: draft.id,
        label: draft.value.caption.slice(0, 60) || draft.value.file?.name || draft.value.date || t('新增相片'),
        open: () => {
          setDraftId(draft.id);
          setFile(draft.value.file);
          setDate(draft.value.date);
          setTime(draft.value.time);
          setCaption(draft.value.caption);
          setAddOpen(true);
        },
      }] : draft.kind === 'caption' ? [{
        id: draft.id, label: draft.value.slice(0, 60), open: () => {
          setViewingId(draft.id.slice('caption-'.length));
          setEditCaption(draft.value);
          setEditOpen(true);
        },
      }] : [])} />

      {error && <div className="form-error photo-page-error" role="alert"><Icon name="alert" size={18} />{t(error)}</div>}

      {loading ? (
        <div className="photo-loading"><span /><p>{t('載入私人相簿…')}</p></div>
      ) : groups.length ? groups.map(([groupDate, items]) => (
        <section className="photo-day" key={groupDate}>
          <div className="day-heading">
            <h2>{groupDate === todayDate ? t('今日') : groupDate === yesterdayDate ? t('昨日') : formatLongDate(inputsToTimestamp(groupDate, '12:00'), language)}</h2>
            <span>{t('{0} 張', items.length)}</span>
          </div>
          <div className="photo-grid">
            {items.map((photo) => (
              <button type="button" className="photo-card" key={photo.id} onClick={() => setViewingId(photo.id)} aria-label={t('查看{0}', photoAlt(photo, language, t))}>
                <PrivatePhotoImage photo={photo} variant="thumbnail" alt="" />
                <span className="photo-card-overlay"><time dateTime={new Date(photo.capturedAt).toISOString()}>{formatTime(photo.capturedAt)}</time>{photo.caption && <span>{photo.caption}</span>}</span>
              </button>
            ))}
          </div>
        </section>
      )) : (
        <div className="large-empty photo-empty">
          <img src={`${import.meta.env.BASE_URL}kayla-album.webp`} alt="" />
          <h2>{t('相簿仲係空嘅')}</h2>
          <p>{t('第一張相會喺你部電話先縮細同移除 EXIF／GPS 資料，之後先私人上傳。')}</p>
          <button type="button" className="primary-button" onClick={() => setAddOpen(true)}>{t('加入第一張相')}</button>
        </div>
      )}

      {addOpen && (
        <div className="modal-backdrop photo-editor-backdrop" role="presentation">
          <section ref={addDialogRef} className="photo-editor" role="dialog" aria-modal="true" aria-labelledby="photo-editor-title">
            <div className="sheet-handle" />
            <header className="photo-editor-header">
              <div><p className="eyebrow">NEW PHOTO</p><h2 id="photo-editor-title">{t('新增相片')}</h2></div>
              <button type="button" className="icon-button" onClick={closeAdd} disabled={saving} aria-label={t('關閉新增相片')}><Icon name="close" /></button>
            </header>

            <input ref={cameraInput} className="sr-only" type="file" accept="image/*" capture="environment" onChange={chooseFile} tabIndex={-1} />
            <input ref={galleryInput} className="sr-only" type="file" accept="image/*" onChange={chooseFile} tabIndex={-1} />

            <form noValidate className="photo-form" onSubmit={submit}>
              {file && previewUrl ? (
                <div className="photo-preview"><img src={previewUrl} alt={t('準備上傳嘅相片預覽')} /></div>
              ) : (
                <div className="photo-source-intro"><img src={`${import.meta.env.BASE_URL}kayla-album.webp`} alt="" /><strong>{t('影低開心時刻')}</strong><span>{t('每次先加入一張，方便改日期同寫說明。')}</span></div>
              )}

              <div className="photo-source-actions">
                <button type="button" className="photo-source-button" onClick={() => cameraInput.current?.click()} disabled={saving}><Icon name="camera" /><span><strong>{t('即時影相')}</strong><small>{t('開啟電話相機')}</small></span></button>
                <button type="button" className="photo-source-button" onClick={() => galleryInput.current?.click()} disabled={saving}><Icon name="image" /><span><strong>{t('相簿選擇')}</strong><small>{file ? t('重新選擇相片') : t('由電話揀相')}</small></span></button>
              </div>

              <div className="form-row two-columns photo-date-fields">
                <label className="field"><span>{t('拍攝日期')}</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
                <StepInput type="time" label={t('拍攝時間')} value={time} onChange={setTime} required />
              </div>
              <label className="field"><span>{t('相片說明（可留空）')}</span><textarea rows={2} value={caption} onChange={(event) => setCaption(event.target.value)} placeholder={t('例如：第一次返到屋企')} /></label>
              <p className="photo-processing-note">{t('上傳前會自動校正方向、縮至最長邊約 1920px，並移除原相嘅 EXIF／GPS metadata。')}</p>
              <p className="photo-processing-note">{t('未完成嘅相片草稿會保留原檔喺呢部裝置。')}</p>
              {formError && <div className="form-error" role="alert">{t(formError)}</div>}
              <div className="photo-save-actions">
                {saving && <button type="button" className="secondary-button" onClick={() => uploadController.current?.abort()}>{t('取消上傳')}</button>}
                <button type="submit" className="primary-button photo-save-button" disabled={saving}>{saving ? t('儲存中…') : !file ? t('儲存草稿') : t('儲存到私人相簿')}</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {viewing && (
        <div className="photo-viewer-backdrop" role="presentation">
          <section ref={viewerRef} className="photo-viewer" role="dialog" aria-modal="true" aria-label={t('查看相片')}>
            <header className="photo-viewer-header">
              <div><strong>{formatLongDate(viewing.capturedAt, language)}</strong><span>{formatTime(viewing.capturedAt)}</span></div>
              <button type="button" className="icon-button" onClick={closeViewer} disabled={deleting} aria-label={t('關閉相片')}><Icon name="close" /></button>
            </header>
            <PrivatePhotoImage photo={viewing} variant="full" alt={photoAlt(viewing, language, t)} className="photo-viewer-image" />
            <button type="button" className="photo-viewer-nav previous" onClick={() => moveViewer(-1)} disabled={viewingIndex <= 0} aria-label={t('上一張相')}><Icon name="chevron" /></button>
            <button type="button" className="photo-viewer-nav next" onClick={() => moveViewer(1)} disabled={viewingIndex >= ordered.length - 1} aria-label={t('下一張相')}><Icon name="chevron" /></button>
            <footer className="photo-viewer-footer">
              <div className="photo-viewer-caption"><p>{drafts.items.some(d => d.id === 'caption-' + viewing.id) ? t('本機草稿') : viewing.caption || t('冇相片說明')}</p><small>{t('由')} {viewing.createdByLabel || t('家庭成員')} {t('加入')}</small></div>
              {!deleteConfirm && <>
                <button type="button" className="photo-caption-edit-button" data-testid="edit-photo-caption" onClick={openEdit} aria-label={t('編輯相片 caption')}><Icon name="edit" size={16} />{t('編輯 caption')}</button>
                <button type="button" className="icon-button photo-delete-button" onClick={() => setDeleteConfirm(true)} aria-label={t('刪除相片')}><Icon name="trash" /></button>
              </>}
            </footer>
            {editOpen && (
              <section className="photo-caption-edit-panel" data-testid="photo-caption-editor" role="dialog" aria-modal="true" aria-labelledby="photo-caption-edit-title">
                <p id="photo-caption-edit-title">{t('編輯相片 caption')}</p>
                <textarea aria-label={t('相片 caption')} rows={3} value={editCaption} onChange={(event) => setEditCaption(event.target.value)} />
                {editError && <span className="form-error" role="alert">{t(editError)}</span>}
                <div>
                  <button type="button" className="secondary-button" disabled={editing} onClick={() => setEditOpen(false)}>{t('取消')}</button>
                  <button type="button" className="primary-button" data-testid="save-photo-caption" disabled={editing} onClick={saveEdit}>
                    {editing ? t('儲存中…') : t('儲存 caption')}
                  </button>
                </div>
              </section>
            )}

            {deleteConfirm && (
              <section ref={deleteDialogRef} className="photo-delete-confirm" role="alertdialog" aria-modal="true" aria-label={t('確認永久刪除相片')}>
                <p>{t('確定永久刪除呢張相？刪除後無法復原。')}</p>
                {deleteError && <span className="form-error">{t(deleteError)}</span>}
                <div><button type="button" className="secondary-button" onClick={closeDeleteConfirm} disabled={deleting}>{t('取消')}</button><button type="button" className="danger-button" onClick={confirmDelete} disabled={deleting}>{deleting ? t('刪除中…') : t('永久刪除')}</button></div>
              </section>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
