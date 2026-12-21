import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {members,personal,corporate} from '../base44/shared/members.js'
import {legacyShares,legacyOrder,fractionPrices} from '../base44/shared/legacyShares.js'
import {postWallet} from '../base44/shared/posting.js'
import {activity} from '../base44/shared/statement.js'

function collection(){
  const rows=[]
  const matches=(r,q)=>Object.entries(q).every(([k,v])=>v?.$in?v.$in.includes(r[k]):r[k]===v)
  return {rows, bulkCreate(data){return data.map(r=>this.create(r))}, get:id=>rows.find(r=>r.id===id),
    create:data=>{const row={...data,id:String(rows.length+1),created_date:new Date().toISOString(),updated_date:'v1'};rows.push(row);return row},
    update:(id,data)=>Object.assign(rows.find(r=>r.id===id),data,{updated_date:"v2"}),
    updateMany:(q,patch)=>{const set=rows.filter(r=>matches(r,q));set.forEach(r=>Object.assign(r,patch.$set,{updated_date:'v2'}));return {updated:set.length}},
    filter:(q,sort,n=100,offset=0)=>structuredClone(rows.filter(r=>matches(r,q)).slice(offset,n+offset))}
}
function sale(){
  const db={SystemSetting:collection(),WalletPosting:collection(),Transaction:collection(),User:collection()}
  const config=db.SystemSetting.create({setting_key:'legacy_fraction_sale',setting_value:{enabled:true}})
  const user=db.User.create({email:'a@example.test',account_status:'active',kyc_status:'approved',wallet_balances:{
    usd:3.5,aud:.6,crypto_btc:.5,tsm:2.5,qqq:.00001,goog:32.21,frozen_tsm:.35,gold:.75,usdt:1.3},locked_balances:{tsm:.7}})
  const items=legacyShares(user.wallet_balances)
  const run=(patch={},price=async()=>100)=>legacyOrder({db,user,body:{action:'legacyPreview',currency:'USD',version:'v1',items,...patch},price,postWallet,spread:.003,feeRate:.001})
  return {db,config,user,items,run}
}
test('one batch preserves whole shares, reserves, collateral and original transaction units',async()=>{
  const {db,user,items,run}=sale()
  assert.deepEqual(items,[{symbol:'TSM',shares:.5},{symbol:'QQQ',shares:.00001},{symbol:'GOOG',shares:.21}])
  const preview=await run()
  assert.equal(db.WalletPosting.rows.length,0)
  const req={action:'legacySell',items:preview.lines}
  const receipt=await run(req)
  assert.equal(receipt.success,true)
  assert.equal(db.WalletPosting.rows.length,1)
  assert.equal(db.WalletPosting.rows[0].state,'posted')
  assert.equal(user.wallet_balances.usd,3.5+preview.total)
  assert.deepEqual([user.wallet_balances.tsm,user.wallet_balances.qqq,user.wallet_balances.goog,user.wallet_balances.frozen_tsm,user.locked_balances.tsm],[2,0,32,.35,.7])
  assert.equal(db.Transaction.rows.length,4)
  assert.deepEqual(db.Transaction.rows.slice(0,3).map(r=>activity(r).units),items.map(r=>r.shares))
  assert.ok(db.Transaction.rows.every(r=>r.reference_id===receipt.reference))
  assert.equal((await run(req)).success,false)
})
test('subset sales preserve unselected residues and honor a rising bid',async()=>{
  const {user,run,items}=sale()
  const {lines}=await run({items:items.slice(0,1)})
  const r=await run({action:'legacySell',items:lines},async()=>101)
  assert.ok(r.total>lines[0].net)
  assert.equal(user.wallet_balances.goog,32.21)
  assert.equal(user.wallet_balances.tsm,2)
})
test('declines unauthorized, incomplete, invalid, duplicated or changed sales before posting',async()=>{
  const {db,user,items,config,run}=sale()
  const {lines}=await run()
  const req={action:'legacySell',items:lines}
  for(const patch of [{items:[]},{items:[items[0],items[0]]},{items:[{symbol:'TSM',shares:2}]},{items:[{symbol:'AUD',shares:.6}]},
    {items:[{symbol:'QQQ',shares:1}]},{...req,version:'v0'},{currency:'USDT'},{action:'legacySell'}])assert.equal((await run(patch)).success,false)
  assert.equal((await run(req,async()=>99)).success,false)
  assert.equal((await run(req,async()=>NaN)).success,false)
  user.kyc_status='pending'
  assert.equal((await run(req)).success,false)
  user.kyc_status='approved'
  config.setting_value.enabled=false
  assert.equal((await run(req)).success,false)
  assert.equal(db.WalletPosting.rows.length,0)
  assert.equal(user.wallet_balances.usd,3.5)
})
test('uncertain journal write cannot trigger automatic retry',async()=>{
  const {db,run}=sale()
  const {lines}=await run()
  db.Transaction.create=()=>{throw Error('timeout')}
  assert.equal((await run({action:'legacySell',items:lines})).review,true)
  assert.equal(db.WalletPosting.rows[0].state,'pending')
})
test('company and personal profiles are owner scoped and cannot alter KYC, balances or permissions',async()=>{
  const db={MemberPost:collection(),MemberProfile:collection()}
  for(const name of Object.keys(db)){
    const schema=JSON.parse(readFileSync(new URL('../base44/entities/'+name+'.jsonc',import.meta.url)))
    for(const op of ['read','create','update','delete'])assert.equal(schema.rls[op],false)
  }
  const a={id:'a'},b={id:'b'}
  const details={alias:'Lily',type:'company',legalName:'Demo',representative:'Test',jurisdiction:'SG',registration:'test-01',role:'admin',kyc_status:'approved',wallet_balances:{usd:90}}
  const result=await members(db,a,{action:'save',details,version:null})
  assert.equal(result.details.legalName,'Demo')
  assert.equal(result.details.wallet_balances,undefined)
  assert.equal(result.details.role,undefined)
  assert.equal(result.details.kyc_status,undefined)
  assert.deepEqual((await members(db,b,{action:'profile',owner:'a'})).details,{})
  assert.equal((await members(db,a,{action:'save',details,version:null})).success,false)
  assert.equal((await members(db,a,{action:'save',details:{alias:'new'},version:'v1'})).details.alias,'new')
  assert.ok(personal.length>=10&&corporate.length>=12)
})
test('community protects private records, rejects active content and requires moderation for posts and comments',async()=>{
  const db={MemberPost:collection(),MemberProfile:collection()}
  const a={id:'a'},b={id:'b'},admin={id:'staff',role:'admin'}
  const call=(actor,action,p={})=>members(db,actor,{action,...p})
  await call(a,'save',{details:{alias:'Author',bio:'private'},version:null})
  assert.equal((await call(a,'publish',{body:'text',picture:'data:image/svg+xml;base64,abcd'})).success,false)
  await call(a,'publish',{body:'Hello',owner:'b',state:'published'})
  assert.equal((await call(b,'feed')).list.length,0)
  assert.equal((await call(b,'queue')).success,false)
  assert.equal((await call(b,'approve',{id:'1'})).success,false)
  assert.equal((await call(b,'remove',{id:'1'})).success,false)
  await call(admin,'approve',{id:'1'})
  const [row]=(await call(b,'feed')).list
  assert.equal(row.alias,'Author')
  assert.equal(row.owner,undefined)
  assert.equal(row.bio,undefined)
  await call(a,'publish',{body:'Reply',parent:'1'})
  assert.equal((await call(a,'comments',{id:'1'})).list.length,0)
  await call(admin,'approve',{id:'2'})
  assert.equal((await call(a,'comments',{id:'1'})).list.length,1)
  await call(a,'remove',{id:'1'})
  assert.equal((await call(b,'comments',{id:'1'})).success,false)
  assert.equal((await call(b,'feed')).list.length,0)
})

