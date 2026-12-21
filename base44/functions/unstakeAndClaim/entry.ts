import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'
import { stakeOperation } from '../../shared/stakeLedger.js'

export default async function(req) {
  try {
    const client=createClientFromRequest(req)
    const user=await client.auth.me()
    if(!user?.email||user.account_status==='suspended')return Response.json({success:false,error:'登录后操作'})
    return Response.json(await stakeOperation(client,user,await req.json(),'claim'))
  } catch {
    return Response.json({success:false,error:'pending',review:true})
  }
}
