import { useCallback, useState } from 'react';
import { deleteMyAccount, exportMyData } from '../../services/repositories/auth';
import { clearPendingNight } from '../pendingNight';

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** A player's rights over their data: take a copy, or delete the account for good. */
export function useAccountData(onDeleted: () => void) {
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null);
  const [error, setError] = useState('');

  const exportData = useCallback(async () => {
    setBusy('export'); setError('');
    const r = await exportMyData();
    setBusy(null);
    if (r.ok) download('asterlit-my-data.json', r.data);
    else setError('Couldn’t get your data. Try again in a moment.');
  }, []);

  const deleteAccount = useCallback(async () => {
    setBusy('delete'); setError('');
    const r = await deleteMyAccount();
    setBusy(null);
    if (!r.ok) return setError('Couldn’t delete your account. Nothing was changed: try again in a moment.');
    clearPendingNight();
    onDeleted();
  }, [onDeleted]);

  return { busy, error, exportData, deleteAccount };
}
