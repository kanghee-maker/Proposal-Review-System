'use client';
import React,{useEffect,useState} from 'react';
import ManualReviewWorkspace from './ManualReviewWorkspace';
import { loadReviewEvents } from './loadReviewEvents';
export default function Page() {
  const [data,setData]=useState<any>(null),[error,setError]=useState('');
  useEffect(()=>{Promise.all([fetch('/api/manual-review?catalog=1',{cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.error||'조회 실패');return d;}),loadReviewEvents()]).then(([catalog,events])=>setData({...catalog,events})).catch(e=>setError(e.message));},[]);
  if(error)return <div role="alert" className="m-6 rounded-xl bg-red-50 p-6 text-red-800">{error}<button className="ml-4 underline" onClick={()=>location.reload()}>다시 불러오기</button></div>;
  if(!data)return <p className="p-8">추가 접수 및 검수 기록 확인 중…</p>;
  return <ManualReviewWorkspace {...data}/>;
}
