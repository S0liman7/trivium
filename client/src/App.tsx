import { useState } from 'react';
import { createBrowserRouter, Link, Outlet, ScrollRestoration, useLocation, useNavigate, useNavigation, useRouteError } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { AccountProvider, MembersOnly, useAccount } from './account/account';
import { HomePage } from './home/HomePage';
import { toApiError } from './lib/api';
import { Button, ButtonLink, Notice, TEXT_BUTTON } from './ui/controls';
import { Loading, PageHeading } from './ui/page';

// Only the home page is in the first download. The other pages load when they are opened.
const router = createBrowserRouter([
  {
    element: <Shell />,
    errorElement: <Broken />,
    hydrateFallbackElement: <Loading />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/search', lazy: () => import('./search/ResultsPage') },
      { path: '/trips/:id', lazy: () => import('./trip/TripPage') },
      { path: '/book/:step', lazy: () => import('./booking/BookingFlow') },
      { path: '/login', lazy: () => import('./account/LoginPage') },
      {
        element: <MembersOnly><Outlet /></MembersOnly>,
        children: [
          { path: '/bookings', lazy: () => import('./tickets/BookingsPage') },
          { path: '/bookings/:reference', lazy: () => import('./tickets/BookingPage') },
          {
            path: '/admin',
            lazy: () => import('./admin/AdminArea'),
            children: [
              { index: true, lazy: () => import('./admin/OverviewPage') },
              { path: 'trips', lazy: () => import('./admin/TripsPage') },
              { path: 'bookings', lazy: () => import('./admin/BookingsPage') },
              { path: 'stations', lazy: () => import('./admin/StationsPage') },
              { path: 'routes', lazy: () => import('./admin/RoutesPage') },
              { path: 'trains', lazy: () => import('./admin/TrainsPage') },
            ],
          },
        ],
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export function App() {
  return (
    <AccountProvider>
      <RouterProvider router={router} />
    </AccountProvider>
  );
}

function Shell() {
  const isLoading = useNavigation().state !== 'idle';
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:m-2 focus:bg-ink focus:px-4 focus:py-3 focus:text-enamel">
        Skip to the main part
      </a>
      {isLoading && <div aria-hidden="true" className="page-loading" />}
      <Header />
      <Outlet />
      <ScrollRestoration />
    </div>
  );
}

function Header() {
  const { user, logOut } = useAccount();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [problem, setProblem] = useState<string | null>(null);

  async function leave() {
    // First off this page: pages for members send a guest to the login page.
    await navigate('/');
    try {
      await logOut();
      setProblem(null);
    } catch (error) {
      setProblem(`You are still logged in. ${toApiError(error).message}`);
    }
  }

  return (
    <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 px-4 pt-3 sm:px-8 sm:pt-5">
      <Link to="/" className="inline-flex min-h-11 items-center font-sign text-2xl font-semibold sm:text-3xl">
        Trivium
      </Link>
      <nav aria-label="Account" className="flex items-center gap-x-5 text-lg">
        {user && <span className="hidden text-steel md:block">{user.name}</span>}
        {user?.role === 'ADMIN' && (
          <Link to="/admin" className={TEXT_BUTTON}>
            Admin
          </Link>
        )}
        {user && (
          <Link to="/bookings" className={TEXT_BUTTON}>
            My bookings
          </Link>
        )}
        {user && (
          <button type="button" className={TEXT_BUTTON} onClick={leave}>
            Log out
          </button>
        )}
        {user === null && pathname !== '/login' && (
          <Link to="/login" state={{ from: `${pathname}${search}` }} className={TEXT_BUTTON}>
            Log in
          </Link>
        )}
      </nav>
      {user && problem && (
        <div className="basis-full pt-3">
          <Notice>{problem}</Notice>
        </div>
      )}
    </header>
  );
}

function NotFound() {
  return (
    <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-8 sm:px-8 sm:pt-14">
      <PageHeading title="There is no page here" />
      <ButtonLink look="main" to="/" className="mt-6">
        Go to the start page
      </ButtonLink>
    </main>
  );
}

/** Shown when a page crashes or could not be downloaded. */
function Broken() {
  console.error(useRouteError());
  return (
    <main className="mx-auto max-w-6xl px-4 pt-14 sm:px-8">
      <h1 className="font-sign text-4xl font-semibold">This page could not be shown</h1>
      <p className="mt-3 text-lg">Check your connection, then load it again. Seats you chose are still on hold.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button look="main" onClick={() => location.reload()}>
          Load again
        </Button>
        <Button onClick={() => location.assign('/')}>Go to the start page</Button>
      </div>
    </main>
  );
}
