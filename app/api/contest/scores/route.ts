import { NextResponse } from 'next/server';
import { isLockedReviewSession, REVIEW_READ_ONLY_MESSAGE } from '@/lib/reviewLock';
import { accessDenied, getAccess } from '@/lib/accessSession';
import {
  getContestScoresAsync,
  resetContestScoresAsync,
  saveContestScoresAsync,
  unsubmitContestScoresAsync
} from '@/lib/contestScores';
import { getProposalsAsync, getSessionsAsync, updateProposalAsync } from '@/lib/store';
import {
  CommitteeJudge,
  CommitteeScore,
  ContestGrade,
  DEFAULT_CONTEST_JUDGES,
  contestGradeToScore,
  scoreToContestGrade
} from '@/lib/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const noStore = { 'Cache-Control': 'private, no-store' };
const VALID_CONTEST_SCORES = new Set([30, 25, 20, 15]);

function failure(error: string, status: number) {
  return NextResponse.json({ success: false, error }, { status, headers: noStore });
}

export async function GET(req: Request) {
  const access = getAccess();
  if (!access || (access.role !== 'contest_judge' && access.role !== 'admin')) {
    return accessDenied(access);
  }
  const params = new URL(req.url).searchParams;
  const sessionId = params.get('session_id') || undefined;
  const proposalId = params.get('proposal_id') || undefined;
  try {
    const judge = access.role === 'contest_judge' ? access.judge : undefined;
    const includeDrafts = params.get('include_draft') === '1';
    const scores = await getContestScoresAsync(sessionId, proposalId, judge, includeDrafts);
    return NextResponse.json(scores, { headers: noStore });
  } catch (error) {
    console.error('Contest score read failed:', error);
    return failure('우수제안발표대회 심사 점수를 불러오지 못했습니다. 다시 시도해 주세요.', 503);
  }
}

function resolveField(
  rawScore: unknown,
  rawGrade: unknown,
  isDraft: boolean,
  dissemination = false
): { score: number; grade: ContestGrade | null } | null {
  if (rawGrade === 'S' || rawGrade === 'A' || rawGrade === 'B' || rawGrade === 'C') {
    return { score: contestGradeToScore(rawGrade, dissemination), grade: rawGrade };
  }
  if (rawScore === null || rawScore === undefined || rawScore === '' || Number(rawScore) === 0) {
    if (isDraft) return { score: 0, grade: null };
    return null;
  }
  const num = Number(rawScore);
  if (!(dissemination ? new Set([10, 8, 6, 4]) : VALID_CONTEST_SCORES).has(num)) return null;
  return { score: num, grade: scoreToContestGrade(num, dissemination) };
}

function toContestScore(
  input: Partial<CommitteeScore>,
  judge: CommitteeJudge,
  proposalId: string,
  sessionId: string,
  isDraft: boolean
): CommitteeScore | null {
  const c = resolveField(input.creativity, input.creativity_grade, isDraft);
  const f = resolveField(input.feasibility, input.feasibility_grade, isDraft);
  const e = resolveField(input.effectiveness, input.effectiveness_grade, isDraft);
  const d = resolveField(input.dissemination, input.dissemination_grade, isDraft, true);
  if (!c || !f || !e || !d) return null;

  return {
    id: `contest-${proposalId}-${judge.name}${isDraft ? '-draft' : ''}`,
    proposal_id: proposalId,
    session_id: sessionId,
    judge_id: judge.id,
    judge_name: judge.name,
    judge_dept: judge.dept,
    judge_title: judge.title,
    creativity: c.score,
    feasibility: f.score,
    effectiveness: e.score,
    dissemination: d.score,
    creativity_grade: c.grade,
    feasibility_grade: f.grade,
    effectiveness_grade: e.grade,
    dissemination_grade: d.grade,
    total_score: c.score + f.score + e.score + d.score,
    opinion: typeof input.opinion === 'string' ? input.opinion : '',
    submitted_at: new Date().toISOString(),
    is_draft: isDraft
  };
}

