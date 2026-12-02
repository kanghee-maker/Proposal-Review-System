import * as XLSX from 'xlsx';
import { Proposal, CommitteeScore, DEFAULT_CONTEST_JUDGES } from './types';

export function buildContestWorkbook(proposals: Proposal[], scores: CommitteeScore[], sessionId: string) {
  const judges = DEFAULT_CONTEST_JUDGES;
  const submitted = new Map<string, CommitteeScore>();
  for (const score of scores) {
    if (score.session_id !== sessionId || score.is_draft || !judges.some(j => j.name === score.judge_name)) continue;
    const key = JSON.stringify([score.proposal_id, score.judge_name]);
    const old = submitted.get(key);
    if (!old || Date.parse(score.submitted_at) > Date.parse(old.submitted_at)) submitted.set(key, score);
  }
  const list = proposals.filter(p => p.session_id === sessionId).slice().sort((a, b) => a.seq_no - b.seq_no);
  const fields = ['creativity', 'feasibility', 'effectiveness', 'dissemination'] as const;
  const labels = ['창의성(30)', '실용성(30)', '효과성(30)', '전파성(10)'];
  const rows = list.map(p => {
    const row: Record<string, string | number> = { '발표순서': p.seq_no, '처·실·단': p.assigned_office, '발표자': p.contest_presenter_name || '', '제안 제목': p.title };
    const found: CommitteeScore[] = [];
    for (const judge of judges) {
      const score = submitted.get(JSON.stringify([p.id, judge.name]));
      if (score) found.push(score);
      row[judge.name + ' 제출상태'] = score ? '제출 완료' : '미제출';
      fields.forEach((field, i) => { row[judge.name + ' ' + labels[i]] = score ? score[field] : ''; });
      row[judge.name + ' 총점(100)'] = score ? score.total_score : '';
    }
    row['제출 인원'] = found.length;
    row['집계 상태'] = found.length === 4 ? '4인 제출 완료' : '심사 중';
    row['제출자 평균(100)'] = found.length ? Math.round(found.reduce((sum, s) => sum + s.total_score, 0) / found.length * 10) / 10 : '';
    row['4인 최종평균(100)'] = found.length === 4 ? row['제출자 평균(100)'] : '';
    row['제안 ID'] = p.id;
    return row;
  });
  for (const row of rows) {
    const avg = row['4인 최종평균(100)'];
    row['순위(4인 제출 완료 기준)'] = typeof avg === 'number'
      ? 1 + rows.filter(other => typeof other['4인 최종평균(100)'] === 'number' && Number(other['4인 최종평균(100)']) > avg).length : '';
  }
  const details = list.flatMap(p => judges.map(j => {
    const score = submitted.get(JSON.stringify([p.id, j.name]));
    return { '발표순서': p.seq_no, '처·실·단': p.assigned_office, '제안 제목': p.title, '심사위원': j.name,
      '제출상태': score ? '제출 완료' : '미제출', '창의성(30)': score?.creativity ?? '', '실용성(30)': score?.feasibility ?? '',
      '효과성(30)': score?.effectiveness ?? '', '전파성(10)': score?.dissemination ?? '', '총점(100)': score?.total_score ?? '',
      '심사의견': score?.opinion ?? '', '제출시각(한국시간)': score?.submitted_at ? new Date(score.submitted_at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '', '제안 ID': p.id };
  }));
  const wb = XLSX.utils.book_new();
  for (const [name, data] of [['종합 집계', rows], ['임원별 채점 상세', details]] as const) {
    const ws = XLSX.utils.json_to_sheet(data);
    ws['!cols'] = Object.keys(data[0] || {}).map(k => ({ wch: k.includes('제목') ? 65 : k.includes(' ID') ? 40 : k.includes('의견') ? 35 : 22 }));
    ws['!autofilter'] = { ref: ws['!ref'] || 'A1:A1' };
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  return wb;
}
