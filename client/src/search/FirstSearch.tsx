import type { Timetable } from '../lib/api';
import { stationToday } from '../lib/format';
import type { Live } from '../lib/useLive';
import { Notice } from '../ui/controls';
import { SearchForm } from './SearchForm';
import { firstSearch } from './search-url';
import type { Search } from './search-url';

type Props = { live: Pick<Live<Timetable>, 'data' | 'error'>; onChange?: (search: Search) => void };

/** The form before anybody has searched. It has its place from the start, and works once the stations are here. */
export function FirstSearch({ live: { data, error }, onChange }: Props) {
  if (!data && error) return <Notice>{error.message}</Notice>;
  const timetable = data ?? { stations: [], today: stationToday(), lastDate: stationToday() };
  return (
    <>
      {!data && <p role="status" className="sr-only">Loading the stations…</p>}
      <div inert={!data} className="inert:opacity-50">
        <SearchForm key={data ? 'ready' : 'waiting'} timetable={timetable} start={firstSearch(timetable)} onChange={onChange} />
      </div>
    </>
  );
}
