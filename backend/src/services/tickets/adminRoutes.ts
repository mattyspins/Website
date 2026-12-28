import { recommendLossback, defaultLossbackSettings, validateLossbackSettings, LossbackSettings } from './lossbackPolicy';
import { monthBounds, wagerPreview } from './wagerPreview';
import { Router } from 'express';
import { prisma } from '@/config/database';
import { AuthenticatedRequest } from '@/middleware/auth';
import { asyncHandler, createError } from '@/middleware/errorHandler';

// Mounted only behind the existing admin authentication and rate limiter.
export const ticketAdminRoutes = Router();
ticketAdminRoutes.get('/', asyncHandler(async (req: AuthenticatedRequest, res) => {
  if (!req.user?.isAdmin) throw createError.forbidden('Admin access required');
  const rows = await prisma.supportTicket.findMany({ take: 100, orderBy: [{createdAt:'desc'}, {id:'desc'}], select: {
    id:true, kind:true, status:true, createdAt:true, user:{select:{id:true,displayName:true}},
    events:{take:20,orderBy:{createdAt:'desc'},select:{id:true,kind:true,actorId:true,createdAt:true,details:true}}
  }});
  res.set('Cache-Control','no-store');
  res.json({success:true,data:rows});
}));
const settingsKey = 'support.lossback.settings';
async function loadSettings(): Promise<LossbackSettings> {
 const row=await prisma.systemConfig.findUnique({where:{key:settingsKey}});
 const settings=(row?.value??defaultLossbackSettings) as unknown as LossbackSettings;
 validateLossbackSettings(settings); return settings;
}
ticketAdminRoutes.get('/settings',asyncHandler(async(req:AuthenticatedRequest,res)=>{
 if(!req.user?.isAdmin)throw createError.forbidden();
 res.set('Cache-Control','no-store');res.json({success:true,data:await loadSettings()});
}));
ticketAdminRoutes.put('/settings',asyncHandler(async(req:AuthenticatedRequest,res)=>{
 if(!req.user?.isAdmin)throw createError.forbidden();
 const raw=req.body;
 if(!raw||!Array.isArray(raw.tiers)||raw.tiers.length>20||raw.tiers.some((t:unknown)=>!t||typeof t!=='object'))throw createError.badRequest('Invalid settings');
 const settings:LossbackSettings={capCents:raw.capCents,tiers:raw.tiers.map((t:{minimumCents:number;basisPoints:number})=>({minimumCents:t.minimumCents,basisPoints:t.basisPoints}))};
 try{validateLossbackSettings(settings);}catch{throw createError.badRequest('Invalid settings');}
 const value={capCents:settings.capCents,tiers:settings.tiers.map(t=>({...t}))};
 await prisma.systemConfig.upsert({where:{key:settingsKey},create:{key:settingsKey,value,updatedBy:req.user.id},update:{value,updatedBy:req.user.id}});
 res.json({success:true,data:settings});
}));
// Read-only until verified wager evidence and transactional reward handling are connected.
ticketAdminRoutes.get('/:id/evidence',asyncHandler(async(req:AuthenticatedRequest,res)=>{
 if(!req.user?.isAdmin)throw createError.forbidden();
 const row=await prisma.lossbackEvidence.findUnique({where:{ticketId:req.params.id},select:{mime:true,image:true,reportDate:true}});
 if(!row)throw createError.notFound();
 res.set('Cache-Control','no-store');
 res.json({success:true,data:{reportDate:row.reportDate,image:`data:${row.mime};base64,${Buffer.from(row.image).toString('base64')}`}});
}));
ticketAdminRoutes.post('/:id/review',asyncHandler(async(req:AuthenticatedRequest,res)=>{
 if(!req.user?.isAdmin)throw createError.forbidden();
 const {action,reason}=req.body;
 if(!['rejected','needs_evidence'].includes(action)||typeof reason!=='string'||!reason.trim()||reason.length>1000)throw createError.badRequest('Valid action and reason required; approval is disabled');
 await prisma.$transaction(async tx=>{
 const changed=await tx.supportTicket.updateMany({where:{id:req.params.id,kind:'lossback',status:{in:['open','needs_evidence']}},data:{status:action}});
 if(changed.count!==1)throw createError.conflict('Ticket unavailable for review');
 await tx.supportTicketEvent.create({data:{ticketId:req.params.id,actorId:req.user!.id,kind:action,details:{reason:reason.trim()}}});
 });
 res.json({success:true});
}));

ticketAdminRoutes.get('/:id/wager-preview',asyncHandler(async(req:AuthenticatedRequest,res)=>{
 if(!req.user?.isAdmin)throw createError.forbidden();
 const ticket=await prisma.supportTicket.findUnique({where:{id:req.params.id},select:{userId:true,createdAt:true,kind:true}});
 if(!ticket||ticket.kind!=='lossback')throw createError.notFound();
 const captured=await prisma.supportTicketEvent.findFirst({where:{ticketId:req.params.id,kind:'evidence_submitted'},orderBy:{createdAt:'asc'},select:{details:true}});
 if(captured?.details){res.set('Cache-Control','no-store');res.json({success:true,data:captured.details});return;}
 const b=monthBounds(ticket.createdAt);
 const [current,previous]=await Promise.all([
 prisma.razedDailyWager.aggregate({where:{userId:ticket.userId,date:{gte:b.current,lt:b.through}},_sum:{amount:true}}),
 prisma.razedDailyWager.aggregate({where:{userId:ticket.userId,date:{gte:b.previous,lt:b.current}},_sum:{amount:true}})
 ]);
 res.set('Cache-Control','no-store');
 res.json({success:true,data:wagerPreview(current._sum.amount?.toFixed(2)??null,previous._sum.amount?.toFixed(2)??null)});
}));

// Provisional quote only; no state change or payment.
ticketAdminRoutes.post('/:id/lossback-quote',asyncHandler(async(req:AuthenticatedRequest,res)=>{
 if(!req.user?.isAdmin)throw createError.forbidden();
 const netLoss=req.body?.netLossCents;
 if(!Number.isSafeInteger(netLoss)||netLoss<0)throw createError.badRequest('Enter a nonnegative loss in cents');
 const ticket=await prisma.supportTicket.findUnique({where:{id:req.params.id},include:{lossbackEvidence:true}});
 if(!ticket||ticket.kind!=='lossback'||!ticket.lossbackEvidence)throw createError.notFound();
 const captured=await prisma.supportTicketEvent.findFirst({where:{ticketId:ticket.id,kind:'evidence_submitted'},orderBy:{createdAt:'asc'}});
 const snapshot=captured?.details as {currentCents?:number;previousCents?:number}|null;
 if(!snapshot||!Number.isSafeInteger(snapshot.currentCents)||!Number.isSafeInteger(snapshot.previousCents))throw createError.conflict('Claim-time totals unavailable');
 const prior=await prisma.lossbackEvidence.findMany({where:{ticket:{userId:ticket.userId,id:{not:ticket.id},status:{in:['approved','paid']}}},select:{reportDate:true}});
 const quote=recommendLossback({currentWager:snapshot.currentCents!,previousWager:snapshot.previousCents!,netLoss,reportDate:ticket.lossbackEvidence.reportDate,priorApprovedReportDates:prior.map(p=>p.reportDate),alreadyPaidThisWeek:0},await loadSettings());
 res.set('Cache-Control','no-store');
 res.json({success:true,data:{...quote,verified:false,approvalEnabled:false}});
}));
