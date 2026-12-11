'use client';
import React,{Suspense} from 'react';
import {useSearchParams,useRouter} from 'next/navigation';
import ResultsHub,{ResultStage} from './ResultsHub';
function Content(){const params=useSearchParams(),router=useRouter();const requested=params.get('stage');const stage:ResultStage=requested==='1'||requested==='2'?requested:'0';return <ResultsHub stage={stage} onStageChange={s=>router.replace('/admin/results?stage='+s,{scroll:false})}/>;}
export default function Page(){return <Suspense fallback={<p>결과 메뉴 불러오는 중…</p>}><Content/></Suspense>;}
