'use client';
import {useState} from 'react';
import {api} from '@/lib/api';
export default function LossbackPage(){
 const [ticketId,setTicketId]=useState('');
 const [date,setDate]=useState(''),[file,setFile]=useState<File|null>(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function submit(){if(!file||!date)return;setBusy(true);setMessage('');try{
 if(file.size>630000||!['image/png','image/jpeg'].includes(file.type))throw new Error('Choose a PNG or JPEG smaller than 630 KB');
 const image=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=reject;r.readAsDataURL(file);});
 const r=await api.post(ticketId.trim()?`/api/support-tickets/lossback/${encodeURIComponent(ticketId.trim())}/evidence`:'/api/support-tickets/lossback',{reportDate:date,image},{credentials:'include'});setMessage(ticketId.trim()?'Replacement submitted for review':`Submitted for manual review: ${r.data.id}`);
 }catch(e){setMessage(e instanceof Error?e.message:'Submission failed');}finally{setBusy(false);}}
 return <main className="p-6 space-y-4"><h1>Loss-back claim</h1><p>Upload your seven-day Razed report with the Last Updated date visible. Hide unrelated personal details. Claims open Sunday 6 pm through Monday night, Guernsey time.</p><label>Existing claim ID (only if replacement requested) <input value={ticketId} onChange={e=>setTicketId(e.target.value)}/></label><label>Last Updated date <input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><label>Private report <input type="file" accept="image/png,image/jpeg" onChange={e=>setFile(e.target.files?.[0]??null)}/></label><button disabled={busy||!file||!date} onClick={submit}>Submit for review</button><p role="status">{message}</p></main>;
}
