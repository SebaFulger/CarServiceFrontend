import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen } from '@testing-library/dom';
import { loseConnection, nextRequest } from '../../testing/api';
import { eventually } from '../../testing/eventually';
import { FakePhone } from '../../testing/fake-phone';
import { textOf } from '../../testing/open-app';
import { arriveAt, install, letIn, openPhoneApp } from '../../testing/open-phone-app';
import { APPOINTMENT, RECORD, VEHICLE } from '../../testing/records';
import { Appointment } from '../core/api/models';

const IOANA = { id: 'user-ioana', fullName: 'Ioana Șerban' };

/** Monday, five to seven in the evening in Romania. */
const EVENING = Date.parse('2027-01-11T16:55:00Z');
const TEN_TO_EIGHT = Date.parse('2027-01-12T05:50:00Z');

const at = (day: string, startTime: string, endTime: string): Appointment => ({
  ...APPOINTMENT,
  id: `on-${day}`,
  day,
  startTime,
  endTime,
  mechanic: IOANA,
});

const COPY = {
  complete: true,
  vehicles: [VEHICLE],
  serviceRecords: [
    { ...RECORD, id: 'job-1', status: 'IN_PROGRESS', serviceDate: '2027-01-08', mechanic: IOANA },
    { ...RECORD, id: 'job-2', status: 'DONE', serviceDate: '2027-01-11', mechanic: IOANA },
  ],
  jobTemplates: [],
  appointments: [
    at('2027-01-11', '10:00', '11:00'),
    at('2027-01-12', '08:00', '09:00'),
    at('2027-01-13', '14:00', '15:00'),
  ],
};

const phone = new FakePhone('android');

/** The day begins where there is no signal, with what the phone has got the evening before (ADR 0027). */
describe('the page of the day in the cellar', () => {
  let losing: ReturnType<typeof setInterval> | undefined;

  beforeEach(async () => {
    phone.reset();
    vi.spyOn(Date, 'now').mockReturnValue(EVENING);
    install(phone, 'refresh-1');
    phone.keep('lock.user-ioana', 'off');
    await openPhoneApp();
    await letIn();
    const copy = await nextRequest('GET', '/api/v1/offline-copy');
    copy.flush(COPY, { headers: { ETag: '"one"', Date: new Date(EVENING).toUTCString() } });
    await eventually(() => {
      expect([...phone.files.keys()].some((path) => path.includes('/person.'))).toBe(true);
    });
  });

  afterEach(() => {
    clearInterval(losing);
    document.body.replaceChildren();
  });

  /** The app is started again, and whatever it asks for from now on is lost. */
  async function startWithoutSignal(now: number): Promise<void> {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    losing = setInterval(() => {
      TestBed.inject(HttpTestingController)
        .match(() => true)
        .filter(({ cancelled }) => !cancelled)
        .forEach(loseConnection);
    }, 5);
    await openPhoneApp();
    await arriveAt('/today');
  }

  const heading = async () => textOf(await screen.findByRole('heading', { level: 1 }));
  const times = () => [...document.querySelectorAll('app-appointment-row .when')].map(textOf);

  it('shows the new day and who comes today, without any numbers', async () => {
    await startWithoutSignal(TEN_TO_EIGHT);

    expect(await screen.findByRole('link', { name: 'Începe lucrarea' })).toBeTruthy();
    expect(await heading()).toBe('Marți, 12 ianuarie');
    expect(times()).toEqual(['08:00–09:00']);
    expect(document.querySelectorAll('app-open-work li')).toHaveLength(1);
    expect(screen.getByText('Fără semnal. Date din 11 ian. 2027, 18:55.')).toBeTruthy();
    expect(screen.queryByText(/de sunat|terminat/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('goes on to the next day by itself, and says how old it is', async () => {
    const minutes: (() => void)[] = [];
    const { setInterval: real } = globalThis;
    vi.spyOn(globalThis, 'setInterval').mockImplementation(((work: () => void, ms?: number) =>
      ms === 60_000 ? minutes.push(work) : real(work, ms)) as typeof setInterval);
    await startWithoutSignal(Date.parse('2027-01-11T21:59:30Z'));
    await eventually(() => {
      expect(times()).toEqual(['10:00–11:00']);
    });
    expect(await heading()).toBe('Luni, 11 ianuarie');
    expect(screen.getByText('Fără semnal. Date de la 18:55.')).toBeTruthy();

    // Half a minute after midnight in Romania. In UTC it is still Monday.
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-01-11T22:00:30Z'));
    for (const minute of minutes) {
      minute();
    }

    await eventually(() => {
      expect(times()).toEqual(['08:00–09:00']);
    });
    expect(await heading()).toBe('Marți, 12 ianuarie');
    expect(screen.getByText('Fără semnal. Date din 11 ian. 2027, 18:55.')).toBeTruthy();
  });
});
