import { postWallet } from '../../shared/posting.js'
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'
import { APR, AUTO_CAP, cashKey, amountDue, balances, keyFor } from '../../shared/credit.js'

export default async function(req) {
  const fail = error => Response.json({ success: false, error })
  let started = false
  try {
    const client = createClientFromRequest(req)
    const me = await client.auth.me()
    if (!me?.email) return Response.json({success:false,error:'请先登录'},{status:401})
    const { SecuredLoan, User, Transaction } = client.asServiceRole.entities
    const body = await req.json()
    const repay = body.action === 'repay'
    if (!repay && body.action !== 'borrow') return fail('无效请求')
    const [account] = await User.filter({email: me.email})
    if (!repay && (account?.kyc_status !== 'approved' || account?.account_status === 'suspended')) return fail('请先完成账户认证')
    const owner = {user_email: me.email}
    if (!repay && body.requestId !== undefined) {
      if (typeof body.requestId!=='string' || !/^[a-f0-9-]{36}$/.test(body.requestId)) return fail('无效请求编号')
      const [previous]=await SecuredLoan.filter({...owner,request_id:body.requestId},'-created_date',1)
      if (previous) return fail('借款申请已收到，请核对借据，勿重复提交')
    }
    const pending = await SecuredLoan.filter({...owner,status:{$in:['opening','closing']}},'-created_date',1)
    if(pending.length) return fail('已有操作待核账，请勿重复提交')
    if (!account?.updated_date || account.updated_date !== body.version) return fail('账户已变化，请刷新后重试')
    let loan
    let amount
    if (repay) {
      if (typeof body.id !== 'string') return fail('借据无效')
      const existing = await SecuredLoan.filter({...owner, id:body.id, status:'active'})
      loan=existing[0]
      if (!loan) return fail('未找到可结清的借据')
      amount = amountDue(loan)
      if (amount !== body.amount) return fail('应还金额已变化，请刷新')
    } else {
      const { group, symbol, units, principal, currency='USD' } = body
      cashKey(currency)
      if (principal > AUTO_CAP) return fail('单笔自动审批上限为 500,000')
      const key = keyFor(group, symbol)
      const crypto = group === 'crypto'
      const { data } = await client.functions.invoke(crypto ? 'getCryptoPrices' : 'getStockPrices', {})
      const price = crypto ? data?.prices?.[key] : data?.prices?.[symbol]?.price
      if (!Number.isFinite(price) || price <= 0 || data.fallback) return fail('暂无可用报价')
      loan = {...owner, request_id:body.requestId, group, symbol, units, principal, currency, price, apr:APR}
      amount = principal
    }
    const next = balances(account, loan, amount, repay, loan.price)
    // Intermediate states remain visible for reconciliation on ambiguous write failures.
    started = true
    if (repay) {
      const claimed = await SecuredLoan.updateMany({...owner,id:loan.id,status:'active'},
        {$set:{status:'closing', settlement:amount}})
      if (claimed.updated !== 1) return fail('该笔借据已在处理中')
    } else {
      loan = await SecuredLoan.create({...loan,status:'opening'})
    }
    // All contenders publish their pending row before checking for competing writes.
    // A stale request cannot take over after the first writer finishes.
    const [first,other] = await SecuredLoan.filter({...owner,status:{$in:['opening','closing']}},'created_date',2)
    const [fresh] = await User.filter({email:me.email})
    if (!first || !fresh) throw Error('Missing reservation')
    if (other || first.id !== loan.id || fresh.id !== account.id || fresh.updated_date !== body.version) {
      await SecuredLoan.update(loan.id,repay ? {status:'active',settlement:0} : {status:'cancelled'})
      return fail('已有其他操作或余额已变化，请刷新')
    }
    const currency=loan.currency ?? 'USD'
    const cash=cashKey(currency)
    const key=keyFor(loan.group,loan.symbol)
    const posting=await postWallet(client.asServiceRole.entities,account,next,'credit:'+loan.id).catch(async error=>{
      if(!error?.notPosted)throw error
      await SecuredLoan.update(loan.id,repay ? {status:'active',settlement:0} : {status:'cancelled'})
      return null
    })
    if(!posting)return fail('已有其他操作或余额已变化，请刷新')
    const [posted]=await User.filter({email:me.email})
    if (posted?.id !== account.id || posted.wallet_balances?.[cash] !== next.wallet_balances[cash] ||
        posted.wallet_balances?.[key] !== next.wallet_balances[key] ||
        posted.locked_balances?.[key] !== next.locked_balances[key]) throw Error('Wallet update unconfirmed')
    const asset = keyFor(loan.group,loan.symbol).toUpperCase()
    await Transaction.create({...owner, transaction_type:repay ? 'repayment' : 'loan', status:'completed',
      amount_usd:amount, reference_id:loan.id, from_asset:repay ? currency : asset, to_asset:repay ? asset : currency, native_amount:amount, fee_usd:0,
      description:'SecuredLoan ' + loan.id})
    await SecuredLoan.update(loan.id,{status:repay ? 'repaid' : 'active'})
    await posting.finish()
    return Response.json({success:true})
  } catch (error) {
    console.error('securedCredit', error.message)
    return started ? Response.json({success:false,review:true,error:'操作待核对，请勿重复提交，请联系客服'}) : fail('无法办理，请检查额度、余额和报价')
  }
}