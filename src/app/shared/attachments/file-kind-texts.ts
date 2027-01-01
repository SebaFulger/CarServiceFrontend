import { AttachmentKind } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';

export const FILE_KIND_TEXTS: Record<AttachmentKind, TextKey> = {
  BEFORE: 'files.before',
  AFTER: 'files.after',
  OTHER: 'files.other',
};
