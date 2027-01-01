import { HttpContextToken } from '@angular/common/http';

/** Set on what the queue asks the server itself. It must neither end up in the queue again nor hear from the copy. */
export const FROM_OUTBOX = new HttpContextToken(() => false);
