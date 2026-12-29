import { CreateJobTemplateRequest, WorkLineKind } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';

interface UsualJob {
  readonly name: TextKey;
  readonly lines: readonly (readonly [kind: WorkLineKind, text: TextKey, quantity: number])[];
}

/** What nearly every shop does every week, to begin with. Prices and brands are different everywhere. */
const USUAL_JOBS: readonly UsualJob[] = [
  {
    name: 'usual.oil',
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
    lines: [
      ['LABOR', 'usual.timingLabour', 4],
      ['PART', 'usual.timingKit', 1],
      ['PART', 'usual.waterPump', 1],
      ['PART', 'usual.coolant', 5],
    ],
  },
  { name: 'usual.tyres', lines: [['LABOR', 'usual.tyresLabour', 1]] },
  {
    name: 'usual.battery',
    lines: [
      ['LABOR', 'usual.batteryLabour', 0.5],
      ['PART', 'usual.batteryPart', 1],
    ],
  },
  {
    name: 'usual.airCon',
    lines: [
      ['LABOR', 'usual.airConLabour', 1],
      ['PART', 'usual.refrigerant', 500],
    ],
  },
  { name: 'usual.check', lines: [['LABOR', 'usual.checkLabour', 0.5]] },
];

/** The usual jobs in the active language, ready to be added. */
export function usualJobs(t: Texts['t']): CreateJobTemplateRequest[] {
  return USUAL_JOBS.map(({ name, lines }) => ({
    name: t(name),
    lines: lines.map(([kind, text, quantity]) => ({ kind, description: t(text), quantity })),
  }));
}
