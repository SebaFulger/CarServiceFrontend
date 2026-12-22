import { Role } from '../api/models';
import { TextKey } from './text-key';

export const ROLE_TEXTS: Record<Role, TextKey> = {
  OWNER: 'role.owner',
  MECHANIC: 'role.mechanic',
  READ_ONLY: 'role.readOnly',
};
