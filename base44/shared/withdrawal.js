import { postWallet } from './posting.js'
import { withdrawAssets, networks, requiredChecks, cleanDestination, destinationErrors, validAmount, available, privateFile, shift } from './withdrawRules.js'

const fail = (error,review=false,reference) => ({success:false,error,review,...(reference?{reference}:{})})
const busy = '账户正在处理其他操作，本次未提交、未扣款，请刷新后重试。'

// The admin-only posting proves that funds were set aside. A customer cannot create one.
export async function isHeld(db, request) {
  const rows = await db.WalletPosting.filter({operation:'withdraw:'+request.id},'created_date',5)
  return rows.some(row=>row.state==='posted')
}

async function claim(db, row, updates) {
  const {updated} = await db.FundRequest.updateMany({id:row.id,updated_date:row.updated_date,status:row.status},{$set:updates})
  return updated===1
}

async function submit(db, actor, body) {
  const asset = String(body.asset||'').toLowerCase()
  if (!withdrawAssets.includes(asset)) return fail('暂不支持该币种提款。')
  if (!validAmount(body.amount)) return fail('请输入有效的提款金额，最多两位小数。')
  if (typeof body.requestId!=='string' || !/^[0-9a-f-]{36}$/i.test(body.requestId)) return fail('请刷新页面后重新提交。')
  const method = asset==='usdt' ? body.method : 'bank_transfer'
  if (asset==='usdt' && !networks.includes(method)) return fail('请选择提币网络。')
  const details = cleanDestination(asset,body.details)
  if (destinationErrors(asset,method,details).length) return fail('收款资料有误，请核对后重新提交。')
  if (asset==='cnh' && !(privateFile(body.idFront) && privateFile(body.idBack))) return fail('请拍摄并提交身份证正反面。')

  const prior = (await db.FundRequest.filter({user_email:actor.email,request_key:body.requestId},'-created_date',5)).find(row=>row.status!=='cancelled')
  if (prior) return prior.status==='processing_review' ? fail('提款申请待核账，请勿重复提交，请联系客服。',true,prior.id) : {success:true,reference:prior.id}

  const [account,extra] = await db.User.filter({email:actor.email})
  if (extra || account?.id!==actor.id || !account.updated_date || account.account_status==='suspended') return fail('账户状态已变更，请重新登录。')
  if (account.kyc_status!=='approved') return fail('请先完成账户认证。')
  const wallet = {...account.wallet_balances}
  if (available(wallet[asset])<body.amount) return fail('可提余额不足，未扣款。')
  wallet[asset] = shift(wallet[asset],-body.amount)
  wallet['frozen_'+asset] = shift(wallet['frozen_'+asset]??0,body.amount)

  const row = await db.FundRequest.create({
    request_type:'withdrawal',user_email:actor.email,asset:asset.toUpperCase(),amount:body.amount,method,
    user_destination_details:details,request_key:body.requestId,status:'processing_review',
    ...(asset==='cnh'?{id_front_uri:body.idFront,id_back_uri:body.idBack}:{})
  })
  try {
    const posting = await postWallet(db,account,{wallet_balances:wallet},'withdraw:'+row.id)
    await db.FundRequest.update(row.id,{status:'pending',funds_held:true})
    await posting.finish()
    return {success:true,reference:row.id}
  } catch (error) {
    console.error('withdraw hold',row.id,error.message)
    if (!error?.notPosted) return fail('提款申请待核账，请勿重复提交，请联系客服。',true,row.id)
    await db.FundRequest.update(row.id,{status:'cancelled',admin_notes:'未提交，未扣款。'})
    return fail(busy)
  }
}

// Allowed only until review passes, so a customer cannot take back money that is being paid out.
async function cancel(db, actor, id) {
  const request = typeof id==='string' && id ? await db.FundRequest.get(id).catch(()=>null) : null
  if (request?.user_email!==actor.email || request.request_type!=='withdrawal') return fail('未找到该提款申请。')
  if (request.status!=='pending') return fail('申请已进入审核或打款，无法取消。')
  const held = await isHeld(db,request)
  const key = request.asset.toLowerCase()
  const [account] = await db.User.filter({email:actor.email})
  if (account?.id!==actor.id || !account.updated_date) return fail('账户状态已变更，请重新登录。')
  const wallet = {...account.wallet_balances}
  if (held) {
    if ((wallet['frozen_'+key]??0)+1e-6<request.amount) return fail('冻结资金待核对，请联系客服。')
    wallet['frozen_'+key] = shift(wallet['frozen_'+key],-request.amount)
    wallet[key] = shift(wallet[key]??0,request.amount)
  }
  if (!await claim(db,request,{status:held?'processing_review':'cancelled'})) return fail('申请状态已变更，请刷新。')
  if (!held) return {success:true,reference:id}
  try {
    const posting = await postWallet(db,account,{wallet_balances:wallet},'withdrawCancel:'+id)
    await db.FundRequest.update(id,{status:'cancelled',funds_held:false})
    await posting.finish()
    return {success:true,reference:id}
  } catch (error) {
    console.error('withdraw cancel',id,error.message)
    if (!error?.notPosted) return fail('取消结果待核账，请勿重复操作，请联系客服。',true,id)
    await db.FundRequest.update(id,{status:'pending'})
    return fail('账户正在处理其他操作，申请未取消，请稍后重试。')
  }
}

export const customerWithdrawal = (db,actor,body) =>
  body.action==='withdraw' ? submit(db,actor,body) : cancel(db,actor,body.id)

// Review passes before money leaves the bank. No balance changes here: the funds are already frozen.
export async function acceptWithdrawal(db, actor, body) {
  if (actor.role!=='admin') return fail('仅管理员可审核')
  const request = typeof body.id==='string' && body.id ? await db.FundRequest.get(body.id).catch(()=>null) : null
  if (request?.request_type!=='withdrawal' || request.status!=='pending') return fail('申请状态已变更，请刷新。')
  if (!await isHeld(db,request)) return fail('旧版申请未冻结资金，请驳回并请客户重新提交。')
  const asset = request.asset.toLowerCase()
  if (destinationErrors(asset,request.method,request.user_destination_details||{}).length ||
      (asset==='cnh' && !(privateFile(request.id_front_uri) && privateFile(request.id_back_uri)))) return fail('收款资料或证件不完整，请驳回。')
  const checks = requiredChecks(asset)
  if (!checks.every(key=>body.checks?.[key]===true)) return fail('请逐项核对收款资料。')
  if (!await claim(db,request,{status:'processing',verified_checks:checks,verified_at:new Date().toISOString(),admin_notes:String(body.notes||'').slice(0,1500)})) return fail('申请状态已变更，请刷新。')
  await db.AuditLog.create({admin_email:actor.email,target_user_email:request.user_email,action:'verified_withdrawal',details:[request.id,request.amount,request.asset,checks.join('+')].join(' ')})
  return {success:true,reference:request.id,asset:request.asset,amount:request.amount}
}