import { getManualReleasedIds } from './manualReviewStore';
import { isManualSession } from './manualReview';
import type { Proposal } from './types';
export async function filterManualReleased(proposals:Proposal[]):Promise<Proposal[]> {
  const allowed=new Map<string,Set<string>>();
  for(const sid of Array.from(new Set(proposals.filter(p=>isManualSession(p.session_id)).map(p=>p.session_id)))) {
    allowed.set(sid,(await getManualReleasedIds(sid))||new Set());
  }
  return proposals.filter(p=>!isManualSession(p.session_id)||allowed.get(p.session_id)?.has(p.id));
}
