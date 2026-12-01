import React from 'react';
import { Sparkles } from 'lucide-react';
import { CONTEST_GRADE_OPTIONS } from '@/lib/types';

export default function GradeCriteria() {
  return (
    <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
      <div className="flex items-center gap-2 font-bold text-indigo-900">
        <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
        <span>우수제안발표대회 등급별 배점 기준 (4개 항목 합계 만점 120점)</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {CONTEST_GRADE_OPTIONS.map((opt) => (
          <span
            key={opt.grade}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-indigo-200 font-bold text-indigo-900 shadow-2xs"
          >
            <span className="text-indigo-600">{opt.grade}</span>
            <span className="text-slate-400 font-normal">({opt.label})</span>
            <span>{opt.score}점</span>
          </span>
        ))}
      </div>
    </div>
  );
}
