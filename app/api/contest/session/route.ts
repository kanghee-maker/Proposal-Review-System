import { NextResponse } from 'next/server';
import { isLockedReviewSession, REVIEW_READ_ONLY_MESSAGE } from '@/lib/reviewLock';
import { accessDenied, getAccess } from '@/lib/accessSession';
import {
  assignContestProposalFromSourceAsync,
  ensureContestSessionAsync,
  getDefaultContestCriteria,
  getProposalsAsync,
  getSessionsAsync,
  updateProposalAsync
} from '@/lib/store';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const noStore = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  const access = getAccess();
  if (!access || access.role === 'stats' || access.role === 'judge') return accessDenied(access);

  try {
    const sessions = (await getSessionsAsync()).filter(s => s.stage === 'CONTEST');
    return NextResponse.json(sessions.map(s => ({ ...s, criteria: getDefaultContestCriteria() })), { headers: noStore });
  } catch (error) {
    console.error('Contest session load failed:', error);
    return NextResponse.json(
      { success: false, error: '우수제안발표대회 심사 회차를 불러오지 못했습니다.' },
      { status: 503, headers: noStore }
    );
  }
}

export async function POST(req: Request) {
  const access = getAccess();
  if (access?.role !== 'admin') return accessDenied(access);

  try {
    if ((await getSessionsAsync()).some(s => s.stage === 'CONTEST' && isLockedReviewSession(s.id))) {
      return NextResponse.json({ success: false, error: REVIEW_READ_ONLY_MESSAGE }, { status: 409, headers: noStore });
    }
    const body = await req.json();

    if (body.action === 'assign_source') {
      const { contest_proposal_id: contestProposalId, source_proposal_id: sourceProposalId } = body;
      if (typeof contestProposalId !== 'string' || typeof sourceProposalId !== 'string') {
        return NextResponse.json({ success: false, error: '대상 슬롯과 연결할 제안을 선택해 주세요.' }, { status: 400, headers: noStore });
      }
      const updated = await assignContestProposalFromSourceAsync(contestProposalId, sourceProposalId);
      if (!updated) {
        return NextResponse.json({ success: false, error: '선택한 제안을 찾을 수 없습니다.' }, { status: 404, headers: noStore });
      }
      return NextResponse.json({ success: true, proposal: updated }, { headers: noStore });
    }

    if (body.action === 'update_slot') {
      const { proposal_id: proposalId, title, proposer_name, assigned_office, assigned_department, category, background, content, expected_effect } = body;
      if (typeof proposalId !== 'string' || !proposalId) {
        return NextResponse.json({ success: false, error: '수정할 제안 ID가 필요합니다.' }, { status: 400, headers: noStore });
      }
      const existing = (await getProposalsAsync()).find(p => p.id === proposalId);
      if (!existing) {
        return NextResponse.json({ success: false, error: '해당 제안을 찾을 수 없습니다.' }, { status: 404, headers: noStore });
      }
      const updated = {
        ...existing,
        title: typeof title === 'string' && title.trim() ? title.trim() : existing.title,
        proposer_name: typeof proposer_name === 'string' ? proposer_name.trim() : existing.proposer_name,
        assigned_office: typeof assigned_office === 'string' && assigned_office.trim() ? assigned_office.trim() : existing.assigned_office,
        assigned_department: typeof assigned_department === 'string' && assigned_department.trim() ? assigned_department.trim() : existing.assigned_department,
        category: typeof category === 'string' && category.trim() ? category.trim() : existing.category,
        background: typeof background === 'string' ? background : existing.background,
        content: typeof content === 'string' ? content : existing.content,
        expected_effect: typeof expected_effect === 'string' ? expected_effect : existing.expected_effect
      };
      await updateProposalAsync(updated);
      return NextResponse.json({ success: true, proposal: updated }, { headers: noStore });
    }

    const ensured = await ensureContestSessionAsync();
    return NextResponse.json({ success: true, session: ensured }, { headers: noStore });
  } catch (error) {
    console.error('Contest session update failed:', error);
    return NextResponse.json({ success: false, error: '처리 중 오류가 발생했습니다.' }, { status: 500, headers: noStore });
  }
}
