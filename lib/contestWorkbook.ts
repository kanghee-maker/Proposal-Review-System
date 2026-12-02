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
  const headers = ['발표순서', '처·실·단', '발표자', '직급', '제안제목', '사장 총점', '개발사업본부장 총점', '대행사업본부장 총점', '경영부문장 총점', '제출자 평균', '4인 최종평균(100)', '순위'];
  const values = rows.map((r, i) => [r['발표순서'], r['처·실·단'], r['발표자'], list[i].contest_presenter_rank || '', r['제안 제목'],
    ...judges.map(j => r[j.name + ' 총점(100)']), r['제출자 평균(100)'], r['4인 최종평균(100)'], r['순위(4인 제출 완료 기준)']]);
  const ws = XLSX.utils.aoa_to_sheet([['2026년 우수제안발표대회 심사 결과'], [], headers, ...values]);
  const footer = values.length + 6;
  XLSX.utils.sheet_add_aoa(ws, [['2026년 12월 4일'], ...judges.map(j => ['평가자: ' + j.name + '  (서명)'])], { origin: { r: footer - 1, c: 7 } });
  XLSX.utils.sheet_add_aoa(ws, [['과천도시공사사장 귀하']], { origin: { r: footer + 3, c: 0 } });
  ws['!merges'] = [XLSX.utils.decode_range('A1:L1'), ...Array.from({ length: 5 }, (_, i) => ({ s: { r: footer - 1 + i, c: 7 }, e: { r: footer - 1 + i, c: 11 } })),
    { s: { r: footer + 3, c: 0 }, e: { r: footer + 3, c: 4 } }];
  ws['!cols'] = [7, 17, 10, 10, 45, 11, 14, 14, 12, 12, 15, 7].map(wch => ({ wch }));
  ws['!rows'] = Array.from({ length: footer + 4 }, (_, i) => ({ hpt: i === 0 ? 30 : i === 2 ? 40 : i >= 3 && i < values.length + 3 ? 43 : i >= footer - 1 ? 23 : 12 }));
  ws['!margins'] = { left: 0.25, right: 0.25, top: 0.3, bottom: 0.3, header: 0.1, footer: 0.1 };
  XLSX.utils.book_append_sheet(wb, ws, '종합 집계');
  const detail = XLSX.utils.json_to_sheet(details);
  detail['!cols'] = Object.keys(details[0] || {}).map(k => ({ wch: k.includes('제목') ? 65 : k.includes(' ID') ? 40 : k.includes('의견') ? 35 : 22 }));
  detail['!autofilter'] = { ref: detail['!ref'] || 'A1:A1' };
  XLSX.utils.book_append_sheet(wb, detail, '임원별 채점 상세');
  wb.Workbook = { Names: [{ Name: '_xlnm.Print_Area', Sheet: 0, Ref: "'종합 집계'!$A$1:$L$" + (footer + 4) }] };
  return wb;
}

// SheetJS CE에서 생략되는 인쇄 설정과 서명용 셀 서식을 OOXML에 반영한다.
export function serializeContestWorkbook(wb: XLSX.WorkBook): Uint8Array {
  const cfb = (XLSX as any).CFB;
  const zip = cfb.read(new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })), { type: 'array' });
  const read = (path: string) => new TextDecoder().decode(cfb.find(zip, '/' + path).content);
  const write = (path: string, value: string) => { const entry = cfb.find(zip, '/' + path); entry.content = new TextEncoder().encode(value); entry.size = entry.content.length; };
  let styles = read('xl/styles.xml');
  const fonts = Number(styles.match(/<fonts count="(\d+)"/)![1]);
  const xfs = Number(styles.match(/<cellXfs count="(\d+)"/)![1]);
  const borders = Number(styles.match(/<borders count="(\d+)"/)![1]);
  styles = styles.replace(/<fonts count="\d+"/, '<fonts count="' + (fonts + 2) + '"')
    .replace('</fonts>', '<font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="14"/><name val="맑은 고딕"/></font></fonts>')
    .replace(/<borders count="\d+"/, '<borders count="' + (borders + 1) + '"')
    .replace('</borders>', '<border><left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/></border></borders>');
  const xf = (font: number, border: number) => '<xf numFmtId="0" fontId="' + font + '" fillId="0" borderId="' + border + '" xfId="0" applyAlignment="1" applyFont="1" applyBorder="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>';
  styles = styles.replace(/<cellXfs count="\d+"/, '<cellXfs count="' + (xfs + 3) + '"')
    .replace('</cellXfs>', xf(fonts, borders) + xf(fonts + 1, 0) + xf(fonts + 1, borders) + '</cellXfs>');
  write('xl/styles.xml', styles);
  let sheet = read('xl/worksheets/sheet1.xml');
  const lastTableRow = 3 + XLSX.utils.sheet_to_json(wb.Sheets['종합 집계'], { range: 3, header: 1, blankrows: false }).filter((r: any) => typeof r[0] === 'number').length;
  sheet = sheet.replace(/<c\b([^>]*)>/g, (whole, attrs: string) => {
    const row = Number(attrs.match(/r="[A-Z]+(\d+)"/)?.[1]);
    const style = row === 3 ? xfs + 2 : row >= 4 && row <= lastTableRow ? xfs : xfs + 1;
    return '<c' + attrs.replace(/ s="\d+"/, '') + ' s="' + style + '">';
  });
  sheet = sheet.replace('<sheetData>', '<sheetData>');
  sheet = sheet.replace(/<sheetPr[^>]*\/>/, '').replace('<worksheet ', '<worksheet ');
  const pos = sheet.indexOf('>', sheet.indexOf('<worksheet')) + 1;
  sheet = sheet.slice(0, pos) + '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' + sheet.slice(pos);
  const pageSetup = '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/>';
  // OOXML requires pageSetup before ignoredErrors, not at the worksheet tail.
  const laterElement = /<(?:headerFooter|rowBreaks|colBreaks|customProperties|cellWatches|ignoredErrors|smartTags|drawing|legacyDrawing|picture|oleObjects|controls|webPublishItems|tableParts|extLst)\b/;
  const next = sheet.search(laterElement);
  sheet = next >= 0 ? sheet.slice(0, next) + pageSetup + sheet.slice(next) : sheet.replace('</worksheet>', pageSetup + '</worksheet>');
  write('xl/worksheets/sheet1.xml', sheet);
  return new Uint8Array(cfb.write(zip, { type: 'array', fileType: 'zip', compression: true }));
}
