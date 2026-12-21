import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'
import { members } from '../../shared/members.js'
Deno.serve(async req=>{
  try{
    const client=createClientFromRequest(req)
    const actor=await client.auth.me()
    if(!actor?.id||actor.account_status==='suspended')return Response.json({success:false},{status:403})
    return Response.json(await members(client.asServiceRole.entities,actor,await req.json()))
  }catch{return Response.json({success:false,code:'failed'})}
})
