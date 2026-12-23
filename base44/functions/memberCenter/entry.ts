import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'
import { members } from '../../shared/members.js'
import { referrals } from '../../shared/referral.js'
Deno.serve(async req=>{
  try{
    const client=createClientFromRequest(req)
    const actor=await client.auth.me()
    if(!actor?.id||actor.account_status==='suspended')return Response.json({success:false},{status:403})
    const input=await req.json()
    const db=client.asServiceRole.entities
    if(['referral','referralJoin'].includes(input.action))return Response.json(await referrals(db,actor,input))
    return Response.json(await members(db,actor,input))
  }catch{return Response.json({success:false,code:'failed'})}
})