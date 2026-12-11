export const ADMIN_NAVIGATION = [
  { href:'/admin', label:'제안평가 회차', icon:'Layers' },
  { href:'/admin/proposals', label:'목록·배정', icon:'FileText' },
  { href:'/admin/results', label:'결과', icon:'BarChart3' },
  { href:'/admin/contest', label:'우수제안 발표대회', icon:'Sparkles' },
  { href:'/admin/organization', label:'조직도', icon:'Network' },
  { href:'/admin/passwords', label:'부서 비밀번호', icon:'KeyRound' },
] as const;
const RESULT_PATHS=['/admin/results','/admin/reports','/admin/result-reports','/admin/stage0-stats','/admin/stage0-dashboard','/admin/stage0-designated-stats','/admin/stage1','/admin/stage1-stats','/admin/stage1-designated-stats'];
export function isAdminNavActive(pathname:string,href:string) {
  const path=pathname.split('?')[0];
  if(href==='/admin/results')return RESULT_PATHS.some(p=>path===p||path.startsWith(p+'/'));
  if(href==='/admin/proposals'&&path.startsWith('/admin/duplicate-review'))return true;
  return path===href||(href!=='/admin'&&path.startsWith(href+'/'));
}
export const RESULT_LINKS = {
  '0': [
    {href:'/admin/reports',title:'0차 평가 결과',description:'제안별 수용 여부·검토의견 및 부서평가 집계',kind:'detail'},
    {href:'/admin/stage0-dashboard',title:'0차 전체 통계',description:'전체 접수 제안의 부서평가 현황과 판정 통계',kind:'all'},
    {href:'/admin/stage0-designated-stats',title:'0차 지정제안 통계',description:'지정제안만 구분한 결과·통계 및 선택 인쇄',kind:'designated'},
  ],
  '1': [
    {href:'/admin/stage1',title:'1차 평가 결과',description:'심사위원별 점수·의견, 평균점수와 최종 판정',kind:'detail'},
    {href:'/admin/stage1-stats',title:'1차 전체 통계',description:'제출 현황·채택·불채택·과락 및 점수 분포',kind:'all'},
    {href:'/admin/stage1-designated-stats',title:'1차 지정제안 통계',description:'지정제안의 처·실·단별·과제별 결과와 고득점 순위',kind:'designated'},
  ],
} as const;
