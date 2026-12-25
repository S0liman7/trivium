import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { post } from '../lib/api';
import type { ApiError, User } from '../lib/api';
import { useLive } from '../lib/useLive';
import { Notice } from '../ui/controls';
import { Loading } from '../ui/page';

export type Credentials = { name?: string; email: string; password: string };

type Account = {
  /** `undefined` until the server has told us, `null` for a guest. */
  user: User | null | undefined;
  /** Why the server has not told us yet. */
  problem: ApiError | null;
  logIn: (credentials: Credentials) => Promise<void>;
  register: (credentials: Credentials) => Promise<void>;
  logOut: () => Promise<void>;
  /** Call this when the server says the login has ended. */
  sessionEnded: () => void;
};

const AccountContext = createContext<Account | null>(null);

export function useAccount(): Account {
  const account = useContext(AccountContext);
  if (!account) throw new Error('useAccount needs an AccountProvider around it.');
  return account;
}

export function AccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const session = useLive<{ user: User | null }>('/auth/session');
  useEffect(() => {
    if (session.data) setUser(session.data.user);
  }, [session.data]);

  const logIn = useCallback(async (credentials: Credentials) => {
    setUser((await post<{ user: User }>('/auth/login', credentials)).user);
  }, []);
  const register = useCallback(async (credentials: Credentials) => {
    setUser((await post<{ user: User }>('/auth/register', credentials)).user);
  }, []);
  const logOut = useCallback(async () => {
    await post('/auth/logout');
    sessionStorage.clear(); // names and seats typed by this person
    setUser(null);
  }, []);
  const sessionEnded = useCallback(() => setUser(null), []);

  const problem = session.error;
  const account = useMemo(
    () => ({ user, problem, logIn, register, logOut, sessionEnded }),
    [user, problem, logIn, register, logOut, sessionEnded],
  );
  return <AccountContext value={account}>{children}</AccountContext>;
}

/** Sends guests to the login page, and brings them back afterwards. */
export function MembersOnly({ children }: { children: ReactNode }) {
  const { user, problem } = useAccount();
  const location = useLocation();
  if (user === undefined) {
    return <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 pt-8 sm:px-8">{problem ? <Notice>{problem.message}</Notice> : <Loading />}</main>;
  }
  if (user === null) return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  return children;
}
