import { useState } from 'react';
import { NextTrains } from '../board/NextTrains';
import type { Departures, Timetable } from '../lib/api';
import { useLive } from '../lib/useLive';
import { FirstSearch } from '../search/FirstSearch';
import { firstSearch } from '../search/search-url';
import type { Search } from '../search/search-url';
import { PageHeading } from '../ui/page';
import { Walk } from './Walk';

export function HomePage() {
  const live = useLive<Timetable>('/stations');
  const timetable = live.data;
  const [search, setSearch] = useState<Search | null>(null);
  const { from, passengers } = search ?? (timetable ? firstSearch(timetable) : { from: '', passengers: 1 });
  const station = timetable?.stations.find((one) => one.code === from) ?? null;
  const next = useLive<Departures>(station && `/departures?station=${station.code}&limit=7`, 30);

  return (
    <main id="main" className="flex flex-1 flex-col">
      <WorldMap />
      <div className="mx-auto w-full max-w-6xl px-4 pt-6 pb-8 sm:px-8 sm:pt-10 sm:pb-10">
        <PageHeading title="Trivium" className="mb-7 max-w-[13ch] text-5xl! leading-[0.95]! sm:mb-10 sm:max-w-none sm:text-7xl!">
          Choose your train, then your exact seat
        </PageHeading>
        <FirstSearch live={live} onChange={setSearch} />
      </div>
      <Walk station={station} departures={next.data?.departures ?? null} passengers={passengers} />
      <div className="platform-edge" aria-hidden="true" />
      <div className="on-board min-h-[36rem] flex-1 bg-board text-lamp">
        {timetable && <NextTrains live={next} from={station?.city ?? ''} stations={timetable.stations} passengers={passengers} />}
      </div>
    </main>
  );
}

/** The whole world behind the page, with Türkiye where the eye falls first. */
const WorldMap = () => <div aria-hidden="true" className="world" />;
