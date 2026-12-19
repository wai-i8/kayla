import { useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider';
import { useDrafts } from '../hooks/useDeviceDrafts';

interface Props {
  items: { id: string; label: string; open: () => void }[];
}

export function DeviceDraftList({ items }: Props) {
  const { t } = useLanguage();
  const { discard } = useDrafts();
  const [error, setError] = useState(false);
  if (!items.length) return null;

  const remove = async (id: string) => {
    if (!window.confirm(t('確定刪除呢份本機草稿？'))) return;
    try {
      await discard(id);
      setError(false);
    } catch {
      setError(true);
    }
  };

  return (
    <section className="device-drafts">
      <strong>{t('本機草稿')}</strong>
      <small>{t('草稿只儲存喺呢部裝置，未同步。')}</small>
      <small>{t('只儲存喺呢部裝置嘅草稿會喺清除網站資料後消失。')}</small>
      {items.map(item => <div key={item.id}>
        <button type="button" className="text-button" onClick={item.open}>{item.label} · {t('繼續修改')}</button>
        <button type="button" className="text-button" onClick={() => remove(item.id)}>{t('刪除草稿')}</button>
      </div>)}
      {error && <p role="alert">{t('未能刪除本機草稿。')}</p>}
    </section>
  );
}
