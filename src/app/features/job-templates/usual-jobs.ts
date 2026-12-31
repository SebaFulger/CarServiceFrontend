import { CreateJobTemplateRequest, MaintenanceInterval, WorkLineKind } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';

interface UsualJob {
  readonly name: TextKey;
  /** Left out for work that depends on wear. */
  readonly maintenance?: MaintenanceInterval;
  readonly lines: readonly (readonly [kind: WorkLineKind, text: TextKey, quantity: number])[];
}

/**
 * What nearly every shop does every week, to begin with. Prices and brands are different everywhere, and what the book of
 * the car says about the intervals counts more than these (ADR 0022).
 */
const USUAL_JOBS: readonly UsualJob[] = [
  {
    name: 'usual.oil',
    maintenance: { intervalKm: 10_000, intervalMonths: 12 },
    lines: [
      ['LABOR', 'usual.oilLabour', 1],
      ['PART', 'usual.oilPart', 5],
      ['PART', 'usual.oilFilter', 1],
      ['PART', 'usual.airFilter', 1],
      ['PART', 'usual.cabinFilter', 1],
    ],
  },
  {
    name: 'usual.pads',
    lines: [
      ['LABOR', 'usual.padsLabour', 1],
      ['PART', 'usual.padsPart', 1],
    ],
  },
  {
    name: 'usual.discs',
    lines: [
      ['LABOR', 'usual.discsLabour', 1.5],
      ['PART', 'usual.discsPart', 2],
      ['PART', 'usual.padsPart', 1],
    ],
  },
  {
    name: 'usual.timing',
    // Early on purpose: too late costs an engine.
    maintenance: { intervalKm: 60_000, intervalMonths: 60 },
    lines: [
      ['LABOR', 'usual.timingLabour', 4],
      ['PART', 'usual.timingKit', 1],
      ['PART', 'usual.waterPump', 1],
      ['PART', 'usual.coolant', 5],
    ],
  },
  {
    name: 'usual.tyres',
    maintenance: { intervalMonths: 6 },
    lines: [['LABOR', 'usual.tyresLabour', 1]],
  },
  {
    name: 'usual.battery',
    lines: [
      ['LABOR', 'usual.batteryLabour', 0.5],
      ['PART', 'usual.batteryPart', 1],
    ],
  },
  {
    name: 'usual.airCon',
    maintenance: { intervalMonths: 24 },
    lines: [
      ['LABOR', 'usual.airConLabour', 1],
      ['PART', 'usual.refrigerant', 500],
    ],
  },
  {
    name: 'usual.brakeFluid',
    maintenance: { intervalMonths: 24 },
    lines: [
      ['LABOR', 'usual.brakeFluidLabour', 1],
      ['PART', 'usual.brakeFluidPart', 1],
    ],
  },
  { name: 'usual.check', lines: [['LABOR', 'usual.checkLabour', 0.5]] },
];

/** The usual jobs in the active language, ready to be added. */
export function usualJobs(t: Texts['t']): CreateJobTemplateRequest[] {
  return USUAL_JOBS.map(({ name, maintenance, lines }) => ({
    name: t(name),
    maintenance,
    lines: lines.map(([kind, text, quantity]) => ({ kind, description: t(text), quantity })),
  }));
}
