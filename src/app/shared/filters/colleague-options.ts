import { UserPage } from '../../core/api/models';
import { Texts } from '../../core/i18n/texts';

/** The team for a menu. Whoever can no longer sign in is marked, because their work stays. */
export function colleagueOptions(team: UserPage | undefined, t: Texts['t']) {
  return (team?.items ?? []).map(({ id, fullName, active }) => ({
    id,
    name: active ? fullName : t('work.inactive', { name: fullName }),
  }));
}
