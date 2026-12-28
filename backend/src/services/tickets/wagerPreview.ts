// Daily records are indicative only: completeness and claim-time snapshots need verification.
export function monthBounds(at: Date){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Guernsey',year:'numeric',month:'numeric',day:'numeric'}).formatToParts(at);
 const get=(k:string)=>Number(parts.find(p=>p.type===k)?.value);
 const y=get('year'),m=get('month')-1;
 return {previous:new Date(Date.UTC(y,m-1,1)),current:new Date(Date.UTC(y,m,1)),through:new Date(Date.UTC(y,m,get('day')+1))};
}
export function wagerPreview(current:string|null,previous:string|null){
 const cents=(s:string|null)=>{if(s===null||!/^\d+\.\d{2}$/.test(s))return null;const n=Number(s.replace('.',''));return Number.isSafeInteger(n)?n:null;};
 const c=cents(current),p=cents(previous);
 const max=c===null||p===null?null:Math.max(c,p);
 return {currentCents:c,previousCents:p,indicativeBasisPoints:max===null?null:max>=5000000?1000:max>=2500000?750:max>=1000000?500:0,verified:false};
}
