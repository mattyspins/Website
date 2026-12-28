import { monthBounds } from './wagerPreview';
import { claimSnapshot } from './claimSnapshot';
import { Router } from 'express';
import { prisma } from '@/config/database';
import { authMiddleware, AuthenticatedRequest } from '@/middleware/auth';
import { asyncHandler, createError } from '@/middleware/errorHandler';
import rateLimit from '@/config/rateLimit';
import { claimWindow } from './claimWindow';
import { validateEvidence } from './evidencePolicy';
export const ticketMemberRoutes = Router();
ticketMemberRoutes.use(authMiddleware, rateLimit({windowMs:60000,max:10}));
ticketMemberRoutes.post('/lossback', asyncHandler(async(req:AuthenticatedRequest,res)=>{
 const userId=req.user!.id;
 const at=new Date();
 const window=claimWindow(at);
 if(!window.open) throw createError.badRequest('Claims open Sunday 18:00 through Monday night Guernsey time');
 const {reportDate,image}=req.body;
 if(typeof reportDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) throw createError.badRequest('Invalid report date');
 const date=new Date(reportDate+'T00:00:00Z');
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==reportDate) throw createError.badRequest('Invalid report date');
 let evidence; try{evidence=validateEvidence(image);}catch{throw createError.badRequest('Invalid or oversized PNG/JPEG');}
 const sourceKey=`lossback:${userId}:${window.weekKey}`;
 try {
 const b=monthBounds(at);
 const [current,previous]=await Promise.all([
 prisma.razedDailyWager.aggregate({where:{userId,date:{gte:b.current,lt:b.through}},_sum:{amount:true}}),
 prisma.razedDailyWager.aggregate({where:{userId,date:{gte:b.previous,lt:b.current}},_sum:{amount:true}})
 ]);
 const snapshot=claimSnapshot(at,current._sum.amount?.toFixed(2)??null,previous._sum.amount?.toFixed(2)??null);
 const ticket=await prisma.supportTicket.create({data:{createdAt:at,userId,kind:'lossback',sourceKey,status:'open',lossbackEvidence:{create:{reportDate,mime:evidence.mime,image:evidence.bytes}},events:{create:{actorId:userId,kind:'evidence_submitted',details:snapshot}}},select:{id:true,status:true}});
 res.status(201).json({success:true,data:ticket});
 }catch(e){if((e as {code?:string}).code==='P2002')throw createError.conflict('A claim already exists for this week');throw e;}
}));
// A replacement is accepted only for the owner's existing claim when requested.
ticketMemberRoutes.post('/lossback/:id/evidence',asyncHandler(async(req:AuthenticatedRequest,res)=>{
 const userId=req.user!.id;
 const {reportDate,image}=req.body;
 if(typeof reportDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(reportDate))throw createError.badRequest('Invalid report date');
 const date=new Date(reportDate+'T00:00:00Z');
 if(!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==reportDate)throw createError.badRequest('Invalid report date');
 let evidence;try{evidence=validateEvidence(image);}catch{throw createError.badRequest('Invalid or oversized PNG/JPEG');}
 await prisma.$transaction(async tx=>{
 const changed=await tx.supportTicket.updateMany({where:{id:req.params.id,userId,kind:'lossback',status:'needs_evidence'},data:{status:'open'}});
 if(changed.count!==1)throw createError.conflict('Claim unavailable for replacement');
 const original=await tx.lossbackEvidence.findUnique({where:{ticketId:req.params.id}});
 if(!original||original.reportDate!==reportDate)throw createError.badRequest('Replacement must cover original report date');
 await tx.lossbackEvidence.update({where:{ticketId:req.params.id},data:{mime:evidence.mime,image:evidence.bytes}});
 await tx.supportTicketEvent.create({data:{ticketId:req.params.id,actorId:userId,kind:'evidence_resubmitted',details:{reportDate}}});
 });
 res.json({success:true});
}));
