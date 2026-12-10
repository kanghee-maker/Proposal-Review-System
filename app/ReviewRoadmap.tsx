import { ArrowRight } from 'lucide-react';

const steps = [
  { title: '담당자평가', note: '중복제안 검토', description: '2021~2025년 제안과\n중복 여부를 확인합니다.' },
  { title: '부서평가(0차)', description: '실행 가능성과 수용 여부를 검토합니다.' },
  { title: '1차평가', description: '항목별 점수와 심사의견을 작성합니다.' },
  { title: '2차평가', description: '1차 결과를 바탕으로 최종 심사합니다.' },
];

export default function ReviewRoadmap() {
  return (
    <section aria-labelledby="review-roadmap-title" className="mx-auto mb-8 w-full max-w-5xl rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h3 id="review-roadmap-title" className="mb-4 text-base font-bold text-slate-900">심사절차</h3>
      <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((step, index) => (
          <li key={step.title} className="relative rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="mb-3 flex items-start gap-2.5">
              <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-sm font-bold text-[#1768d5]">{index + 1}</span>
              <h4 className="min-w-0 pt-0.5 text-base font-bold text-slate-900">
                {step.title}
                {step.note && <span className="mt-0.5 block text-xs font-medium text-slate-500">({step.note})</span>}
              </h4>
            </div>
            <p className="whitespace-pre-line text-sm leading-6 text-slate-600">{step.description}</p>
            {index < steps.length - 1 && <ArrowRight aria-hidden="true" className="absolute -right-3 top-8 z-10 hidden h-5 w-5 text-slate-300 lg:block" />}
          </li>
        ))}
      </ol>
    </section>
  );
}
