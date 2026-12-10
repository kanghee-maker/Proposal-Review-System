// Preserve the three existing review rounds without rewriting their DB records.
export const LOCKED_REVIEW_SESSION_IDS: readonly string[] = [
  'session-1793120018279',
  'session-stage1-1793970010694',
  'session-contest-2026',
];

export const REVIEW_READ_ONLY_MESSAGE = '심사가 종료되어 조회만 가능합니다. 점수·의견 수정, 제출 취소 및 초기화는 할 수 없습니다.';

export function isLockedReviewSession(id: string | null | undefined): boolean {
  return Boolean(id && LOCKED_REVIEW_SESSION_IDS.includes(id));
}
