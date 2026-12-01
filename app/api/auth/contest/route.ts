import { NextRequest, NextResponse } from 'next/server';
import { getDepartmentAuthStatus, verifyDepartmentPassword, verifyAdminPassword } from '@/lib/auth';
import { setAccess } from '@/lib/accessSession';
import { DEFAULT_CONTEST_JUDGES, DEFAULT_CONTEST_JUDGE_PASSWORD } from '@/lib/types';

export async function POST(req: NextRequest) {
  try {
    const { judge: judgeName, password } = await req.json();
    const judge = DEFAULT_CONTEST_JUDGES.find(candidate => candidate.name === judgeName);
    if (!judge || typeof password !== 'string' || !password) {
      return NextResponse.json(
        { success: false, message: '우수제안발표대회 심사위원과 비밀번호를 확인해 주세요.' },
        { status: 400 }
      );
    }

    const isTestMode = verifyAdminPassword(password);
    let isValid = isTestMode;
    if (!isValid) {
      const { hasPassword } = await getDepartmentAuthStatus(judge.name);
      isValid = hasPassword
        ? await verifyDepartmentPassword(judge.name, password)
        : password === DEFAULT_CONTEST_JUDGE_PASSWORD;
    }

    if (!isValid) {
      return NextResponse.json(
        { success: false, message: '비밀번호가 일치하지 않습니다. 관리자에게 문의바랍니다.' },
        { status: 401 }
      );
    }

    return setAccess(NextResponse.json({ success: true, isTestMode }), {
      role: 'contest_judge',
      judge: judge.name
    });
  } catch {
    return NextResponse.json(
      { success: false, message: '인증 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
