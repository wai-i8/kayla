import { createContext, useContext, useEffect, useState } from 'react';
import type { AuthUser, BabyProfile, BabyRecord, ScheduleItemStateInput, FamilyTaskInput } from '../types';

type DeviceDraft = { id: string } & (
  | { kind: 'record'; value: BabyRecord }
  | { kind: 'profile'; value: BabyProfile }
  | { kind: 'schedule'; value: ScheduleItemStateInput }
  | { kind: 'task'; value: FamilyTaskInput }
  | { kind: 'caption'; value: string }
  | { kind: 'photo'; value: { file: File | null; date: string; time: string; caption: string } }
);

// A file can be kept alongside its unfinished caption without creating a public URL.
// Wait for transaction completion before closing a form or reporting a save.
function transact<T>(uid: string, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('kayla-drafts-' + uid, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('drafts', { keyPath: 'id' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('drafts', mode);
        const request = run(tx.objectStore('drafts'));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export function useDeviceDrafts(user: AuthUser | null) {
  const uid = user?.uid;
  const demo = user?.isDemo;
  const [state, setState] = useState<{ uid?: string; items: DeviceDraft[] }>({ items: [] });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setFailed(false);
    if (!uid || demo) {
      setState({ uid, items: [] });
    } else {
      transact<DeviceDraft[]>(uid, 'readonly', store => store.getAll()).then(
        items => { if (current) setState({ uid, items }); },
        () => { if (current) { setFailed(true); setState({ uid, items: [] }); } },
      );
    }
    return () => { current = false; };
  }, [uid, demo]);

  async function put(item: DeviceDraft) {
    if (!uid) throw new Error('需要先登入');
    if (!demo) await transact(uid, 'readwrite', store => store.put(item));
    setState(prev => prev.uid === uid ? { uid, items: [item, ...prev.items.filter(d => d.id !== item.id)] } : prev);
  }

  async function discard(id: string) {
    if (!uid) throw new Error('需要先登入');
    if (!demo) await transact(uid, 'readwrite', store => store.delete(id));
    setState(prev => prev.uid === uid ? { uid, items: prev.items.filter(d => d.id !== id) } : prev);
  }

  return { items: state.uid === uid ? state.items : [], loading: uid !== state.uid, failed, put, discard };
}

export const DraftContext = createContext<ReturnType<typeof useDeviceDrafts> | null>(null);
export function useDrafts() {
  return useContext(DraftContext)!;
}
