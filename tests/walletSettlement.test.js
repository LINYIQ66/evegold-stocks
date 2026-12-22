import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {transformSync} from 'esbuild'
import {postWallet} from '../base44/shared/posting.js'

const email='a@example.test'
function table(seed=[]){
  const rows=seed.map((r,i)=>({id:String(i),updated_date:'r1',created_date:new Date().toISOString(),...r}))
  const match=(r,q)=>Object.entries(q).every(([k,v])=>v?.$in?v.$in.includes(r[k]):r[k]===v)
  return {rows,
    create:async r=>{const row={id:String(rows.length),updated_date:'r1',created_date:new Date().toISOString(),...r};rows.push(row);return {...row}},
    get:async id=>structuredClone(rows.find(r=>r.id===id)),
    filter:async q=>structuredClone(rows.filter(r=>match(r,q))),
    list:async()=>structuredClone(rows),
    update:async(id,p)=>Object.assign(rows.find(r=>r.id===id),p,{updated_date:'r'+Math.random()}),
    updateMany:async(q,p)=>{
      const list=rows.filter(r=>match(r,q))
      for(const r of list){Object.assign(r,p.$set);for(const [k,n] of Object.entries(p.$inc||{}))r[k]+=n}
      return {updated:list.length}
    }}
}
function fixture(name,{busy=false,kyc='approved',users}={}){
  const db=Object.fromEntries(['WalletPosting','Transaction','Loan','PhysicalRedemption','Stake','AuditLog'].map(k=>[k,table()]))
  db.User=table(users||[{email,kyc_status:kyc,wallet_balances:{gold:5,usd:1000},locked_balances:{}}])
  db.User.updateMany=async()=>{throw Error('Bulk user update not allowed')}
  db.PhysicalProduct=table([{is_active:true,stock_quantity:9,name:'Bar',redemption_price_gold:1}])
  if(busy)db.WalletPosting.rows.push({id:'busy',account:'0',state:'pending',operation:'swap:x',version:'r1',created_date:new Date().toISOString()})
  const client={auth:{me:async()=>({email,role:'admin'})},asServiceRole:{entities:db},
    functions:{invoke:async()=>({data:{success:true,metalSource:'spot',prices:{gold:4000,usd:1}}})}}
  const c={Response,console:{error(){},warn(){}},postWallet,createClientFromRequest:()=>client,currentPrices:p=>p,
    kind:()=>'metal',Deno:{serve:f=>{c.handler=f}}}
  const src=readFileSync(new URL('../base44/functions/'+name+'/entry.ts',import.meta.url),'utf8')
  vm.runInNewContext(transformSync(src.replace(/^import .*$/gm,'').replace('export default async function','handler=async function'),{loader:'ts'}).code,c)
  return {db,user:db.User.rows[0],run:async(body={})=>(await c.handler({json:async()=>body})).json()}
}
const redeem={action:'redeem',id:'0',quantity:2}
const loan={action:'metalLoan',asset:'GOLD',units:1,currency:'USD',amount:3000}

test('redemption debits once and releases its reservation',async()=>{
  const f=fixture('walletOperation')
  assert.equal((await f.run(redeem)).success,true)
  assert.equal(f.user.wallet_balances.gold,3)
  assert.equal(f.db.PhysicalProduct.rows[0].stock_quantity,7)
  assert.equal(f.db.PhysicalRedemption.rows[0].status,'processing')
  assert.equal(f.db.WalletPosting.rows[0].state,'posted')
})
test('metal loan opens and repays in full, returning the collateral',async()=>{
  const f=fixture('walletOperation')
  assert.equal((await f.run(loan)).success,true)
  assert.deepEqual([f.user.wallet_balances.gold,f.user.locked_balances.gold,f.user.wallet_balances.usd],[4,1,4000])
  assert.equal((await f.run({action:'repayMetal',id:'0',amount:3000,payment:'USD',debit:3000})).success,true)
  assert.deepEqual([f.user.wallet_balances.gold,f.user.locked_balances.gold,f.user.wallet_balances.usd],[5,0,1000])
  assert.equal(f.db.Loan.rows[0].status,'repaid')
  assert.ok(f.db.WalletPosting.rows.every(r=>r.state==='posted'))
})
test('a busy account moves no funds and leaves no stuck paperwork',async()=>{
  for(const body of [redeem,loan]){
    const f=fixture('walletOperation',{busy:true})
    const result=await f.run(body)
    assert.equal(result.success,false)
    assert.equal(result.review,false)
    assert.deepEqual(f.user.wallet_balances,{gold:5,usd:1000})
    assert.equal(f.db.PhysicalProduct.rows[0].stock_quantity,9)
    assert.equal((f.db.PhysicalRedemption.rows[0]||f.db.Loan.rows[0]).status,'cancelled')
  }
})
test('metal loans require an approved identity',async()=>{
  const f=fixture('walletOperation',{kyc:'pending'})
  assert.equal((await f.run(loan)).success,false)
  assert.equal(f.db.Loan.rows.length,0)
})
test('an account with paused interest is not paid',async()=>{
  const users=[{email,risk_tags:['暂停计息'],wallet_balances:{usd:36500}},{email:'b@example.test',risk_tags:[],wallet_balances:{usd:36500}}]
  const f=fixture('payDailyInterest',{users})
  assert.equal((await f.run()).usersPaid,1)
  assert.deepEqual(f.db.User.rows.map(u=>u.wallet_balances.usd),[36500,36504])
})
test('daily interest pays each account once and a busy account does not stop others',async()=>{
  const users=[{email,wallet_balances:{usd:36500}},{email:'b@example.test',wallet_balances:{usd:36500}}]
  const f=fixture('payDailyInterest',{users,busy:true})
  const first=await f.run()
  assert.equal(first.usersPaid,1)
  assert.equal(first.skipped.length,1)
  assert.deepEqual(f.db.User.rows.map(u=>u.wallet_balances.usd),[36500,36504])
  f.db.WalletPosting.rows.find(r=>r.id==='busy').state='cancelled'
  assert.equal((await f.run()).usersPaid,1)
  assert.equal((await f.run()).usersPaid,0)
  assert.deepEqual(f.db.User.rows.map(u=>u.wallet_balances.usd),[36504,36504])
  assert.equal(f.db.Transaction.rows.length,2)
})