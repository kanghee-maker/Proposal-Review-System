import { NextResponse } from 'next/server';
import { accessDenied, getAccess } from '@/lib/accessSession';
import { getOrganizationChartAsync } from '@/lib/store';
import { reportSessions } from '@/lib/resultReportData';
import { supabase } from '@/lib/supabaseClient';
import { getManualVisibleIds, getManualReleasedIds } from '@/lib/manualReviewStore';
import { isManualSession } from '@/lib/manualReview';
import { buildStage0Progress } from '@/lib/stage0Progress';
import type { Evaluation, Proposal } from '@/lib/types';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

async function readRows(table: 'proposals' | 'evaluations', fields: string, sessionId: string) {
  const rows: any[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase.from(table).select(fields).eq('session_id', sessionId).order('id').range(offset, offset + 499);
    if (error || !data) throw new Error('진행현황을 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.');
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

export async function GET(request: Request) {
  const access = getAccess();
  if (access?.role !== 'department' && access?.role !== 'admin') return accessDenied(access);
  const sessionId = new URL(request.url).searchParams.get('session_id');
  if (!sessionId) return NextResponse.json({ error: '0차 평가 회차를 선택해 주세요.' }, { status: 400, headers });
  try {
    const session = (await reportSessions()).find(s => s.id === sessionId && (!s.stage || s.stage === 'STAGE_0'));
    if (!session) return NextResponse.json({ error: '0차 평가 회차를 찾을 수 없습니다.' }, { status: 404, headers });
    const [rawProposals, evaluations, organization, visible, released] = await Promise.all([
      readRows('proposals', 'id,session_id,assigned_office,assigned_department,is_duplicate', sessionId),
      readRows('evaluations', 'id,session_id,proposal_id,department_name,is_submitted', sessionId),
      getOrganizationChartAsync(),
      isManualSession(sessionId) ? getManualVisibleIds(sessionId) : Promise.resolve(null),
      isManualSession(sessionId) ? getManualReleasedIds(sessionId) : Promise.resolve(null)
    ]);
    const proposals = rawProposals.filter(p => !isManualSession(sessionId) || visible?.has(p.id))
      .map(p=>isManualSession(sessionId)&&!released?.has(p.id)?{...p,is_duplicate:'중복'}:p);
    return NextResponse.json(buildStage0Progress(session, proposals as Proposal[], evaluations as Evaluation[], organization.departments), { headers });
  } catch {
    return NextResponse.json({ error: '진행현황을 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.' }, { status: 503, headers });
  }
}
