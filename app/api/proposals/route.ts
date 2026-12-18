import { getProposalTransfers, saveProposalTransfer } from '@/lib/proposalTransfers';
import { isLockedReviewSession, REVIEW_READ_ONLY_MESSAGE } from '@/lib/reviewLock';
import { NextResponse } from 'next/server';
import { attachStage0Reviews, getProposalsAsync, getSessionsAsync, updateProposalAsync } from '@/lib/store';
import { accessDenied, getAccess } from '@/lib/accessSession';
import { attachContestPresentations } from '@/lib/contestPresentations';
import { canReviewProposal, canReviewSession, isAssignedDepartment } from '@/lib/reviewAccess';
import { isProposalWithdrawn, WITHDRAWAL_READ_ONLY_MESSAGE } from '@/lib/proposalWithdrawals';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: Request) {
  const access = getAccess();
  if (!access || access.role === 'stats') return accessDenied(access);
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

  const proposalId = searchParams.get('id');
  const department = searchParams.get('department');
  const status = searchParams.get('status');
  const search = searchParams.get('search');

  let list;
  try {
    const [proposals, transfers, sessions] = await Promise.all([
      getProposalsAsync(sessionId || undefined), getProposalTransfers(), getSessionsAsync()
    ]);
    const judgeSessions = new Set(sessions.filter(s => s.stage === 'STAGE_1').map(s => s.id));
    const contestSessions = new Set(sessions.filter(s => s.stage === 'CONTEST').map(s => s.id));
    const scoped = access.role === 'department' && proposals.some(p=>p.session_id.startsWith('session-manual-additional-'))
      ? await (await import('@/lib/manualReviewGate')).filterManualReleased(proposals) : proposals;
    const annotated = scoped.some(p=>p.session_id.startsWith('session-manual-additional-'))
      ? await (await import('@/lib/manualReviewGate')).attachManualReviewDetails(scoped) : scoped;
    const visible = annotated.map(p => ({ ...p, ...transfers[p.id] })).filter(p => {
      if (access.role === 'department' && (!isAssignedDepartment(p, access.department) ||
          !sessions.some(s => s.id === p.session_id && (!s.stage || s.stage === 'STAGE_0')))) return false;
      if (access.role === 'judge' && !judgeSessions.has(p.session_id)) return false;
      if (access.role === 'contest_judge' && !contestSessions.has(p.session_id)) return false;
      return !proposalId || p.id === proposalId;
    }).map(p => ({ ...p, review_read_only: !canReviewProposal(sessions.find(s => s.id === p.session_id), p) }));
    list = await attachStage0Reviews(visible, sessions);
    if (visible.some(p => contestSessions.has(p.session_id))) {
      const originals = await attachStage0Reviews(await getProposalsAsync('session-1793120018279'), sessions);
      list = attachContestPresentations(list, originals, sessions);
    }
  } catch {
    return NextResponse.json({ success: false, error: '제안과 연결된 평가 자료를 불러오지 못했습니다. 다시 시도해 주세요.' }, { status: 503 });
  }

  if (proposalId) {
    const single = list.find(p => p.id === proposalId);
    return NextResponse.json(single || null, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      }
    });
  }

  if (department) {
    list = list.filter(p => 
      p.assigned_department === department || 
      p.assigned_office === department ||
      p.assigned_raw_dept.includes(department)
    );
  }

  if (status && status !== '전체') {
    list = list.filter(p => p.status === status);
  }

  if (search) {
    const q = search.toLowerCase();
    list = list.filter(p => 
      p.title.toLowerCase().includes(q) ||
      p.proposer_name.toLowerCase().includes(q) ||
      p.board_no.includes(q) ||
      p.assigned_department.toLowerCase().includes(q)
    );
  }

  return NextResponse.json(list, {
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    }
  });
}

