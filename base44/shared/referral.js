import {postWallet} from './posting.js'
import {activity,cashBalance} from './statement.js'

export const terms={commission:.3,deposit:2000,trade:500,bonus:100,newDays:30}
const alphabet='ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const cents=n=>Math.floor(n*100+1e-6)/100
const missing=e=>e?.status===404?null:Promise.reject(e)
const account=async(db,id)=>await Promise.resolve(db.User.get(id)).catch(missing)
const mask=email=>{
  const [name,host='']=String(email).split('@')
  return name.slice(0,2)+'***'+(host?'@'+host:'')
}
const newCode=()=>[...crypto.getRandomValues(new Uint8Array(8))].map(n=>alphabet[n%alphabet.length]).join('')

async function ownRow(db,user){
  const find=async()=>(await db.Referral.filter({owner:user.id},'created_date',1))[0]
  const row=await find()
  if(row)return row
  let code
  do code=newCode()
  while((await db.Referral.filter({code},'created_date',1)).length)
  await db.Referral.create({owner:user.id,code,inviter:'',friend:mask(user.email),status:'active',
    commission_paid:0,inviter_bonus_paid:0,friend_bonus_paid:0})
  return find()
}

// Only new customers can use a code: recently registered, never funded, never traded.
async function canJoin(db,user,row){
  if(row.inviter||Date.now()-Date.parse(user.created_date)>terms.newDays*86400000)return false
  return !(await db.Transaction.filter({user_email:user.email},'created_date',1)).length
}

// Withdrawn money does not count, and neither do locked credits or non-cash assets.
export async function progress(db,row,user){
  const base={user_email:user.email,status:'completed',created_date:{$gte:row.bound_at}}
  const [funds,trades]=await Promise.all([
    db.Transaction.filter({...base,transaction_type:{$in:['deposit','withdrawal']}},'created_date',500),
    db.Transaction.filter({...base,transaction_type:'swap',amount_usd:{$gte:terms.trade}},'created_date',1)
  ])
  const deposited=funds.reduce((sum,tx)=>{
    const item=activity(tx)
    if(!cashBalance(item.asset)||item.creditLocked||!(tx.amount_usd>0))return sum
    return sum+(tx.transaction_type==='deposit'?tx.amount_usd:-tx.amount_usd)
  },0)
  return {deposited:Math.max(0,cents(deposited)),traded:trades.length>0}
}

export async function referrals(db,actor,input){
  const user=await account(db,actor.id)
  if(!user)return {success:false,code:'failed'}
  const row=await ownRow(db,user)
  if(input.action==='referralJoin'){
    const code=typeof input.code==='string'?input.code.trim().toUpperCase():''
    if(!/^[A-Z0-9]{8}$/.test(code))return {success:false,code:'refUnknown'}
    const [from]=await db.Referral.filter({code},'created_date',1)
    if(!from)return {success:false,code:'refUnknown'}
    if(from.owner===user.id)return {success:false,code:'refSelf'}
    const inviter=await account(db,from.owner)
    // The inviter must be the older account, which also rules out two people inviting each other.
    if(!inviter||inviter.account_status==='suspended'||Date.parse(inviter.created_date)>=Date.parse(user.created_date)||
      !await canJoin(db,user,row))return {success:false,code:'refOld'}
    const result=await db.Referral.updateMany({id:row.id,inviter:''},{$set:{inviter:inviter.id,bound_at:new Date().toISOString()}})
    if(result.updated!==1)return {success:false,code:'refOld'}
    return referrals(db,actor,{action:'referral'})
  }
  const friends=await db.Referral.filter({inviter:user.id},'-bound_at',500)
  const total=key=>cents(friends.reduce((sum,r)=>sum+(r[key]||0),0))
  return {success:true,code:row.code,canJoin:await canJoin(db,user,row),verified:user.kyc_status==='approved',
    joined:row.inviter?{...await progress(db,row,user),qualified:!!row.qualified_at,paid:row.friend_bonus_paid>0}:null,
    commission:total('commission_paid'),bonus:total('inviter_bonus_paid'),
    friends:friends.map(r=>({id:r.id,name:r.friend,date:r.bound_at,qualified:!!r.qualified_at,commission:r.commission_paid||0}))}
}

const ready=user=>user?.kyc_status==='approved'&&user.account_status!=='suspended'
const plain=value=>String(value||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')
export function samePerson(a,b){
  const phone=user=>plain(user.contact_number)
  return phone(a).length>=6&&phone(a)===phone(b)||
    !!plain(a.kyc_full_name)&&plain(a.kyc_full_name)===plain(b.kyc_full_name)&&!!a.date_of_birth&&a.date_of_birth===b.date_of_birth
}

// Each payout is named after the amount already paid, so the same step can never be credited twice.
async function pay(db,row,userId,field,target,type,description){
  const paid=row[field]||0
  const due=Math.round((target-paid)*100)/100
  if(due<.01)return 0
  const user=await db.User.get(userId)
  const operation=['referral',row.id,field,paid.toFixed(2)].join(':')
  const advance=async amount=>{
    row[field]=Math.round((paid+amount)*100)/100
    await db.Referral.update(row.id,{[field]:row[field]})
  }
  const prior=(await db.WalletPosting.filter({operation},'-created_date',50)).find(p=>p.state!=='cancelled')
  if(prior){
    // Credited earlier but the running total was not saved. Without a statement entry staff must check.
    const [entry]=await db.Transaction.filter({reference_id:prior.id,transaction_type:type},'created_date',1)
    if(!entry)throw Error('Unconfirmed payout')
    await advance(entry.amount_usd)
    if(prior.state!=='posted')await db.WalletPosting.update(prior.id,{state:'posted'})
    return 0
  }
  const wallet={...user.wallet_balances}
  wallet.usd=(wallet.usd||0)+due
  const posting=await postWallet(db,user,{wallet_balances:wallet},operation)
  await db.Transaction.create({transaction_type:type,user_email:user.email,asset:'USD',to_asset:'USD',amount_usd:due,
    native_amount:due,fee_usd:0,status:'completed',reference_id:posting.id,description})
  await advance(due)
  await posting.finish()
  return due
}

export async function settleReferral(db,row){
  const [inviter,friend]=await Promise.all([account(db,row.inviter),account(db,row.owner)])
  if(row.status==='review'||!ready(inviter)||!ready(friend))return 0
  if(row.status!=='approved'&&samePerson(inviter,friend)){
    await db.Referral.update(row.id,{status:'review'})
    return 0
  }
  if(!row.qualified_at){
    const {deposited,traded}=await progress(db,row,friend)
    if(deposited>=terms.deposit&&traded){
      row.qualified_at=new Date().toISOString()
      await db.Referral.update(row.id,{qualified_at:row.qualified_at})
    }
  }
  // The running total includes limit orders that were placed earlier and filled later.
  const {rows}=await db.Transaction.aggregate({query:{user_email:friend.email,transaction_type:'swap',status:'completed',
    fee_usd:{$gt:0},created_date:{$gte:row.bound_at}},groupBy:'user_email',sum:['fee_usd']})
  const fees=rows[0]?.sum_fee_usd||0
  const bonus=row.qualified_at?terms.bonus:0
  let total=await pay(db,row,inviter.id,'commission_paid',cents(fees*terms.commission),'referral_commission','邀约提成 | '+row.friend)
  total+=await pay(db,row,inviter.id,'inviter_bonus_paid',bonus,'referral_bonus','邀约奖励 | '+row.friend)
  total+=await pay(db,row,friend.id,'friend_bonus_paid',bonus,'referral_bonus','新客户奖励')
  return total
}