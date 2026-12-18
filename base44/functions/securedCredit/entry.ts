import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'
import { APR, amountDue, balances, keyFor } from '../../shared/credit.js'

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
      const { group, symbol, units, principal } = body
      const key = keyFor(group, symbol)
      const crypto = group === 'crypto'
      const { data } = await client.functions.invoke(crypto ? 'getCryptoPrices' : 'getStockPrices', {})
      const price = crypto ? data?.prices?.[key] : data?.prices?.[symbol]?.price
      if (!Number.isFinite(price) || price <= 0 || data.fallback) return fail('暂无可用报价')
      loan = {...owner, group, symbol, units, principal, price, apr:APR}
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
    const result = await User.updateMany({id:account.id,updated_date:body.version},{$set:next})
    if (result.updated === 0) {
      await SecuredLoan.update(loan.id,{status:repay ? 'active' : 'cancelled'})
      return fail('余额已变化，请刷新重试')
    }
    if (result.updated !== 1) throw Error('Wallet update unconfirmed')
    const asset = keyFor(loan.group,loan.symbol).toUpperCase()
    await Transaction.create({...owner, transaction_type:repay ? 'repayment' : 'loan', status:'completed',
      amount_usd:amount, reference_id:loan.id, from_asset:repay ? 'USD' : asset, to_asset:repay ? asset : 'USD',
      description:'SecuredLoan ' + loan.id})
    await SecuredLoan.update(loan.id,{status:repay ? 'repaid' : 'active'})
    return Response.json({success:true})
  } catch (error) {
    console.error('securedCredit', error.message)
    return fail(started ? '操作待核对，请勿重复提交，请联系客服' : '无法办理，请检查额度、余额和报价')
  }
}
