import { setTimeout } from 'node:timers/promises';
import { BrowserContext } from '@playwright/test';
import { containerOf, docker } from './containers';
import { SITE } from './stack';

/** Starts a container that was stopped or killed, and waits until the site answers again. */
export async function startApi(): Promise<void> {
  await docker('start', await containerOf('api'));
  const deadline = Date.now() + 120_000;
  while (!(await fetch(`${SITE}/api/v1/auth/csrf`).catch(() => undefined))?.ok) {
    if (Date.now() > deadline) {
      throw new Error('The API has not come back');
    }
    await setTimeout(500);
  }
}

/** The one clock of the API and the browsers that follow it. Needs e2e/week/compose.yaml. */
export class Clock {
  private readonly followers: BrowserContext[] = [];
  private offset = 0;

  /**
   * Starts the API at a time, which may be before the last one. While it runs, its clock only goes forward: a job that has
   * run on a day in May would wait for that day in March.
   */
  static async startingAt(day: string, time: string): Promise<Clock> {
    const clock = new Clock();
    const api = await containerOf('api');
    await docker('stop', api);
    await clock.set(day, time);
    await startApi();
    return clock;
  }

  async follow(context: BrowserContext): Promise<void> {
    await context.clock.install({ time: this.now() });
    this.followers.push(context);
  }

  async moveTo(day: string, time: string): Promise<void> {
    await this.set(day, time);
    await Promise.all(
      this.followers.map(async (context) => context.clock.setSystemTime(this.now())),
    );
  }

  /** Three turns of the jobs that plan and send. Nothing says that they had nothing to do, so this only waits. */
  async letTheJobsRun(): Promise<void> {
    await setTimeout(7000);
  }

  private async set(day: string, time: string): Promise<void> {
    this.offset = inBucharest(day, time) - Date.now();
    const seconds = Math.round(this.offset / 1000);
    const write = `echo ${seconds < 0 ? '' : '+'}${seconds} >/clock/offset`;
    await docker('exec', await containerOf('clock'), 'sh', '-c', write);
    // It is read again after a second. Then Tomcat finds that its idle connections are too old, and closes them: a request
    // in that moment would be a 502.
    await setTimeout(4000);
  }

  private now(): number {
    return Date.now() + this.offset;
  }
}

/** The moment at which the clocks in Bucharest say this. */
function inBucharest(day: string, time: string): number {
  const shown = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Bucharest',
    dateStyle: 'short',
    timeStyle: 'short',
  });
  const found = ['+02:00', '+03:00']
    .map((zone) => Date.parse(`${day}T${time}:00${zone}`))
    .find((moment) => shown.format(moment) === `${day} ${time}`);
  if (found === undefined) {
    throw new Error(`There is no ${time} in Bucharest on ${day}`);
  }
  return found;
}
