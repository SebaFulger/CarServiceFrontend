import { LegalDocumentKind } from '../../core/api/models';
import { TextKey } from '../../core/i18n/text-key';

/** Where each text is, and what its link says. The addresses are in the contract. */
export const LEGAL_PAGES: Record<
  LegalDocumentKind,
  { readonly address: string; readonly name: TextKey }
> = {
  TERMS: { address: '/terms', name: 'legal.terms' },
  PRIVACY: { address: '/privacy', name: 'legal.privacy' },
  DATA_PROCESSING: { address: '/data-processing', name: 'legal.dataProcessing' },
  COOKIES: { address: '/cookies', name: 'legal.cookies' },
};

export const LEGAL_DOCUMENTS = Object.keys(LEGAL_PAGES) as LegalDocumentKind[];
