import { NextResponse } from 'next/server';
import { verifyDepartmentPassword } from '@/lib/auth';
import { clearStage2Access, getStage2Access, setStage2Access } from '@/lib/accessSession';
import { STAGE2_REVIEWERS } from '@/lib/stage2Reviewers';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

export function GET() {
  const access = getStage2Access();
  if (!access) return NextResponse.json({ success: false }, { status: 401, headers });
  return NextResponse.json({ success: true, office: access.office }, { headers });
}

export const DELETE = clearStage2Access;

export async function POST(req: Request) {
  try {
    const { office, password } = await req.json();
    const reviewer = STAGE2_REVIEWERS.find(candidate => candidate.office === office);
    if (!reviewer || typeof password !== 'string' || !/^\d{4}$/.test(password)) {
      return NextResponse.json({ success: false, message: '처·실·단과 4자리 비밀번호를 확인해 주세요.' }, { status: 400, headers });
    }
    if (!await verifyDepartmentPassword(reviewer.passwordKey, password)) {
      return NextResponse.json({ success: false, message: '비밀번호를 확인해 주세요. 미발급 시 관리자에게 문의해 주세요.' }, { status: 401, headers });
    }
    return setStage2Access(NextResponse.json({ success: true }, { headers }), reviewer.office);
  } catch {
    return NextResponse.json({ success: false, message: '로그인 중 오류가 발생했습니다. 다시 시도해 주세요.' }, { status: 500, headers });
  }
}
