import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'

export default async function(req) {
  const fail=error=>Response.json({success:false,error})
  try {
    const client=createClientFromRequest(req)
    const user=await client.auth.me()
    if(!user?.email || user.account_status==='suspended') return fail('登录后操作')
    const {stakeId}=await req.json()
    if(typeof stakeId!=='string') return fail('无效记录')
    const db=client.asServiceRole.entities
    const [stake]=await db.Stake.filter({id:stakeId,user_email:user.email,status:'active',ledger_verified:true})
    if(!stake) return fail('质押不存在或历史锁仓待核对')
    const [account]=await db.User.filter({email:user.email})
    const key=stake.asset.toLowerCase()
    const amount=stake.amount
    const locked={...account.locked_balances}
    const wallet={...account.wallet_balances}
    if(!['gold','silver','platinum','palladium'].includes(key) || !Number.isFinite(amount) || amount<=0 ||
      !Number.isFinite(locked[key]) || locked[key]<amount || !account.updated_date || !stake.updated_date) return fail('锁仓不足')
    const elapsed=Date.now()-Date.parse(stake.start_date)
    const rewards=amount*.045*elapsed/31536000000
    if(!Number.isFinite(rewards) || rewards<0 || stake.apr!==4.5) return fail('质押信息待核对')
    const {data}=await client.functions.invoke('getMetalPrices',{})
    const price=data?.prices?.[key]
    if(!Number.isFinite(price)||price<=0||!data.success||data.fallback||data.metalSource!=='spot') return fail('暂无报价')
    locked[key]-=amount
    wallet[key]=(wallet[key]||0)+amount+rewards
    const claimed=await db.Stake.updateMany({id:stakeId,user_email:user.email,status:'active',updated_date:stake.updated_date,ledger_verified:true},
      {$set:{status:'processing_review'}})
    if(claimed.updated!==1) return fail('质押状态已更新')
    const result=await db.User.updateMany({id:account.id,updated_date:account.updated_date},
      {$set:{wallet_balances:wallet,locked_balances:locked}})
    if(result.updated!==1) return fail('余额变更，请联系客服核对')
    for (const [type,n] of [['unstaking',amount],['staking_reward',rewards]] as const) {
      await db.Transaction.create({user_email:user.email,transaction_type:type,to_asset:stake.asset,
        description:'Stake '+stakeId,status:'completed',amount_usd:n*price})
    }
    await db.Stake.update(stakeId,{status:'unstaked'})
    return Response.json({success:true,rewards,principalReturned:amount})
  } catch {
    return fail('解押未确认，请核对账户并联系客服')
  }
}
