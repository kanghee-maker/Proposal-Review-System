import { NextResponse } from 'next/server';
import { verifyAdminPassword } from '@/lib/auth';
import { setAccess } from '@/lib/accessSession';
import { DEFAULT_STAGE1_JUDGES } from '@/lib/types';

export async function POST(req: Request) {
  try {
    const { password, dept: subject, stage } = await req.json();
    if (!verifyAdminPassword(password)) {
      return NextResponse.json({ success: false, message: '녹화용 접속에는 관리자 비밀번호가 필요합니다.' }, { status: 401 });
    }
    if (!['STAGE_0', 'STAGE_1'].includes(stage) || typeof subject !== 'string' || !subject.trim() ||
        (stage === 'STAGE_1' && !DEFAULT_STAGE1_JUDGES.some(j => j.name === subject))) {
      return NextResponse.json({ success: false, message: '평가 단계와 부서 또는 심사위원을 확인해 주세요.' }, { status: 400 });
    }
    return setAccess(NextResponse.json({ success: true, recording: true }), { role: 'recording', stage, subject });
  } catch {
    return NextResponse.json({ success: false, message: '녹화용 인증에 실패했습니다.' }, { status: 400 });
  }
}
