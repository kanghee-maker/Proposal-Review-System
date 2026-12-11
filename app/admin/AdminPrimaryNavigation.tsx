'use client';
import React from 'react';
import Link from 'next/link';
import {Layers,FileText,BarChart3,Sparkles,Network,KeyRound} from 'lucide-react';
import {ADMIN_NAVIGATION,isAdminNavActive} from '@/lib/adminNavigation';
const icons={Layers,FileText,BarChart3,Sparkles,Network,KeyRound};
export default function AdminPrimaryNavigation({pathname,onNavigate}:{pathname:string;onNavigate?:(href:string)=>void}) {
  return <nav aria-label="관리자 주요 메뉴" className="bg-white border-t border-slate-100"><div className="max-w-7xl mx-auto px-3 sm:px-6 flex gap-1 lg:gap-2 overflow-x-auto">
    {ADMIN_NAVIGATION.map(item=>{const Icon=icons[item.icon];const active=isAdminNavActive(pathname,item.href);return <Link key={item.href} href={item.href} aria-current={active?'page':undefined} onClick={onNavigate?e=>{e.preventDefault();onNavigate(item.href);}:undefined} className={`flex items-center gap-2 px-3 lg:px-4 py-3 text-[15px] font-semibold border-b-2 transition whitespace-nowrap ${active?'border-[#1768d5] text-[#1768d5] bg-blue-50/50':'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'}`}><Icon className="w-4 h-4"/><span>{item.label}</span></Link>;})}
  </div></nav>;
}
