import { supabase } from './supabaseClient';
import type { EvaluationSession, Proposal } from './types';

export interface Stage0ReviewLinks {
  sourceSessionId: string;
  sourceProposalIds: Record<string, string>;
  sessionMetadata?: Pick<EvaluationSession, 'stage' | 'source_session_id' | 'judges'>;
  proposalSnapshots?: Record<string, Pick<Proposal, 'background' | 'content' | 'expected_effect' | 'attachment_note' | 'extra_sheets' | 'attachments' | 'manual_review' | 'review_basis' | 'comparison_target' | 'review_result'>>;
}

// New bridges keep durable metadata outside the legacy session/proposal schema.
export async function attachStage1SessionMetadata(sessions: EvaluationSession[]): Promise<EvaluationSession[]> {
  return Promise.all(sessions.map(async session => {
    if (!session.id.startsWith('session-stage1-bridge-')) return session;
    const links = await getStage0ReviewLinks(session.id);
    return { ...session, ...links?.sessionMetadata };
  }));
}

export async function attachStage1ProposalSnapshots(proposals: Proposal[]): Promise<Proposal[]> {
  const ids = Array.from(new Set(proposals.map(p => p.session_id).filter(id => id.startsWith('session-stage1-bridge-'))));
  const snapshots = new Map(await Promise.all(ids.map(async id => [id, await getStage0ReviewLinks(id)] as const)));
  return proposals.map(p => ({ ...p, ...snapshots.get(p.session_id)?.proposalSnapshots?.[p.id] }));
}

const recordId = (sessionId: string) => `stage0_review_links_${sessionId}`;

export async function getStage0ReviewLinks(sessionId: string): Promise<Stage0ReviewLinks | null> {
  const { data, error } = await supabase.from('organization_charts').select('description')
    .eq('id', recordId(sessionId)).maybeSingle();
  if (error) throw new Error('0차 부서평가 연결 정보를 읽지 못했습니다.');
  return data ? JSON.parse(data.description) : null;
}

export async function saveStage0ReviewLinks(sessionId: string, links: Stage0ReviewLinks, immutable = false): Promise<void> {
  const { data, error } = await supabase.from('organization_charts').upsert({
    id: recordId(sessionId), name: 'STAGE0_REVIEW_LINKS', version: '1',
    description: JSON.stringify(links), updated_at: new Date().toISOString()
  }, immutable ? { onConflict: 'id', ignoreDuplicates: true } : undefined).select('id');
  if (error || !data || (!immutable && !data.length)) throw new Error('0차 부서평가 연결 정보를 저장하지 못했습니다.');
}
