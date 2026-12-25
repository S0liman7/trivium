import { useState } from 'react';
import { Dialog } from '../ui/Dialog';
import { AccountForm } from './AccountForm';

/** Asks a guest to log in without leaving the page, so the seat map stays where it is. */
export function LoginDialog({ reason, onClose, onDone }: { reason: string; onClose: () => void; onDone: () => void }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  return (
    <Dialog title={mode === 'login' ? `Log in to ${reason}` : `Create an account to ${reason}`} onClose={onClose}>
      <AccountForm mode={mode} onMode={setMode} onDone={onDone} />
    </Dialog>
  );
}
