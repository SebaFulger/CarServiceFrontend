/** What a Romanian plate begins with. */
export const COUNTIES: readonly string[] = (
  'AB AG AR B BC BH BN BR BT BV BZ CJ CL CS CT CV DB DJ GJ GL GR ' +
  'HD HR IF IL IS MH MM MS NT OT PH SB SJ SM SV TL TM TR VL VN VS'
).split(' ');
const ROMANIAN_PLATE = new RegExp(`^(${COUNTIES.join('|')})(\\d{2,3})([A-Z]{3})$`);

/** Plates are stored without spaces. Romanian ones get theirs back, all others are shown as stored. */
export function formatPlate(plate: string): string {
  return plate.replace(ROMANIAN_PLATE, '$1 $2 $3');
}

/** Finds out whether a text that someone typed is a Romanian plate, however they spaced it. */
export function readPlate(typed: string): string | undefined {
  const plate = typed.toUpperCase().replace(/[\s.-]/g, '');
  return ROMANIAN_PLATE.test(plate) ? formatPlate(plate) : undefined;
}
