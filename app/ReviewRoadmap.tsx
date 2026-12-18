import { ArrowRight } from 'lucide-react';
import { CardSnowCap } from './HolidaySnowfall';

const steps = [
  { title: '담당자 평가', note: '중복제안 검토', description: '2021~2026년 제안과\n중복 여부 확인', card: 'border-blue-200 bg-blue-50/60', badge: 'bg-blue-100 text-blue-700', accent: 'bg-blue-500' },
  { title: '부서 평가(0차)', description: '실행 가능성 및\n수용 여부 검토', card: 'border-emerald-200 bg-emerald-50/60', badge: 'bg-emerald-100 text-emerald-700', accent: 'bg-emerald-500' },
  { title: '1차 평가', description: '항목별 점수 및\n심사의견 작성', card: 'border-amber-200 bg-amber-50/60', badge: 'bg-amber-100 text-amber-800', accent: 'bg-amber-500' },
  { title: '2차 평가', description: '1차 결과를 바탕으로\n최종 심사', card: 'border-cyan-200 bg-cyan-50/60', badge: 'bg-cyan-100 text-cyan-800', accent: 'bg-cyan-500' },
];

export default function ReviewRoadmap() {
  return (
    <section aria-labelledby="review-roadmap-title" className="mx-auto mb-[60px] w-full max-w-5xl rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
      <h3 id="review-roadmap-title" className="mb-3 text-center text-xl sm:text-2xl font-bold text-slate-900">심사 절차</h3>
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step, index) => (
          <li key={step.title} className={`relative flex flex-col items-center rounded-xl border px-3 py-3 text-center ${step.card}`}>
            <span aria-hidden="true" className={`absolute inset-x-4 top-0 h-0.5 rounded-full ${step.accent}`} />
            <CardSnowCap variant={index} />
            <div className="mb-2 flex min-h-6 items-center justify-center gap-2">
              <span aria-hidden="true" className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${step.badge}`}>{index + 1}</span>
              <h4 aria-label={step.note ? `${step.title}(${step.note})` : undefined} className="text-base font-bold text-slate-900">{step.title}</h4>
            </div>
            <p className="w-full whitespace-pre-line text-center text-sm leading-5 text-slate-600">{step.description}</p>
            {index < steps.length - 1 && <ArrowRight aria-hidden="true" className="absolute -right-3 top-1/2 z-10 hidden h-5 w-5 -translate-y-1/2 text-slate-300 lg:block" />}
          </li>
        ))}
      </ol>
    </section>
  );
}
