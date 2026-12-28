// Guernsey local calendar; Sunday evening and Monday share a Monday claim key.
export function claimWindow(now: Date) {
 const parts = new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Guernsey',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',hourCycle:'h23'}).formatToParts(now);
 const get=(type:string)=>parts.find(p=>p.type===type)?.value;
 const date=new Date(`${get('year')}-${get('month')}-${get('day')}T00:00:00Z`);
 const sunday=get('weekday')==='Sun';
 const open=get('weekday')==='Mon'||(sunday&&Number(get('hour'))>=18);
 if(sunday) date.setUTCDate(date.getUTCDate()+1);
 return {open,weekKey:open?date.toISOString().slice(0,10):null};
}
