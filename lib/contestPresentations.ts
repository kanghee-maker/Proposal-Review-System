import type { Proposal, EvaluationSession } from './types';

// 발표 명단과 원본 게시판 번호를 대조한 연결 정보. 평가 DB에는 쓰지 않는다.
export const CONTEST_PRESENTATIONS = [
  { order: 1, office: '사업계획처', rank: '기술4급', presenter: '박종용', title: '개발사업 통합 리스크 관리체계 구축', sources: [[24, '31', '박종용']] },
  { order: 2, office: '사업개발처', rank: '기술6급', presenter: '박태준', title: '중장비–근로자 양방향 스마트 조끼 도입', sources: [[120, '136', '박태준']] },
  { order: 3, office: '시설관리처', rank: '기술5급', presenter: '윤승현', title: 'AI 이미지 시각화 기반 공간 연출 및 신속한 의사결정 체계 구축', sources: [[29, '38', '윤승현']] },
  { order: 4, office: '시민회관체육운영처', rank: '체육6급', presenter: '김민정', title: '자유수영 속도별 레인 운영 개선', sources: [[80, '93', '김민정']] },
  { order: 5, office: '공원수련관관리처', rank: '기술5급', presenter: '최성호', title: '조경자재·약제 구매단가 데이터화를 통한 예산 절감 방안', sources: [[30, '39', '최성호']] },
  // 제출 발표자료에서 검색·개정 앱과 학습 퀴즈앱 두 제안을 다루는 것을 확인.
  { order: 6, office: '경영지원실', rank: '체육5급', presenter: '김혜경', title: '일하는 방식을 바꾸다 – 검색부터 개정, 학습까지 AI로 연결하는 사규 혁신', sources: [[35, '44', '김혜경'], [36, '45', '김혜경']] },
  { order: 7, office: '미래전략실', rank: '행정5급', presenter: '김다정', title: '스마트 벤치마킹 AI 비서 – 타 기관 우수사례 자동 분석 시스템', sources: [[64, '76', '김다정']] },
  { order: 8, office: '청렴감사단', rank: '기술5급', presenter: '오석현', title: '익명신고센터 운영', sources: [[41, '50', '박인숙']] },
  { order: 9, office: '안전총괄단', rank: '기술6급', presenter: '성화진', title: '운동 전 10초 자가 안전확인', sources: [[63, '75', '성화진']] }
] as const;

export function selectContestSource(slot: Proposal, source: Proposal): Proposal {
  // 슬롯 ID와 제출·점수 상태를 유지하고 열람에 필요한 원문만 가져온다.
  return { ...slot, board_no: source.board_no, proposer_name: source.proposer_name,
    proposer_rank: source.proposer_rank, proposer_division: source.proposer_division,
    proposer_office: source.proposer_office, proposer_department: source.proposer_department,
    proposer_raw_dept: source.proposer_raw_dept, category: source.category,
    submitted_at: source.submitted_at, background: source.background, content: source.content,
    expected_effect: source.expected_effect, attachment_note: source.attachment_note,
    extra_sheets: source.extra_sheets, attachments: source.attachments,
    is_duplicate: source.is_duplicate, duplicate_title: source.duplicate_title,
    review_result: source.review_result, comparison_target: source.comparison_target,
    review_basis: source.review_basis, stage0_result: source.stage0_result,
    stage0_opinion: source.stage0_opinion, stage0_dept: source.stage0_dept,
    contest_selected_source_id: source.id };
}

export function attachContestPresentations(list: Proposal[], originals: Proposal[], sessions: EvaluationSession[]): Proposal[] {
  const contestIds = new Set(sessions.filter(s => s.stage === 'CONTEST' && s.id === 'session-contest-2026').map(s => s.id));
  return list.map(slot => {
    if (!contestIds.has(slot.session_id)) return slot;
    const entry = CONTEST_PRESENTATIONS.find(e => slot.id === `${slot.session_id}-slot-${e.order}`);
    if (!entry) return slot;
    const sources = entry.sources.map(([seq, board, author]) => {
      const source = originals.find(p => p.id === `session-1793120018279-prop-${seq}`);
      if (!source || source.board_no !== board || source.proposer_name !== author || source.proposer_office !== entry.office) {
        throw new Error(`발표 ${entry.order}번 원본 연결 확인이 필요합니다.`);
      }
      return source;
    });
    return selectContestSource({ ...slot, title: entry.title, assigned_office: entry.office,
      contest_presenter_name: entry.presenter, contest_presenter_rank: entry.rank,
      contest_sources: sources }, sources[0]);
  });
}
