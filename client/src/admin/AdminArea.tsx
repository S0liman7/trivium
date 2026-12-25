import { NavLink, Outlet } from 'react-router';
import { useAccount } from '../account/account';
import { ButtonLink } from '../ui/controls';
import { PageHeading } from '../ui/page';
import './admin.css';

const PAGES = [
  ['/admin', 'Overview'],
  ['/admin/trips', 'Trips'],
  ['/admin/bookings', 'Bookings'],
  ['/admin/stations', 'Stations'],
  ['/admin/routes', 'Routes'],
  ['/admin/trains', 'Trains'],
] as const;

/** Around every admin page. The server checks every request as well, so this only decides what to show. */
export function Component() {
  const { user } = useAccount();
  if (user?.role !== 'ADMIN') {
    return (
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-8 pb-16 sm:px-8 sm:pt-14">
        <PageHeading title="Only for administrators" />
        <p className="mt-4 text-lg">Log out, then log in with an administrator’s account.</p>
        <ButtonLink look="main" to="/" className="mt-6">
          Go to the start page
        </ButtonLink>
      </main>
    );
  }
  return (
    <>
      <nav aria-label="Administration" className="mx-auto w-full max-w-6xl px-4 pt-3 sm:px-8">
        <ul className="admin-nav">
          {PAGES.map(([address, name]) => (
            <li key={address}>
              <NavLink to={address} end={address === '/admin'}>
                {name}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </>
  );
}
