import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

type Access =
  | { role: 'recording'; stage: 'STAGE_0' | 'STAGE_1'; subject: string }
  | { role: 'admin' }
  | { role: 'stats' }
  | { role: 'department'; department: string }
  | { role: 'judge'; judge: string }
  | { role: 'contest_judge'; judge: string };

const COOKIE = 'gcuc_access';
const STAGE2_COOKIE = 'gcuc_stage2_access';
const SESSION_SECONDS = 8 * 60 * 60;
declare const __GCPRS_ACCESS_SIGNING_KEY__: string;

function sign(payload: string) {
  const configuredKey = process.env.AUTH_SESSION_SECRET;
  const key = configuredKey && configuredKey.length >= 32 ? configuredKey : __GCPRS_ACCESS_SIGNING_KEY__;
  return createHmac('sha256', key).update('gcprs:access-session:v1:').update(payload).digest('base64url');
}

export function getAccess(): Access | null {
  const [payload, signature, extra] = cookies().get(COOKIE)?.value.split('.') ?? [];
  if (!payload || !signature || extra !== undefined) return null;

  const expected = Buffer.from(sign(payload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;

  try {
    const access = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof access.expiresAt !== 'number' || access.expiresAt <= Date.now()) return null;
    if (access.role === 'recording' && ['STAGE_0', 'STAGE_1'].includes(access.stage) && typeof access.subject === 'string' && access.subject) {
      return { role: 'recording', stage: access.stage, subject: access.subject };
    }
    if (access.role === 'admin') return { role: 'admin' };
    if (access.role === 'stats') return { role: 'stats' };
    if (access.role === 'department' && typeof access.department === 'string' && access.department) {
      return { role: 'department', department: access.department };
    }
    if (access.role === 'judge' && typeof access.judge === 'string' && access.judge) {
      return { role: 'judge', judge: access.judge };
    }
    if (access.role === 'contest_judge' && typeof access.judge === 'string' && access.judge) {
      return { role: 'contest_judge', judge: access.judge };
    }
    return null;
  } catch {
    return null;
  }
}

export function setAccess(response: NextResponse, access: Access) {
  response.cookies.delete(STAGE2_COOKIE);
  const expiresAt = Date.now() + SESSION_SECONDS * 1000;
  const payload = Buffer.from(JSON.stringify({ ...access, expiresAt })).toString('base64url');
  response.cookies.set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_SECONDS
  });
  return response;
}

export function clearAccess() {
  const response = new NextResponse(null, { status: 204 });
  response.cookies.delete(COOKIE);
  response.cookies.delete(STAGE2_COOKIE);
  return response;
}

// Separate cookie and validator: stage 2 never grants access to existing result APIs.
export function getStage2Access(): { office: string } | null {
  const [payload, signature, extra] = cookies().get(STAGE2_COOKIE)?.value.split('.') ?? [];
  if (!payload || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(payload));
  const received = Buffer.from(signature);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return null;
  try {
    const access = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (access.role !== 'stage2_judge' || typeof access.office !== 'string' || !access.office ||
        typeof access.expiresAt !== 'number' || access.expiresAt <= Date.now()) return null;
    return { office: access.office };
  } catch { return null; }
}

export function setStage2Access(response: NextResponse, office: string) {
  const payload = Buffer.from(JSON.stringify({ role: 'stage2_judge', office, expiresAt: Date.now() + SESSION_SECONDS * 1000 })).toString('base64url');
  response.cookies.delete(COOKIE);
  response.cookies.set(STAGE2_COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: SESSION_SECONDS
  });
  return response;
}

export function clearStage2Access() {
  const response = new NextResponse(null, { status: 204 });
  response.cookies.delete(STAGE2_COOKIE);
  return response;
}

export function accessDenied(access: Access | null) {
  return NextResponse.json(
    { success: false, error: access ? '접근 권한이 없습니다.' : '로그인이 필요합니다.' },
    { status: access ? 403 : 401, headers: { 'Cache-Control': 'no-store' } }
  );
}
