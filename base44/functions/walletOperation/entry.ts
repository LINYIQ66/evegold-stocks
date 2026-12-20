import { kind } from '../../shared/statement.js'
import { postWallet } from '../../shared/posting.js'
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'

const metals = ['gold','silver','platinum','palladium']
const currencies = ['usd','usdt','sgd','eur','gbp','aud','nzd','cad','aed','jpy','hkd','twd','cnh']
const positive = n => Number.isFinite(n) && n > 0
const ok = () => Response.json({success:true})
const reject = error => Response.json({success:false,error})
function check(value, message='无效的请求或资产数量') {
  if (!value) throw new Error(message)
}

// No caller-supplied balance maps, owner IDs, APRs, product prices or settlement statuses.
export default async function(req) {
  let started = false
  try {
    const client = createClientFromRequest(req)
    const actor = await client.auth.me()
    if (!actor?.email || actor.account_status === 'suspended') return reject('请登录有效账户')
    const db = client.asServiceRole.entities
    const body = await req.json()
    const { action,id } = body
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
    if(adjustment){
      check(actor.role==='admin' && typeof id==='string')
      const subject=await db.User.get(id)
      check(subject?.email)
      email=subject.email
    }
    let request
    if (action === 'review') {
      check(actor.role === 'admin' && typeof id === 'string','仅管理员可审核')
      request = await db.FundRequest.get(id)
      check(request?.status === 'pending' && ['approved','rejected'].includes(body.status))
      check(request.created_by === request.user_email && request.user_email,'申请人与账户不一致')
      email = request.user_email
    }
    const [account] = await db.User.filter({email})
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
    if(action==='kyc'){
      check(account.kyc_status!=='approved')
      const patch:Record<string,unknown>={}
      if(body.documentType){
        check(['passport','ic','drivers_license','proof_of_address'].includes(body.documentType))
        check(typeof body.uri==='string' && !!body.uri && !/^https?:/i.test(body.uri))
        patch.kyc_documents={...account.kyc_documents,[body.documentType]:body.uri}
      } else {
        for (const key of ['date_of_birth','nationality','contact_number','residential_address','occupation','source_of_funds']){
          if (typeof body.profile?.[key]==='string') patch[key]=body.profile[key].trim().slice(0,1000)
        }
        check(Object.keys(patch).length)
        patch.kyc_status='pending'
      }
      const result=await db.User.updateMany({id:account.id,updated_date:account.updated_date},{$set:patch})
      check(result.updated===1)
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
    const save = async () => {
      const result = await db.User.updateMany({id:account.id,updated_date:account.updated_date},
        {$set:{wallet_balances:wallet,locked_balances:locked}})
      check(result.updated===1,'账户已变化，请刷新')
    }
    const log = (type,asset,usd,description,extra={}) => db.Transaction.create({
      transaction_type:type,user_email:email,status:'completed',from_asset:asset.toUpperCase(),amount_usd:usd,description,...extra
    })
    const prices = async () => {
      const {data} = await client.functions.invoke('getMetalPrices',{})
      check(data?.success && !data.fallback && data.metalSource==='spot','报价不可用')
      return data.prices
    }
    if(adjustment){
      const key=String(body.asset).toLowerCase()
      const credit=action==='credit'
      check(/^(crypto_)?[a-z0-9]{1,15}$/.test(key) && positive(body.amount))
      check(kind(key)!=='stock' || Number.isSafeInteger(body.amount),'股票仅允许整股调整')
      check(['wallet','locked'].includes(body.balanceType))
      change(body.balanceType==='wallet'?wallet:locked,key,credit?body.amount:-body.amount)
      started=true
      await save()
      await log(credit?'deposit':'withdrawal',key,body.amount,'Admin '+action+' '+body.balanceType,{asset:key.toUpperCase(),native_amount:body.amount})
      await db.AuditLog.create({admin_email:actor.email,target_user_email:email,action:credit?'add_funds':'deduct_funds',
        details:[body.amount,key,body.balanceType,String(body.notes||'').slice(0,500)].join(' ')})
      return ok()
    }
    if (action === 'review') {
      const asset = request.asset.toLowerCase()
      const deposit = request.request_type === 'deposit'
      const approved = body.status === 'approved'
      if (approved) {
        check(['usd','usdt','sgd','cnh'].includes(asset) && positive(request.amount))
        check(deposit || request.request_type === 'withdrawal')
        check(asset==='usdt' ? ['usdt_sol','usdt_trc20','usdt_erc20'].includes(request.method) : request.method==='bank_transfer')
        change(wallet,asset,deposit?request.amount:-request.amount)
      }
      await claim(db.FundRequest,request,{status:'processing_review'})
      if (approved) {
        await save()
        await log(request.request_type,asset,request.amount,'Approved '+id,{native_amount:request.amount,reference_id:id,asset:asset.toUpperCase(),...(deposit?{to_asset:asset.toUpperCase()}:{})})
      }
      await db.FundRequest.update(id,{status:body.status,admin_notes:String(body.notes||'').slice(0,1500)})
      await db.AuditLog.create({admin_email:actor.email,target_user_email:email,action:body.status+'_fund_request',details:id})
      await client.integrations.Core.SendEmail({to:email,subject:'EVE FINANCE fund request',
        body:'Your fund request has been '+body.status+'.'}).catch(()=>console.warn('Notification failed'))
      return ok()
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
        const posting=await postWallet(db,account,{wallet_balances:wallet},'cancel:'+id)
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
      await save()
      await log('physical_redemption',key,0,order.id,costs)
      await db.PhysicalRedemption.update(order.id,{status:'processing'})
      return ok()
    }
    if (action==='stake' || action==='metalLoan') {
      const stake=action==='stake'
      const asset=body.asset.toLowerCase()
      const qty=body.units
      check(metals.includes(asset) && positive(qty))
      const quotes=await prices()
      check(positive(quotes[asset]))
      change(wallet,asset,-qty)
      change(locked,asset,qty)
      let row
      if (stake) {
        row=await db.Stake.create({user_email:email,asset:asset.toUpperCase(),amount:qty,apr:4.5,
          start_date:new Date().toISOString(),status:'processing_review'})
      } else {
        const currency=body.currency.toLowerCase()
        check(currencies.includes(currency) && positive(quotes[currency]) && positive(body.amount))
        const value=body.amount*quotes[currency]
        check(value<=qty*quotes[asset]*.8+1e-9,'报价变动，超过贵金属抵押上限，请刷新')
        change(wallet,currency,body.amount)
        row=await db.Loan.create({user_email:email,collateral_asset:asset.toUpperCase(),collateral_amount:qty,
          loan_asset:currency.toUpperCase(),loan_amount:body.amount,interest_rate:8.5,ltv_ratio:value/(qty*quotes[asset])*100,status:'processing_review'})
      }
      started=true
      await save()
      await log(stake?'staking':'loan',asset,stake?qty*quotes[asset]:body.amount*quotes[body.currency.toLowerCase()],row.id,
        stake?{}:{to_asset:body.currency.toUpperCase()})
      await (stake?db.Stake:db.Loan).update(row.id,{status:'active',ledger_verified:true})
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
      await save()
      await log('repayment',body.payment,body.amount*rate,id)
      await db.Loan.update(id,{status:full?'repaid':'active',loan_amount:full?0:loan.loan_amount-Math.max(0,body.amount-interest),
        unpaid_interest:Math.max(0,interest-body.amount),interest_since:new Date(since+days*86400000).toISOString()})
      return ok()
    }
    return reject('不支持该操作')
  } catch(error) {
    console.error('walletOperation',error.message)
    return reject(started?'待核账，请勿重复操作，请联系客服':'操作未完成，请核对权限、余额及报价')
  }
}
