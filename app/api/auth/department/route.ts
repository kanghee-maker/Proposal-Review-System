import { NextRequest, NextResponse } from 'next/server';
import { verifyDepartmentPassword, verifyAdminPassword } from '@/lib/auth';
import { accessDenied, clearAccess, getAccess, setAccess } from '@/lib/accessSession';
import { DEFAULT_STAGE1_JUDGES, getStage1PasswordDepartment } from '@/lib/types';
import { getOrganizationChartAsync } from '@/lib/store';

export function GET() {
  const access = getAccess();
  if (access?.role !== 'department' && access?.role !== 'judge' && access?.role !== 'contest_judge' && access?.role !== 'admin' && access?.role !== 'recording') return accessDenied(access);
  return NextResponse.json(access, { headers: { 'Cache-Control': 'no-store' } });
}

export function DELETE() {
  return clearAccess();
}

export async function POST(req: NextRequest) {
  try {
    const { dept, password, stage } = await req.json();
    if (stage === 'STAGE_0') {
      const organization = await getOrganizationChartAsync();
      if (typeof dept !== 'string' || !organization.departments.some(d => d.department === dept) ||
          typeof password !== 'string' || !password) {
        return NextResponse.json({ success: false, message: '평가 부서와 비밀번호를 확인해 주세요.' }, { status: 400 });
      }
      const isTestMode = verifyAdminPassword(password);
      if (!isTestMode && !await verifyDepartmentPassword(dept, password)) {
        return NextResponse.json({ success: false, message: '비밀번호가 일치하지 않습니다.' }, { status: 401 });
      }
      return setAccess(NextResponse.json({ success: true, isTestMode }), { role: 'department', department: dept });
    }
    if (stage !== undefined && stage !== 'STAGE_1') {
      return NextResponse.json({ success: false, message: '평가 단계를 확인해 주세요.' }, { status: 400 });
    }
    const judge = DEFAULT_STAGE1_JUDGES.find(candidate => candidate.name === dept);
    if (!judge || typeof password !== 'string' || !password) {
      return NextResponse.json({ success: false, message: '1차 심사위원과 비밀번호를 확인해 주세요.' }, { status: 400 });
    }

    const passwordKey = getStage1PasswordDepartment(judge) ?? judge.name;
    const isTestMode = verifyAdminPassword(password);
    const isValid = isTestMode || await verifyDepartmentPassword(passwordKey, password);

    if (!isValid) {
      return NextResponse.json({ success: false, message: '비밀번호가 일치하지 않습니다. 관리자에게 문의바랍니다.' }, { status: 401 });
    }

    return setAccess(NextResponse.json({ success: true, isTestMode }), { role: 'judge', judge: judge.name });
  } catch {
    return NextResponse.json({ success: false, message: '인증 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
