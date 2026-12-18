import { NextResponse } from 'next/server';
import { accessDenied, getAccess } from '@/lib/accessSession';
import { reportSessions } from '@/lib/resultReportData';
import { supabase } from '@/lib/supabaseClient';
import { DEFAULT_STAGE1_JUDGES } from '@/lib/types';
import { isExcludedProposal } from '@/lib/proposalSources';
import { canReviewSession } from '@/lib/reviewAccess';
import { buildStage1Progress } from '@/lib/stage1Progress';
import type { Stage1ProgressProposal, Stage1ProgressSubmission } from '@/lib/stage1Progress';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
async function readRows(table: 'proposals' | 'evaluations', sessionId: string) {
  const rows: any[] = []; let lastId = '';
  for (;;) {
    let query = supabase.from(table).select(table === 'proposals' ? 'id,session_id,board_no' : 'id,session_id,proposal_id,evaluator_name,is_submitted').eq('session_id', sessionId).order('id').limit(500);
    if (table === 'evaluations') query = query.like('id', 'stage1-score-%').eq('is_submitted', true);
    if (lastId) query = query.gt('id', lastId);
    const { data, error } = await query;
    if (error || !data) throw new Error('진행현황 조회 실패');
    rows.push(...data);
    if (data.length < 500) return rows;
    const nextId = (data[data.length - 1] as unknown as { id: unknown }).id;
    if (typeof nextId !== 'string' || !nextId || nextId <= lastId) throw new Error('진행현황 조회 순서 확인 필요');
    lastId = nextId;
  }
}
export async function GET(request: Request) {
  const access = getAccess();
  if (access?.role !== 'judge' && access?.role !== 'admin') return accessDenied(access);
  const sessionId = new URL(request.url).searchParams.get('session_id');
  if (!sessionId) return NextResponse.json({ error: '1차 심사 회차를 선택해 주세요.' }, { status: 400, headers });
  try {
    const session = (await reportSessions()).find(s => s.id === sessionId && s.stage === 'STAGE_1');
    if (!session) return NextResponse.json({ error: '1차 심사 회차를 찾을 수 없습니다.' }, { status: 404, headers });
    if (access.role === 'judge' && !(session.judges ?? DEFAULT_STAGE1_JUDGES).some(j => j.name === access.judge)) return accessDenied(access);
    const [proposals, submissions] = await Promise.all([readRows('proposals', sessionId), readRows('evaluations', sessionId)]);
    return NextResponse.json(buildStage1Progress(session, proposals.filter(p => !isExcludedProposal(p)) as Stage1ProgressProposal[], submissions as Stage1ProgressSubmission[], { judgeName: access.role === 'judge' ? access.judge : undefined, readOnly: !canReviewSession(session) }), { headers });
  } catch {
    return NextResponse.json({ error: '1차 진행현황을 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.' }, { status: 503, headers });
  }
}