export async function POST(req: Request) {
  const access = getAccess();
  if (!access || (access.role !== 'contest_judge' && access.role !== 'admin')) {
    return accessDenied(access);
  }
  try {
    const body = await req.json();
    if (isLockedReviewSession(body.session_id)) return failure(REVIEW_READ_ONLY_MESSAGE, 409);
    if (access.role === 'contest_judge' && typeof body.judge_name === 'string' && body.judge_name !== access.judge) {
      return failure('화면의 심사위원과 현재 로그인 계정이 다릅니다. 해당 심사위원으로 다시 로그인해 주세요.', 409);
    }
    const { proposal_id: proposalId, session_id: sessionId } = body;
    if (typeof proposalId !== 'string' || typeof sessionId !== 'string') {
      return failure('심사 회차와 제안 정보를 확인해 주세요.', 400);
    }
    const session = (await getSessionsAsync()).find(s => s.id === sessionId && s.stage === 'CONTEST');
    if (!session) return accessDenied(access);
    const proposal = (await getProposalsAsync(sessionId)).find(p => p.id === proposalId);
    if (!proposal) return accessDenied(access);

    if (body.action === 'unsubmit' || body.action === 'reset') {
      let targetJudges: string[] | undefined;
      if (access.role === 'contest_judge') {
        targetJudges = [access.judge];
      } else if (access.role === 'admin') {
        if (typeof body.judge_name === 'string' && body.judge_name) {
          targetJudges = [body.judge_name];
        } else if (body.action === 'reset') {
          return failure('내용을 초기화할 심사위원을 선택해 주세요.', 400);
        }
      } else {
        return accessDenied(access);
      }

      let drafts: CommitteeScore[] = [];
      if (body.action === 'reset') {
        await resetContestScoresAsync(sessionId, proposalId, targetJudges || []);
      } else {
        drafts = await unsubmitContestScoresAsync(sessionId, proposalId, targetJudges);
      }

      const saved = await getContestScoresAsync(sessionId, proposalId);
      const totalAvg = saved.length
        ? Math.round((saved.reduce((sum, s) => sum + s.total_score, 0) / saved.length) * 10) / 10
        : undefined;
      await updateProposalAsync({
        ...proposal,
        stage1_avg_score: totalAvg,
        status: saved.length >= DEFAULT_CONTEST_JUDGES.length ? '평가완료' : saved.length > 0 ? '평가작성중' : '미평가'
      });

      return NextResponse.json({ success: true, drafts }, { headers: noStore });
    }

    const judgeName = access.role === 'contest_judge' ? access.judge : body.judge_name;
    const judge = DEFAULT_CONTEST_JUDGES.find(candidate => candidate.name === judgeName);
    if (!judge) return accessDenied(access);

    const isDraft = body.is_draft === true;
    const score = toContestScore(body, judge, proposalId, sessionId, isDraft);
    if (!score) {
      return failure('4개 항목의 등급을 모두 선택해 주세요. 창의성·실용성·효과성은 30/25/20/15점, 전파성은 10/8/6/4점입니다.', 400);
    }

    await saveContestScoresAsync([score]);

    const confirmed = (await getContestScoresAsync(sessionId, proposalId, judge.name, true))
      .find(s => Boolean(s.is_draft) === isDraft);
    if (!confirmed || confirmed.submitted_at !== score.submitted_at ||
      confirmed.total_score !== score.total_score ||
      confirmed.creativity !== score.creativity || confirmed.feasibility !== score.feasibility ||
      confirmed.effectiveness !== score.effectiveness || confirmed.dissemination !== score.dissemination) {
      return failure('DB 재조회에서 저장 결과를 확인하지 못했습니다. 입력 내용을 유지한 채 다시 확인해 주세요.', 503);
    }

    const saved = await getContestScoresAsync(sessionId, proposalId);
    const totalAvg = saved.length
      ? Math.round((saved.reduce((sum, s) => sum + s.total_score, 0) / saved.length) * 10) / 10
      : undefined;
    await updateProposalAsync({
      ...proposal,
      stage1_avg_score: totalAvg,
      status: saved.length >= DEFAULT_CONTEST_JUDGES.length ? '평가완료' : saved.length > 0 ? '평가작성중' : '미평가'
    });

    return NextResponse.json({ success: true, score: confirmed }, { headers: noStore });
  } catch (error) {
    console.error('Contest score write failed:', error);
    return failure('점수 저장을 확인하지 못했습니다. 입력 내용을 유지한 채 다시 시도해 주세요.', 503);
  }
}
