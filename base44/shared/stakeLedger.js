import {plans,stakeKey,earned,autoReleaseLimit} from './staking.js'
import {postWallet} from './posting.js'

const positive=n=>Number.isFinite(n)&&n>0
const requireValid=(ok,code='invalid')=>{if(!ok)throw Error(code)}
const snap=n=>Number(n.toFixed(12))
async function priceFor(client,asset){
  if(asset==='USDT')return 1
  const key=stakeKey(asset),crypto=key.startsWith('crypto_')
  const {data}=await client.functions.invoke(crypto?'getCryptoPrices':'getMetalPrices',{})
  const price=data?.prices?.[key]
  requireValid(positive(price)&&!data.fallback&&(crypto?
    data.coins?.some(c=>c.symbol===asset&&c.tradable!==false&&c.price===price):
    data.success&&data.metalSource==='spot'),'quote')
  return price
}

// Do not pledge new funds into a deficit. A legacy discrepancy may not
// consume loan collateral or prevent the return of separately verified locks.
export async function coverage(db,account,row){
  const owner={user_email:account.email},asset=row.asset
  const [stakes,loans,secured]=await Promise.all([
    db.Stake.filter({...owner,status:{$in:['active','processing_review']}},'-created_date',500),
    db.Loan.filter({$or:[owner,{created_by_id:account.id}],status:{$in:['active','processing_review']}},'-created_date',500),
    db.SecuredLoan.filter({...owner,status:{$in:['active','opening','closing']}},'-created_date',500)
  ])
  requireValid([stakes,loans,secured].every(list=>list.length<500)&&(!row.id||stakes.some(s=>s.id===row.id)),'review')
  const matching=stakes.filter(s=>s.asset?.toUpperCase()===asset)
  const collateral=loans.filter(l=>l.collateral_asset?.toUpperCase()===asset)
  const crypto=secured.filter(l=>l.group==='crypto'&&l.symbol===asset)
  const sum=(rows,key)=>rows.reduce((n,s)=>{
    requireValid(s.status==='active'&&positive(s[key]),'review')
    return n+s[key]
  },0)
  const principal=sum(matching,'amount')
  const reserved=sum(collateral,'collateral_amount')+sum(crypto,'units')
  const locked=account.locked_balances?.[stakeKey(asset)]??0
  const verified=sum(matching.filter(s=>s.ledger_verified===true),'amount')
  const available=locked-reserved-verified
  const same=(a,b)=>Math.abs(a-b)<=Number.EPSILON*4*Math.max(Math.abs(locked),Math.abs(a),Math.abs(b))
  const covered=Number.isFinite(locked)&&(locked>=principal+reserved||same(locked,principal+reserved))
  // A unique exact remainder is a reconciliation candidate, never proof by itself.
  const candidates=matching.filter(s=>s.ledger_verified!==true&&same(available,s.amount))
  const exact=available>0&&candidates.length===1&&candidates[0].id===row.id
  const canVerify=row.ledger_verified!==true&&!!row.id&&matching.some(s=>s.id===row.id&&s.updated_date===row.updated_date)&&(covered||exact)
  const canRelease=row.ledger_verified===true&&matching.some(s=>s.id===row.id&&s.updated_date===row.updated_date&&s.ledger_verified===true)
    &&Number.isFinite(locked)&&(locked>=reserved+verified||same(locked,reserved+verified))
  return {principal,reserved,locked,covered,verified,available,canVerify,canRelease}
}

// Older debits recorded no quantity or stake number. Each was written within seconds of its stake,
// so accept one only when exactly one debit and one stake of that asset share the moment.
async function originalDebit(db,row,symbol){
  const near=r=>Math.abs(Date.parse(r.created_date)-Date.parse(row.created_date))<=10000
  const owner={user_email:row.user_email}
  const [debits,stakes]=await Promise.all([
    db.Transaction.filter({...owner,transaction_type:'staking',from_asset:symbol},'-created_date',500),
    db.Stake.filter({...owner,asset:row.asset},'-created_date',500)
  ])
  if(debits.length>=500||stakes.length>=500)return null
  const found=debits.filter(near)
  const [tx]=found
  return found.length===1&&stakes.filter(near).length===1&&tx.id&&tx.status==='completed'&&
    !tx.reference_id&&tx.native_amount==null&&positive(tx.amount_usd)?tx:null
}

