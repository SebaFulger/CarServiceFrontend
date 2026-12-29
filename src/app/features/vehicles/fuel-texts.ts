import { Fuel } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';

/** In the order of how often they come into a shop here. */
export const FUEL_TEXTS: Record<Fuel, TextKey> = {
  DIESEL: 'vehicle.diesel',
  PETROL: 'vehicle.petrol',
  LPG: 'vehicle.lpg',
  HYBRID: 'vehicle.hybrid',
  PLUG_IN_HYBRID: 'vehicle.plugInHybrid',
  ELECTRIC: 'vehicle.electric',
  CNG: 'vehicle.cng',
  OTHER: 'vehicle.otherFuel',
};
