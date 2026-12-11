import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { accessDenied, getAccess } from '@/lib/accessSession';
import { reportProposals, reportSessions } from '@/lib/resultReportData';
import { isAssignedDepartment } from '@/lib/reviewAccess';
import { manualSourceFiles } from '@/lib/manualReviewAttachments';
import { Readable } from 'node:stream';

export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const access = getAccess();
  if (!access || access.role === 'stats') return accessDenied(access);
  const relative = new URL(request.url).searchParams.get('file') || '';
  if (!relative.startsWith('/proposal-sources/') && !relative.startsWith('/default-attachments/')) return new NextResponse(null, { status: 404 });
  try {
    if (access.role === 'department') {
      const [proposals, sessions] = await Promise.all([reportProposals(), reportSessions()]);
      const scoped=proposals.some(p=>p.session_id.startsWith('session-manual-additional-'))
        ? await (await import('@/lib/manualReviewGate')).filterManualReleased(proposals) : proposals;
      if (!scoped.some(p => isAssignedDepartment(p, access.department) &&
          sessions.some(s => s.id === p.session_id && (!s.stage || s.stage === 'STAGE_0')) &&
          p.attachments?.some(a => a.static_url && decodeURIComponent(a.static_url) === relative))) return accessDenied(access);
    }
    if (access.role === 'judge') {
      const [proposals, sessions] = await Promise.all([reportProposals(), reportSessions()]);
      const allowedSessions = sessions.filter(s => s.stage === 'STAGE_1' && s.judges?.some(j => j.name === access.judge));
      if (!proposals.some(p => allowedSessions.some(s => s.id === p.session_id) && p.attachments?.some(a => a.static_url && decodeURIComponent(a.static_url) === relative))) return accessDenied(access);
    }
    const root = path.resolve(process.cwd(), 'public');
    const target = path.resolve(root, relative.replace(/^\/+/, ''));
    const safe = path.relative(root, target);
    if (safe.startsWith('..') || path.isAbsolute(safe) || !fs.existsSync(target)) return new NextResponse(null, { status: 404 });
    const manualFile=manualSourceFiles.find(f=>f.static_url===relative);
    if(manualFile) return new Response(Readable.toWeb(fs.createReadStream(target)) as ReadableStream,{headers:{
      'Content-Type':manualFile.type,'Content-Disposition':`attachment; filename*=UTF-8''${encodeURIComponent(manualFile.name)}`,
      'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'
    }});
    return new Response(new Uint8Array(fs.readFileSync(target)), { headers: {
      'Content-Type': target.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream',
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'
    } });
  } catch {
    return NextResponse.json({ error: '원본 첨부 조회에 실패했습니다.' }, { status: 503 });
  }
}