export async function stakeOperation(client,actor,body,mode){
  let started=false
  try{
    const db=client.asServiceRole.entities
    const opening=mode==='stake',closing=mode==='claim',admin=!opening&&!closing
    if(admin&&mode!=='inspectStake')requireValid(actor.role==='admin')
    let row,asset,units,protectedUnits,evidence,debitUsd
    if(opening){
      asset=String(body.asset).toUpperCase()
      units=body.units
      requireValid(positive(units)&&Number(units.toFixed(8))===units&&Number.isSafeInteger(Math.round(units*1e8)))
    }else{
      requireValid(typeof body.stakeId==='string'&&body.stakeId.length>0)
      row=await db.Stake.get(body.stakeId)
      requireValid(row?.status==='active'&&row.updated_date&&row.user_email&&((admin&&actor.role==='admin')||row.user_email===actor.email))
      asset=row.asset
      units=row.amount
      requireValid(earned(row)!==null&&row.apr===plans[asset],'review')
      if(closing&&row.ledger_verified!==true)requireValid(body.confirmLegacy===true,'review')
      if(mode==='verifyStake')requireValid(row.ledger_verified!==true,'review')
      requireValid(!row.closing_posting&&!row.end_date&&row.reward_paid==null,'review')
    }
    requireValid(typeof asset==='string'&&Object.hasOwn(plans,asset))
    const email=row?.user_email||actor.email
    const accounts=await db.User.filter({email})
    const [account]=accounts
    requireValid(accounts.length===1&&account.email===email&&account.id&&account.updated_date&&account.account_status!=='suspended')
    const key=stakeKey(asset)
    if(!opening){
      const report=await coverage(db,account,row)
      const prior=await db.Transaction.filter({user_email:email,transaction_type:{$in:['unstaking','staking_reward']},
        $or:[{reference_id:row.id},{description:'Stake '+row.id}]},'-created_date',1)
      const receipts=await db.WalletPosting.filter({account:account.id,operation:'claim:'+row.id,state:{$in:['posted','pending']}},'-created_date',1)
      requireValid(!prior.length&&!receipts.length,'review')
      if(report.canVerify){
        const journal=await db.Transaction.filter({user_email:email,transaction_type:'staking',reference_id:row.id},'-created_date',2)
        const [tx]=journal
        if(journal.length===1&&tx?.id&&tx.status==='completed'&&tx.native_amount===units&&
          tx.from_asset===key.toUpperCase()&&(!tx.asset||tx.asset===tx.from_asset)){
          evidence=tx.id
          report.canRelease=true
        }else if(!journal.length){
          const debit=await originalDebit(db,row,key.toUpperCase())
          if(debit){
            evidence=debit.id
            debitUsd=debit.amount_usd
            report.canRelease=true
          }
        }
      }
      if(mode==='inspectStake')return {success:true,report,version:account.updated_date,stakeVersion:row.updated_date}
      requireValid(closing?report.canRelease:report.canVerify,'short')
      if(closing)protectedUnits=report.reserved+(evidence?report.verified:Math.max(0,report.verified-units))
      if(admin){
        const proof=body.proof?.trim()
        requireValid(mode==='verifyStake'&&typeof proof==='string'&&proof.length>=8&&proof.length<=250&&
          body.version===account.updated_date&&body.stakeVersion===row.updated_date)
        const current=await db.User.get(account.id)
        requireValid(current?.updated_date===account.updated_date,'refresh')
        const audit=await db.AuditLog.create({admin_email:actor.email,target_user_email:email,action:'stake_lock_verification',
          details:JSON.stringify({stakeId:row.id,asset,units,report,proof,version:body.version})})
        requireValid(audit?.id)
        const result=await db.Stake.updateMany({id:row.id,user_email:email,status:'active',updated_date:row.updated_date},
          {$set:{ledger_verified:true,verification_audit:audit.id}})
        requireValid(result.updated===1)
        return {success:true}
      }
    }
    const wallet={...account.wallet_balances},locked={...account.locked_balances}
    requireValid(!opening||body.version===account.updated_date,'refresh')
    const free=wallet[key]??0,held=locked[key]??0
    requireValid([free,held].every(n=>Number.isFinite(n)&&n>=0))
    requireValid(opening?free>=units:held>=units,'short')
    if(opening)requireValid((await coverage(db,account,{asset})).covered,'uncovered')
    const price=await priceFor(client,asset)
    const now=Date.now(),date=new Date(now).toISOString()
    const reward=opening?0:earned(row,now)
    requireValid(Number.isFinite(reward)&&Number.isFinite((units+reward)*price))
    if(evidence)requireValid((units+reward)*price<autoReleaseLimit,'limit')
    // The recorded value must be plausible for this quantity, or staff should look at it.
    if(debitUsd){
      const ratio=debitUsd/units/price
      requireValid(ratio>.4&&ratio<2.5,'review')
    }
    wallet[key]=opening?free-units:free+units+reward
    const nextHeld=opening?held+units:held-units
    locked[key]=snap(held)===held&&snap(units)===units?snap(nextHeld):nextHeld
    if(closing&&locked[key]<protectedUnits){
      requireValid(protectedUnits-locked[key]<=Number.EPSILON*4*held,'short')
      locked[key]=protectedUnits
    }
    requireValid(wallet[key]!==free&&locked[key]!==held&&Number.isFinite(wallet[key]+locked[key]))
    started=true
    if(opening){
      row=await db.Stake.create({user_email:email,asset,amount:units,apr:plans[asset],
        start_date:date,status:'processing_review',ledger_verified:false})
      requireValid(row?.id)
    }else{
      const claimed=await db.Stake.updateMany({id:row.id,user_email:email,status:'active',...(evidence?{}:{ledger_verified:true}),updated_date:row.updated_date},
        {$set:{status:'processing_review',...(evidence?{ledger_verified:true,opening_transaction:evidence}:{})}})
      requireValid(claimed.updated===1)
    }
    const posting=await postWallet(db,account,{wallet_balances:wallet,locked_balances:locked},mode+':'+row.id,true).catch(async error=>{
      if(!error?.notPosted)throw error
      // No funds moved: withdraw the new stake, or keep the existing one claimable.
      await db.Stake.update(row.id,{status:opening?'cancelled':'active'})
      started=false
      throw Error('refresh')
    })
    for(const [type,n] of opening?[['staking',units]]:[['unstaking',units],['staking_reward',reward]]){
      if(!n)continue
      const receipt=await db.Transaction.create({user_email:email,transaction_type:type,asset:key.toUpperCase(),
        [opening?'from_asset':'to_asset']:key.toUpperCase(),native_amount:n,amount_usd:n*price,
        status:'completed',reference_id:row.id,description:'Stake '+row.id})
      requireValid(receipt?.id)
    }
    await db.Stake.update(row.id,opening?{status:'active',ledger_verified:true,opening_posting:posting.id}:
      {status:'unstaked',end_date:date,reward_paid:reward,closing_posting:posting.id})
    const saved=await db.Stake.get(row.id)
    requireValid(saved?.status===(opening?'active':'unstaked')&&saved.ledger_verified===true&&
      saved[opening?'opening_posting':'closing_posting']===posting.id)
    await posting.finish()
    return {success:true,stakeId:row.id,...(closing?{rewards:reward,principalReturned:units}:{})}
  }catch(e){
    const code=started?'pending':['quote','short','review','refresh','uncovered','limit'].includes(e.message)?e.message:'invalid'
    return {success:false,review:started,error:code}
  }
}