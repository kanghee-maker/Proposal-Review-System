import type { ReviewEvent } from '@/lib/manualReview';
export async function loadReviewEvents():Promise<ReviewEvent[]> {
  const events:ReviewEvent[]=[];let cursor='',cutoff='';
  for(;;) {
    const r=await fetch('/api/manual-review?'+new URLSearchParams({cursor,cutoff}),{cache:'no-store'});const data=await r.json();
    if(!r.ok)throw new Error(data.error||'검수 이력 조회 실패');
    events.push(...data.events);if(!data.hasMore)return events;
    if(!data.cursor||data.cursor===cursor)throw new Error('검수 이력 페이지 연결 확인이 필요합니다.');
    cursor=data.cursor;cutoff=data.cutoff;
  }
}