export async function PUT(req: Request) {
  const access = getAccess();
  if (access?.role !== 'admin' && access?.role !== 'department') return accessDenied(access);
  try {
    const body = await req.json();
    if (!body.id) {
      return NextResponse.json({ success: false, error: 'ID is required' }, { status: 400 });
    }
    const existing = (await getProposalsAsync()).find(p => p.id === body.id);
    if (!existing) return NextResponse.json({ success: false, error: '제안을 찾을 수 없습니다.' }, { status: 404 });
    if (isProposalWithdrawn(existing)) return NextResponse.json({ success: false, error: WITHDRAWAL_READ_ONLY_MESSAGE }, { status: 409 });
    if (isLockedReviewSession(existing.session_id)) return NextResponse.json({ success: false, error: REVIEW_READ_ONLY_MESSAGE }, { status: 409 });
    if (existing.session_id.startsWith('session-manual-additional-') && !(await (await import('@/lib/manualReviewStore')).getManualReleasedIds(existing.session_id))?.has(existing.id)) {
      return NextResponse.json({success:false,error:'관리자 검수 및 0차 전달 확인 전 제안은 변경할 수 없습니다.'},{status:409});
    }
    const transfers = await getProposalTransfers();
    const current = { ...existing, ...transfers[body.id] };
    const action = body.transfer_action || (body.transfer_requested === true && !current.transfer_requested ? 'REQUEST' : '');
    const session = (await getSessionsAsync()).find(s => s.id === current.session_id);
    if (access.role === 'department' && (!isAssignedDepartment(current, access.department) ||
        !session || (session.stage && session.stage !== 'STAGE_0') || !['REQUEST', 'CANCEL'].includes(action))) return accessDenied(access);
    if (session?.stage !== 'CONTEST' && !canReviewSession(session)) {
      return NextResponse.json({ success: false, error: '기존 심사 회차는 조회 전용입니다.' }, { status: 409 });
    }
    if (action) {
      if (!['REQUEST', 'CANCEL', 'APPROVE', 'REJECT', 'NOTE'].includes(action)) return NextResponse.json({ success: false }, { status: 400 });
      if (action === 'REQUEST' && (typeof body.transfer_target_dept !== 'string' || !body.transfer_target_dept.trim() || typeof body.transfer_reason !== 'string' || !body.transfer_reason.trim() || body.transfer_reason.length > 5000)) {
        return NextResponse.json({ success: false, error: '희망 부서와 이관 사유를 확인해 주세요.' }, { status: 400 });
      }
      if ((body.transfer_reviewer !== undefined && (typeof body.transfer_reviewer !== 'string' || body.transfer_reviewer.length > 100)) || (body.transfer_comment !== undefined && (typeof body.transfer_comment !== 'string' || body.transfer_comment.length > 5000))) {
        return NextResponse.json({ success: false, error: '입력 내용을 확인해 주세요.' }, { status: 400 });
      }
      if (action === 'NOTE' && !body.transfer_comment?.trim()) return NextResponse.json({ success: false, error: '추가할 의견이 없습니다.' }, { status: 400 });
      if (action === 'NOTE' && !current.transfer_status) return NextResponse.json({ success: false, error: '의견을 추가할 이관 기록이 없습니다.' }, { status: 400 });
      if (action !== 'REQUEST' && action !== 'NOTE' && !current.transfer_requested) return NextResponse.json({ success: false, error: '처리할 이관 요청이 없습니다. 새로고침해 주세요.' }, { status: 409 });
      if (action === 'APPROVE') {
        if (body.assigned_department !== current.transfer_target_dept) return NextResponse.json({ success: false }, { status: 400 });
        await updateProposalAsync({ ...current, assigned_division: body.assigned_division, assigned_office: body.assigned_office, assigned_department: current.transfer_target_dept!, assigned_raw_dept: body.assigned_raw_dept });
      }
      const transfer = {
        transfer_requested: action === 'NOTE' ? Boolean(current.transfer_requested) : action === 'REQUEST',
        transfer_target_dept: action === 'REQUEST' ? body.transfer_target_dept.trim() : current.transfer_target_dept,
        transfer_reason: action === 'REQUEST' ? body.transfer_reason.trim() : current.transfer_reason,
        transfer_requested_at: action === 'REQUEST' ? new Date().toISOString() : current.transfer_requested_at,
        transfer_status: action === 'NOTE' ? current.transfer_status : action === 'REQUEST' ? 'PENDING' as const : action === 'APPROVE' ? 'APPROVED' as const : 'REJECTED' as const
      };
      const event = { id: crypto.randomUUID(), action: action as import('@/lib/types').TransferHistoryEntry['action'], at: new Date(Math.max(Date.now(), Date.parse(current.transfer_history?.slice(-1)[0]?.at || '') + 1 || 0)).toISOString(),
        actor: ['APPROVE', 'REJECT', 'NOTE'].includes(action) ? (body.transfer_reviewer?.trim() || '관리자') : current.assigned_department,
        comment: ['APPROVE', 'REJECT', 'NOTE'].includes(action) ? (body.transfer_comment?.trim() || '') : '',
        from_department: action === 'REQUEST' ? current.assigned_department : current.transfer_history?.slice().reverse().find(e => e.action === 'REQUEST')?.from_department || current.assigned_department,
        target_department: transfer.transfer_target_dept || '', request_reason: transfer.transfer_reason || '' };
      await saveProposalTransfer(body.id, transfer, event);
      Object.assign(transfer, { transfer_history: [...(current.transfer_history || []), event] });
      return NextResponse.json({ success: true, proposal: { ...(action === 'APPROVE' ? { ...current, assigned_division: body.assigned_division, assigned_office: body.assigned_office, assigned_department: current.transfer_target_dept!, assigned_raw_dept: body.assigned_raw_dept } : current), ...transfer } });
    }
    await updateProposalAsync({ ...body, transfer_requested: current.transfer_requested, transfer_target_dept: current.transfer_target_dept, transfer_reason: current.transfer_reason, transfer_requested_at: current.transfer_requested_at, transfer_status: current.transfer_status });
    return NextResponse.json({ success: true, proposal: body });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