test('legacy rollout permits preview only for actual fractions and respects an admin stop',async()=>{
  const {db,user,run}=sale()
  db.SystemSetting.rows.length=0
  assert.equal((await run()).success,true)
  assert.equal(db.WalletPosting.rows.length,0)
  const original=user.wallet_balances
  user.wallet_balances={tsm:2,goog:32,usd:1.5}
  assert.equal((await run()).success,false)
  user.wallet_balances=original
  for(const enabled of [false,true]){
    db.SystemSetting.create({setting_key:'legacy_fraction_sale',setting_value:{enabled}})
    assert.equal((await run()).code,'disabled')
  }
})

test('legacy refreshes stale preview and reconciles mixed bids at the 50bp boundary',async()=>{
  const {db,user,run}=sale()
  const {lines,version}=await run({version:'old'})
  assert.equal(version,'v1')
  const req={action:'legacySell',version,items:lines,toleranceBps:50}
  const price=async s=>s==='TSM'?99.5:s==='QQQ'?99.9:102
  const result=await run(req,price)
  assert.equal(result.success,true)
  let total=0
  for(const r of db.Transaction.rows.filter(r=>r.transaction_type==='swap')){
    const gross=r.source_quantity*((await price(r.from_asset))*.997)
    assert.equal(r.amount_usd,gross)
    assert.equal(r.fee_usd,gross*.001)
    assert.equal(r.target_quantity,gross-r.fee_usd)
    total+=r.target_quantity
  }
  assert.equal(total,result.total)
  assert.equal(user.wallet_balances.usd,3.5+total)
  assert.equal((await run(req,price)).success,false)
  assert.equal(db.WalletPosting.rows.length,1)
})
test('one adverse bid stops the batch even if the total rises; old clients stay strict',async()=>{
  const {db,run}=sale()
  const {lines}=await run()
  const req={action:'legacySell',items:lines}
  const r=await run({...req,toleranceBps:50},async s=>s==='QQQ'?99.499:105)
  assert.equal(r.code,'slippage')
  assert.deepEqual(r.symbols,['QQQ'])
  assert.equal((await run(req,async()=>99.99)).success,false)
  assert.equal((await run({...req,toleranceBps:500})).success,false)
  assert.equal(db.WalletPosting.rows.length,0)
})

