import { NextResponse } from 'next/server';
import { accessDenied, getAccess } from '@/lib/accessSession';
import { getEvaluationsAsync, getProposalsAsync, getSessionsAsync, saveEvaluationAsync } from '@/lib/store';
import { canReviewProposal, isAssignedDepartment, isAdditionalDuplicateProposal } from '@/lib/reviewAccess';
import { isProposalWithdrawn, WITHDRAWAL_READ_ONLY_MESSAGE } from '@/lib/proposalWithdrawals';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: Request) {
  const access = getAccess();
  if (access?.role !== 'admin' && access?.role !== 'department' && !(access?.role === 'recording' && access.stage === 'STAGE_0')) return accessDenied(access);
  const { searchParams } = new URL(req.url);
  const hasSessionParam = searchParams.has('session_id');
  const sessionId = searchParams.get('session_id');

  if (hasSessionParam && (!sessionId || !sessionId.trim())) {
    return NextResponse.json([], {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      }
    });
  }

  const proposalId = searchParams.get('proposal_id');

  let evals = await getEvaluationsAsync(sessionId || undefined);
  if (access.role === 'department') {
    const [proposals, sessions] = await Promise.all([getProposalsAsync(sessionId || undefined), getSessionsAsync()]);
    const scoped = proposals.some(p=>p.session_id.startsWith('session-manual-additional-'))
      ? await (await import('@/lib/manualReviewGate')).filterManualReleased(proposals) : proposals;
    const allowed = new Set(scoped.filter(p => isAssignedDepartment(p, access.department) &&
      sessions.some(s => s.id === p.session_id && (!s.stage || s.stage === 'STAGE_0'))).map(p => p.id));
    evals = evals.filter(e => allowed.has(e.proposal_id));
  }
  if (proposalId) {
    const found = evals.find(e => e.proposal_id === proposalId);
    return NextResponse.json(found || null, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      }
    });
  }

  return NextResponse.json(evals, {
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    }
  });
}

export async function POST(req: Request) {
  const access = getAccess();
  if (access?.role !== 'admin' && access?.role !== 'department') return accessDenied(access);
  try {
    const body = await req.json();
    if (typeof body.proposal_id !== 'string' || !body.proposal_id.trim() ||
        typeof body.session_id !== 'string' || !body.session_id.trim()) {
      return NextResponse.json({ success: false, error: 'Missing required fields' }, { status: 400 });
    }

    const [sessions, proposals] = await Promise.all([getSessionsAsync(), getProposalsAsync(body.session_id)]);
    const session = sessions.find(s => s.id === body.session_id && (!s.stage || s.stage === 'STAGE_0'));
    const proposal = proposals.find(p => p.id === body.proposal_id && p.session_id === body.session_id);
    if (!proposal || !session || (access.role === 'department' && !isAssignedDepartment(proposal, access.department))) return accessDenied(access);
    if (isProposalWithdrawn(proposal)) return NextResponse.json({ success: false, error: WITHDRAWAL_READ_ONLY_MESSAGE }, { status: 409 });
    if(isAdditionalDuplicateProposal(proposal)) return NextResponse.json({success:false,error:'중복제안은 조회만 가능하며 평가 입력·수정·제출을 할 수 없습니다.'},{status:409});
    if (!canReviewProposal(session, proposal)) return NextResponse.json({ success: false, error: '이 회차는 조회 전용입니다. 추가제안 심사 회차를 선택해 주세요.' }, { status: 409 });
    if (session.id.startsWith('session-manual-additional-') && !(await (await import('@/lib/manualReviewStore')).getManualReleasedIds(session.id))?.has(proposal.id)) {
      return NextResponse.json({success:false,error:'관리자 검수 통과 및 0차 전달 확인 전에는 평가할 수 없습니다.'},{status:409});
    }
    const answers = body.answers;
    if (!answers || typeof answers !== 'object' || Array.isArray(answers) ||
        typeof answers.opinion !== 'string' || !['', 'Yes', 'No'].includes(answers.result) ||
        (body.is_submitted && (!['Yes', 'No'].includes(answers.result) || !answers.opinion.trim()))) {
      return NextResponse.json({ success: false, error: '수용 여부와 부서 검토의견을 확인해 주세요.' }, { status: 400 });
    }

    const evaluation = {
      id: `eval-${body.proposal_id}`,
      proposal_id: body.proposal_id,
      session_id: body.session_id,
      department_name: proposal.assigned_department,
      evaluator_name: access.role === 'department' ? `${access.department} 평가자` : body.evaluator_name || '관리자',
      answers,
      is_submitted: Boolean(body.is_submitted),
      submitted_at: body.is_submitted ? new Date().toISOString() : undefined,
      updated_at: new Date().toISOString()
    };

    await saveEvaluationAsync(evaluation);
    return NextResponse.json({ success: true, evaluation });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
