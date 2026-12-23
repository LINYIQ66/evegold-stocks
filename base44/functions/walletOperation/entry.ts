import { stakeOperation } from '../../shared/stakeLedger.js'
import { validBook } from '../../shared/fxFeed.js'
import { freshFx, currentPrices } from '../../shared/forex.js'
import { saveIdentity } from '../../shared/kyc.js'
import { kind } from '../../shared/statement.js'
import { postWallet } from '../../shared/posting.js'
import { withdrawAssets, shift } from '../../shared/withdrawRules.js'
import { customerWithdrawal, acceptWithdrawal, isHeld } from '../../shared/withdrawal.js'
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'

const metals = ['gold','silver','platinum','palladium']
const currencies = ['usd','usdt','sgd','eur','gbp','aud','nzd','cad','aed','jpy','hkd','twd','cnh']
const positive = n => Number.isFinite(n) && n > 0
const ok = () => Response.json({success:true})
const reject = error => Response.json({success:false,error,review:false})
function check(value, message='无效的请求或资产数量') {
  if (!value) throw new Error(message)
}

// No caller-supplied balance maps, owner IDs, APRs, product prices or settlement statuses.
export default async function(req) {
  let started = false
  let funding = false
  let reference = ''
  try {
    const client = createClientFromRequest(req)
    const actor = await client.auth.me()
    if (!actor?.email || actor.account_status === 'suspended') return reject('请登录有效账户')
    const db = client.asServiceRole.entities
    const body = await req.json()
    const { action,id } = body
    if(['stake','verifyStake','inspectStake'].includes(action))return Response.json(await stakeOperation(client,actor,body,action))
    if(action==='withdraw'||action==='cancelWithdraw')return Response.json(await customerWithdrawal(db,actor,body))
    if(action==='review'&&body.status==='processing')return Response.json(await acceptWithdrawal(db,actor,body))
    if(action==='kyc' || action==='reviewKyc') return await saveIdentity(db, actor, body)
    if(action==='notifyKyc'||action==='notifyTicket'){
      check(actor.role==='admin' && typeof id==='string' && id.length>0)
      const kyc=action==='notifyKyc'
      const row=await (kyc?db.User:db.SupportTicket).get(id)
      check(row?.id===id)
      const to=kyc?row.email:row.user_email
      check(typeof to==='string' && /^[^\s@,;<>]+@[^\s@,;<>]+$/.test(to))
      if(!kyc)check(row.created_by===to && row.admin_response)
      const status=row.kyc_status
      if(kyc)check(['approved','rejected','pending'].includes(status))
      await client.integrations.Core.SendEmail({
        to,subject:kyc?'EVE FINANCE identity review':'EVE FINANCE support update',
        body:kyc?'Your identity review status is '+status+'. Sign in to EVE FINANCE to review the details.':
          'Your support ticket has a new reply. Sign in to EVE FINANCE to view the response.'
      })
      return ok()
    }
    let email = actor.email
    const adjustment=action==='credit'||action==='debit'
    funding = adjustment || action === 'review'
    if(adjustment){
      check(actor.role==='admin' && typeof id==='string' && !!id)
      check(typeof body.requestId==='string' && /^[0-9a-f-]{36}$/i.test(body.requestId))
      reference='adj:'+body.requestId
      const subject=await db.User.get(id)
      check(subject?.email)
      email=subject.email
    }
    let request
    let held = false
    let payoutReference = ''
    if (action === 'review') {
      check(actor.role === 'admin' && typeof id === 'string','仅管理员可审核')
      reference=id
      request = await db.FundRequest.get(id)
      check(['approved','rejected'].includes(body.status))
      if (request?.request_type === 'withdrawal') {
        // Funds were frozen by the server at submission. Payout is recorded only after review and payment.
        held = await isHeld(db,request)
        payoutReference = typeof body.payoutReference==='string' ? body.payoutReference.trim().slice(0,200) : ''
        if (body.status==='approved') {
          if (!held) return reject('旧版申请未冻结资金，请驳回并请客户重新提交。')
          if (request.status!=='processing') return reject('请先完成资料审核，再确认打款。')
          if (!payoutReference) return reject('请填写银行流水号或链上交易哈希。')
        } else {
          if (!['pending','processing'].includes(request.status)) return reject('申请状态已变更，请刷新。')
          if (!String(body.notes||'').trim()) return reject('请填写驳回原因，客户会看到。')
        }
      } else check(request?.status === 'pending')
      check((held || request.created_by === request.user_email) && request.user_email,'申请人与账户不一致')
      email = request.user_email
    }
    const matches = await db.User.filter({email})
    const [account] = matches
    if (funding) {
      check(matches.length===1 && account?.id && account?.email===email)
      if (adjustment && (account.id!==id || !body.version || account.updated_date!==body.version)) {
        return reject('账户资料已变化，请刷新管理页核对余额和流水。')
      }
    }
    check(account?.updated_date && account.email === email,'请刷新账户')
    if (action === 'delivery') {
      check(typeof id==='string' && id.length > 0 && typeof body.version==='string' && !!body.version)
      const address = typeof body.address==='string' ? body.address.trim() : ''
      const notes = typeof body.notes==='string' ? body.notes.trim() : ''
      check(address.length > 0 && address.length <= 1000 && notes.length <= 500)
      const order = await db.PhysicalRedemption.get(id)
      check(order?.user_email === actor.email && order.status === 'processing' && !order.tracking_number && order.updated_date === body.version)
      const result = await db.PhysicalRedemption.updateMany({
        id, user_email: actor.email, status:'processing', updated_date:body.version
      },{$set:{delivery_address:address, delivery_notes:notes, delivery_requested_date:order.delivery_requested_date || new Date().toISOString()}})
      check(result?.updated===1)
      return ok()
    }
    const wallet = {...account.wallet_balances}
    const locked = {...account.locked_balances}
    const change = (map,key,delta) => {
      const after = (map[key] ?? 0) + delta
      check(Number.isFinite(after) && after >= 0 && after !== (map[key] ?? 0),'余额不足或精度无效')
      map[key] = after
    }
    const claim = async (entity,row,updates) => {
      check(row?.updated_date)
      const result = await entity.updateMany({id:row.id,updated_date:row.updated_date,status:row.status},{$set:updates})
      check(result.updated===1,'记录已变更，请刷新')
      started = true
    }
    // Same reservation and readback as trading. Undo the paperwork only when no funds moved.
    const save = (operation,undo) => postWallet(db,account,{wallet_balances:wallet,locked_balances:locked},operation)
      .catch(async error=>{
        if(error?.notPosted)await undo()
        throw error
      })
    const log = (type,asset,usd,description,extra={}) => db.Transaction.create({
      transaction_type:type,user_email:email,status:'completed',from_asset:asset.toUpperCase(),amount_usd:usd,description,...extra
    })
    const prices = async () => {
      const {data} = await client.functions.invoke('getMetalPrices',{})
      check(data?.success && !data.fallback && data.metalSource==='spot','报价不可用')
      return currentPrices(data.prices,data.forexUpdatedAt)
    }
    if (funding) {
      const key=String(adjustment?body.asset:request.asset).toLowerCase()
      const amount=adjustment?body.amount:request.amount
      const credit=adjustment?action==='credit':request.request_type==='deposit'
      const approved=adjustment || body.status==='approved'
      const balanceType=adjustment?body.balanceType:'wallet'
      const field=balanceType==='wallet'?'wallet_balances':'locked_balances'
      const balances=balanceType==='wallet'?wallet:locked
      const cell=held?'frozen_'+key:key
      const before=balances[cell]??0
      const type=credit?'deposit':'withdrawal'
      const symbol=key.toUpperCase()
      const operation=(approved?'fund:':'withdrawRefund:')+reference
      if(held && before+1e-6<amount)return reject('冻结资金与申请金额不符，请先核账。')
      let usd=amount
      let rate,mark
      if (approved) {
        check(['wallet','locked'].includes(balanceType))
        check(/^(crypto_)?[a-z0-9]{1,15}$/.test(key) && positive(amount))
        if(!adjustment){
          check((credit?['usd','usdt','sgd','cnh']:withdrawAssets).includes(key))
          check(credit || request.request_type==='withdrawal')
          check(key==='usdt' ? ['usdt_sol','usdt_trc20','usdt_erc20'].includes(request.method) : request.method==='bank_transfer')
        }
        if(kind(key)==='stock'&&!Number.isSafeInteger(amount))return reject('股票仅允许整股调整')
        if(kind(key)==='cash' && (!Number.isSafeInteger(Math.round(amount*100)) || Math.round(amount*100)/100!==amount))return reject('法币金额最多两位小数。')
        if(!credit && !held && before<amount)return reject('所选余额不足，未扣款。')
        const delta=credit?amount:-amount
        if(held)balances[cell]=shift(before,delta)
        else change(balances,key,delta)
        // Avoid binary cent drift without truncating pre-existing fractional wallet balances.
        if(!held && kind(key)==='cash' && Math.round(before*100)/100===before){
          const cents=Math.round(before*100)+Math.round(delta*100)
          check(Number.isSafeInteger(cents) && cents/100!==before)
          balances[key]=cents/100
        }
        // Use the original currency for the balance. Only the reporting column is converted.
        if(kind(key)==='cash' && key!=='usd'){
          const {data}=await client.functions.invoke('getMetalPrices',{bookAsset:key}).catch(()=>({}))
          // During rolling deploys a preceding feed may only return the live map.
          if(data?.success&&!data.fallback){
            if(validBook(data.book,key))mark=data.book
            else if(!data.book&&freshFx(data.forexUpdatedAt)&&positive(data.prices?.[key]))
              mark={rate:data.prices[key],asOf:data.forexUpdatedAt,source:'ExchangeRate-API'}
          }
          if(!mark)return Response.json({success:false,review:false,reference,error:'无法取得有效记账汇率，本次未入账。'})
          rate=mark.rate
          usd=amount*rate
          check(positive(usd))
        }
      } else if (held) {
        // A rejected or failed payout returns the full amount to the customer.
        balances[cell]=shift(before,-amount)
        balances[key]=shift(balances[key]??0,amount)
      }
      if(approved||held){
        // An attempt cancelled before any funds moved may be retried.
        const prior=await db.WalletPosting.filter({operation},'created_date',50)
        if(prior.some(row=>row.state!=='cancelled'))return Response.json({success:false,review:true,reference,error:'已有同编号操作，请查账，勿重复提交。'})
      }
      started=true
      if(!adjustment)await claim(db.FundRequest,request,{status:'processing_review'})
      let posting,tx
      if(approved||held){
        // Share the same reservation and balance readback as trading and lending.
        posting=await postWallet(db,account,{[field]:balances},operation).catch(async error=>{
          if(error?.notPosted&&!adjustment)await db.FundRequest.update(id,{status:request.status})
          throw error
        })
      }
      if(approved){
        const description=adjustment?'Admin '+action+' '+balanceType:'Approved '+id
        tx=await log(type,key,usd,description,{asset:symbol,native_amount:amount,reference_id:reference,
          fee_usd:0,...(mark?{exchange_rate:rate,fx_source:mark.source,fx_as_of:mark.asOf}:{}),...(credit?{to_asset:symbol}:{})})
        check(tx?.id)
        const row=await db.Transaction.get(tx.id)
        check(row?.status==='completed' && row.user_email===email && row.transaction_type===type &&
          row.amount_usd===usd && (!mark || row.exchange_rate===rate && row.fx_source===mark.source && row.fx_as_of===mark.asOf) &&
          row.asset===symbol && row.native_amount===amount && row.reference_id===reference)
      }
      const auditAction=adjustment?(credit?'add_funds':'deduct_funds'):body.status+'_fund_request'
      const details=(adjustment?[amount,key,balanceType,reference,posting.id,before,'->',balances[key],String(body.notes||'').slice(0,500)].join(' '):[id,payoutReference].filter(Boolean).join(' '))+(mark?' | '+mark.source+' '+mark.asOf+' USD/'+symbol+' '+rate:'')
      const audit=await db.AuditLog.create({admin_email:actor.email,target_user_email:email,action:auditAction,details})
      check(audit?.id)
      const trace=await db.AuditLog.get(audit.id)
      check(trace?.action===auditAction && trace.admin_email===actor.email && trace.target_user_email===email && trace.details===details)
      if(!adjustment){
        await db.FundRequest.update(id,{status:body.status,admin_notes:String(body.notes||'').slice(0,1500),
          ...(held?{funds_held:false}:{}),...(held&&approved?{payout_reference:payoutReference,paid_at:new Date().toISOString()}:{})})
        check((await db.FundRequest.get(id))?.status===body.status)
      }
      if(posting)await posting.finish()
      if(!adjustment)await client.integrations.Core.SendEmail({to:email,subject:'EVE FINANCE fund request',
        body:'Your fund request has been '+body.status+'.'}).catch(()=>console.warn('Notification failed'))
      return Response.json({success:true,reference,transactionId:tx?.id,asset:symbol,amount,balanceType,
        ...(approved?{before,after:balances[cell]}:{}),...(mark?{book:mark,usd}:{})})
    }
    if (action==='cancel' || action==='edit') {
      check(typeof id==='string')
      const row=await db.Transaction.get(id)
      check(row.user_email===email && row.status==='pending' && row.transaction_type==='swap')
      const meta=JSON.parse(row.description)
      const {symbol,currency}=meta
      check(['USD','USDT'].includes(currency) && !(typeof symbol !== 'string' || !/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol) || ["USD","USDT","EVE","EUR","GBP","AUD","NZD","CAD","SGD","HKD","JPY","THB","AED","CNH","CNY","TWD","INR","MYR","VND","IDR","LAK","CHF","GOLD","SILVER","PLATINUM","PALLADIUM","XAU","XAG","SKHYV"].includes(symbol)))
      check(['buy','sell'].includes(meta.side) && positive(meta.limitPrice))
      if (action==='edit') {
        if (meta.side==='sell' && !Number.isSafeInteger(meta.shares)) return reject('旧零股挂单请先撤单。')
        if (meta.quantityMode==='shares') return reject('整股限价单改价请先撤单，再重新挂单。')
        check(positive(body.price))
        await claim(db.Transaction,row,{exchange_rate:body.price,description:JSON.stringify({...meta,limitPrice:body.price,modifiedAt:new Date().toISOString()})})
      } else {
        const buy=meta.side==='buy'
        const key=(buy ? meta.currency || 'usdt' : meta.symbol).toLowerCase()
        const refund=buy ? row.amount_usd : meta.shares
        check(/^[a-z0-9.]{1,16}$/.test(key) && positive(refund))
        change(wallet,'frozen_'+key,-refund)
        change(wallet,key,refund)
        await claim(db.Transaction,row,{status:'processing_review'})
        const posting=await postWallet(db,account,{wallet_balances:wallet},'cancel:'+id).catch(async error=>{
          if(!error?.notPosted)throw error
          await db.Transaction.update(id,{status:'pending'})
          return null
        })
        if(!posting)return reject('账户正在处理其他操作，撤单未执行，请刷新后重试。')
        await db.Transaction.update(id,{status:'failed',description:JSON.stringify({...meta,cancelledAt:new Date().toISOString()})})
        await posting.finish()
      }
      return ok()
    }
    if (action==='redeem') {
      check(typeof id==='string' && Number.isSafeInteger(body.quantity) && body.quantity>0)
      const product=await db.PhysicalProduct.get(id)
      const qty=body.quantity
      check(product.is_active && product.stock_quantity>=qty)
      const key=product.redemption_price_gold>0?'gold':'silver'
      const cost=qty*product['redemption_price_'+key]
      check(positive(cost))
      change(wallet,key,-cost)
      const {updated}=await db.PhysicalProduct.updateMany({id,stock_quantity:product.stock_quantity,updated_date:product.updated_date},{$inc:{stock_quantity:-qty}})
      check(updated===1,'库存已变化')
      started=true
      const costs={total_cost_gold:key==='gold'?cost:0,total_cost_silver:key==='silver'?cost:0}
      const order=await db.PhysicalRedemption.create({...costs,user_email:email,product_id:id,product_name:product.name,
        quantity:qty,delivery_address:account.residential_address,status:'processing_review'})
      const posting=await save('redeem:'+order.id,async()=>{
        await db.PhysicalRedemption.update(order.id,{status:'cancelled'})
        await db.PhysicalProduct.updateMany({id},{$inc:{stock_quantity:qty}})
      })
      await log('physical_redemption',key,0,order.id,{...costs,reference_id:posting.id})
      await db.PhysicalRedemption.update(order.id,{status:'processing'})
      await posting.finish()
      return ok()
    }
    if (action==='metalLoan') {
      if (account.kyc_status!=='approved') return reject('请先完成账户认证')
      const asset=body.asset.toLowerCase()
      const qty=body.units
      check(metals.includes(asset) && positive(qty))
      const quotes=await prices()
      check(positive(quotes[asset]))
      change(wallet,asset,-qty)
      change(locked,asset,qty)
      const currency=body.currency.toLowerCase()
        check(currencies.includes(currency) && positive(quotes[currency]) && positive(body.amount))
        const value=body.amount*quotes[currency]
        check(value<=qty*quotes[asset]*.8+1e-9,'报价变动，超过贵金属抵押上限，请刷新')
        change(wallet,currency,body.amount)
      const row=await db.Loan.create({user_email:email,collateral_asset:asset.toUpperCase(),collateral_amount:qty,
          loan_asset:currency.toUpperCase(),loan_amount:body.amount,interest_rate:8.5,ltv_ratio:value/(qty*quotes[asset])*100,status:'processing_review'})
      started=true
      const posting=await save('metalLoan:'+row.id,()=>db.Loan.update(row.id,{status:'cancelled'}))
      await log('loan',asset,body.amount*quotes[body.currency.toLowerCase()],row.id,{to_asset:body.currency.toUpperCase(),reference_id:posting.id})
      await db.Loan.update(row.id,{status:'active',ledger_verified:true})
      await posting.finish()
      return ok()
    }
    if (action==='repayMetal') {
      check(typeof id==='string' && positive(body.amount) && ['USD','USDT'].includes(body.payment))
      const loan=await db.Loan.get(id)
      check((loan.user_email||loan.created_by)===email && loan.status==='active')
      check(loan.ledger_verified===true,'历史借据需要先核对锁仓记录')
      const key=loan.collateral_asset.toLowerCase()
      const currency=loan.loan_asset.toLowerCase()
      const rate=['usd','usdt'].includes(currency)?1:(await prices())[currency]
      check(positive(rate) && metals.includes(key) && positive(loan.collateral_amount))
      const since=Date.parse(loan.interest_since||loan.created_date)
      const days=Math.max(0,Math.floor((Date.now()-since)/86400000))
      const interest=(loan.unpaid_interest||0)+loan.loan_amount*loan.interest_rate*days/36500
      const total=loan.loan_amount+interest
      check(body.amount<=total+1e-9 && Math.abs(body.amount*rate-body.debit)<.005,'金额或汇率已更新，请重新核对')
      const full=body.amount>=total
      change(wallet,body.payment.toLowerCase(),-body.amount*rate)
      if(full){
        change(locked,key,-loan.collateral_amount)
        change(wallet,key,loan.collateral_amount)
      }
      await claim(db.Loan,loan,{status:'processing_review'})
      const posting=await save('repayMetal:'+id,()=>db.Loan.update(id,{status:'active'}))
      await log('repayment',body.payment,body.amount*rate,id,{reference_id:posting.id})
      await db.Loan.update(id,{status:full?'repaid':'active',loan_amount:full?0:loan.loan_amount-Math.max(0,body.amount-interest),
        unpaid_interest:Math.max(0,interest-body.amount),interest_since:new Date(since+days*86400000).toISOString()})
      await posting.finish()
      return ok()
    }
    return reject('不支持该操作')
  } catch(error) {
    console.error('walletOperation',error.message)
    if(error?.notPosted)return Response.json({success:false,review:false,...(reference?{reference}:{}),
      error:'账户正在处理其他操作，本次未提交、未扣款，请刷新后重试。'})
    if(funding)return Response.json({success:false,review:started,reference,
      error:started?'待核账，请勿重复操作。':'未提交，请核对权限、账户、币种和金额。'})
    return Response.json({success:false,review:started,
      error:started?'待核账，请勿重复操作，请联系客服':'操作未完成，请核对权限、余额及报价'})
  }
}