test('old stake does not block a newer sale, receipt recovery is read-only and owner scoped',async()=>{
  const {db,user,run}=sale()
  const version=user.updated_date='2026-12-21T05:17:05.244000Z'
  db.WalletPosting.rows.push({account:user.id,id:'prior',operation:'stake:old',version:'2026-12-21T01:04:36Z',created_date:'2025-01-01T00:00:00Z',state:'pending'})
  const requestId='00000000-1234-4321-8888-123456789012'
  const {lines}=await run()
  const result=await run({action:'legacySell',version,requestId,items:lines})
  assert.equal(result.success,true)
  const status={action:'legacyStatus',requestId}
  assert.equal((await run(status)).total,result.total)
  assert.equal(db.WalletPosting.rows[0].state,'pending')
  user.id='other'
  assert.equal((await run(status)).success,false)
  assert.equal(db.Transaction.rows.length,4)
})
test('current reservations and concurrent wallet changes never report a credit',async()=>{
  for(const blocked of [true,false]){
    const {db,user,run}=sale()
    if(blocked)db.WalletPosting.create({account:user.id,operation:'stake:test',version:'v1',state:'pending'})
    else db.User.get=()=>({...user,wallet_balances:{...user.wallet_balances,usd:9}})
    const {lines}=await run()
    assert.equal((await run({action:'legacySell',items:lines})).code,'notSold')
    assert.equal(db.WalletPosting.rows.at(-1).state,'cancelled')
    assert.equal(db.Transaction.rows.length,0)
    assert.equal(user.wallet_balances.usd,3.5)
  }
})

test('expired unmodified reservations close without selling, ambiguous ones stay pending',async()=>{
  for(const mode of ['unchanged','newer','journal','recent']){
    const {db,user,run}=sale()
    const requestId='10000000-1234-4321-8888-123456789012'
    const version='2025-01-01T00:00:00Z'
    user.updated_date=mode==='newer'?'2025-01-03T00:00:00Z':version
    const ticket=db.WalletPosting.create({operation:'legacySell:'+requestId,account:user.id,version,state:'pending'})
    if(mode!=='recent')ticket.created_date='2025-01-02T00:00:00Z'
    if(mode==='journal')db.Transaction.create({reference_id:ticket.id})
    const result=await run({action:'legacyStatus',requestId})
    assert.equal(result.code,mode==='unchanged'?'notSold':'review')
    assert.equal(ticket.state,mode==='unchanged'?'cancelled':'pending')
    assert.equal(user.wallet_balances.usd,3.5)
    assert.equal(user.wallet_balances.tsm,2.5)
  }
})
test('single user settlement never retries an uncertain write or cancels a credited wallet',async()=>{
  const {db,user,run}=sale()
  const {lines}=await run()
  const requestId='20000000-1234-4321-8888-123456789012'
  let calls=0
  const apply=db.User.update
  db.User.updateMany=()=>assert.fail('bulk user write')
  db.User.update=(id,patch)=>{calls++;apply(id,patch);throw Error('lost response')}
  assert.equal((await run({action:'legacySell',requestId,items:lines})).review,true)
  assert.equal((await run({action:'legacyStatus',requestId})).success,false)
  assert.equal(calls,1)
  assert.ok(user.wallet_balances.usd>3.5)
  assert.equal(db.WalletPosting.rows[0].state,'pending')
})

test('13 selections use two parallel quote requests with symbol-specific prices and stale fallback',async()=>{
  const symbols='GOOGL AAPL PLTR MU COIN AMD CRWV META TSLA XMAX SPY QQQ HOOD'.split(' ')
  const stocks=symbols.filter(s=>!['XMAX','SPY','QQQ'].includes(s)).map((symbol,id)=>({symbol,id}))
  for(const stale of [false,true]){
    let count=0
    const map=await fractionPrices(symbols,stocks,async ids=>{
      count++
      return {data:Object.fromEntries(ids.map(id=>[id,{quote:{USD:{price:id+5,last_updated:stale&&id===0?0:1}}}]))}
    },async list=>{
      count++
      return {trades:Object.fromEntries(list.map(s=>[s,{p:101+symbols.indexOf(s),t:1}]))}
    },time=>{if(!time)throw Error('stale')})
    assert.equal(map.size,13)
    assert.equal(count,stale?3:2)
    assert.equal(map.get('GOOGL'),stale?101:5)
    assert.equal(map.get('QQQ'),112)
  }
})
test('definitive wallet rejection returns immediately without retry or journal',async()=>{
  const {db,run}=sale()
  const {lines}=await run()
  db.User.update=async()=>{throw Object.assign(Error('invalid'),{status:422})}
  assert.equal((await run({action:'legacySell',items:lines})).code,'notSold')
  assert.equal(db.WalletPosting.rows[0].state,'cancelled')
  assert.equal(db.Transaction.rows.length,0)
})
