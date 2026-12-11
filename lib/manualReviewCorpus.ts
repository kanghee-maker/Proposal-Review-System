import 'server-only';
import corpus from '../data/manual-review-corpus.json';
import type { ReviewCorpus } from './manualReview';
// Imported only by authenticated server routes; never bundled in public client code.
export const manualCorpus = corpus as ReviewCorpus;
