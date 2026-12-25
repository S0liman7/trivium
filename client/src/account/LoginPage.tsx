import { useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { PageHeading } from '../ui/page';
import { useAccount } from './account';
import { AccountForm } from './AccountForm';

export function Component() {
  const { user } = useAccount();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  // Only ever set by our own links, never read from the address bar.
  const { from = '/' } = (useLocation().state as { from?: string } | null) ?? {};
  if (user) return <Navigate to={from} replace />;

  const title = mode === 'login' ? 'Log in' : 'Create an account';
  return (
    <main id="main" className="mx-auto w-full max-w-md flex-1 px-4 pt-6 pb-16 sm:pt-12">
      <PageHeading title={title} className="mb-6" />
      <AccountForm mode={mode} onMode={setMode} onDone={() => {}} />
    </main>
  );
}
