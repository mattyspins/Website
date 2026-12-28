import { wagerPreview } from './wagerPreview';
// Capture observed totals once, without treating daily aggregates as verified API totals.
export function claimSnapshot(at:Date,current:string|null,previous:string|null){
 return {...wagerPreview(current,previous),observedAt:at.toISOString(),source:'daily_database_unverified'};
}
