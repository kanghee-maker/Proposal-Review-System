import 'server-only';
import saved from '../data/manual-review-ai.json';
import { manualCorpus } from './manualReviewCorpus';
import type { ReviewDecision } from './manualReview';
// Saved advisory drafts are separate from authoritative administrator event history.
export const manualAIReviews: Record<string, ReviewDecision> = saved.corpusVersion === manualCorpus.version ? saved.suggestions as Record<string, ReviewDecision> : {};
