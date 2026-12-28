// Recommendation only; never authorizes payment. All amounts are USD cents.
export interface LossbackInput {
 currentWager: number; previousWager: number; netLoss: number;
 reportDate: string; priorApprovedReportDates: string[]; alreadyPaidThisWeek: number;
}
function day(value: string): number {
 if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Invalid date');
 const d = new Date(value + 'T00:00:00Z');
 if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10) !== value) throw new Error('Invalid date');
 return d.getTime()/86400000;
}
export interface LossbackSettings { capCents: number; tiers: {minimumCents:number; basisPoints:number}[] }
export const defaultLossbackSettings: LossbackSettings = {capCents:10000,tiers:[{minimumCents:1000000,basisPoints:500},{minimumCents:2500000,basisPoints:750},{minimumCents:5000000,basisPoints:1000}]};
export function validateLossbackSettings(settings: LossbackSettings) {
 if (!Number.isSafeInteger(settings.capCents)||settings.capCents<0||!Array.isArray(settings.tiers)||!settings.tiers.length) throw new Error('Invalid reward settings');
 let last=-1, rate=-1;
 for(const t of settings.tiers){if(!Number.isSafeInteger(t.minimumCents)||t.minimumCents<0||t.minimumCents<=last||!Number.isSafeInteger(t.basisPoints)||t.basisPoints<0||t.basisPoints>10000||t.basisPoints<rate)throw new Error('Invalid reward tier');last=t.minimumCents;rate=t.basisPoints;}
}
export function recommendLossback(input: LossbackInput, settings: LossbackSettings = defaultLossbackSettings) {
 validateLossbackSettings(settings);
 const {currentWager, previousWager, netLoss, alreadyPaidThisWeek} = input;
 if (![currentWager,previousWager,netLoss,alreadyPaidThisWeek].every(n=>Number.isSafeInteger(n)&&n>=0)) throw new Error('Invalid amounts');
 const end = day(input.reportDate), start = end-6;
 const overlap = input.priorApprovedReportDates.some(d=>Math.abs(day(d)-end)<=6);
 const wager = Math.max(currentWager,previousWager);
 const basisPoints = settings.tiers.reduce((rate,t)=>wager>=t.minimumCents?t.basisPoints:rate,0);
 const amount = Math.min(Math.max(0,settings.capCents-alreadyPaidThisWeek),Math.floor(netLoss*(basisPoints/10000)));
 return {startDate:new Date(start*86400000).toISOString().slice(0,10),endDate:input.reportDate,basisPoints,overlap,recommendedCents:overlap?0:amount,requiresManualApproval:true};
}
