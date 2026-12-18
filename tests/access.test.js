import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { transformSync } from 'esbuild'
const source=p=>readFileSync(new URL('../base44/'+p,import.meta.url),'utf8')
const schema=n=>JSON.parse(source('entities/'+n+'.jsonc'))
test('sensitive entities have explicit CRUD access policies',()=>{
  for(const name of ['Loan','Stake','Transaction','PhysicalRedemption','AuditLog','FundRequest','SupportTicket','Company','SecuredLoan']){
    const {rls}=schema(name)
    for(const op of ['create','read','update','delete'])assert.ok(rls[op] && Object.keys(rls[op]).length,name+' '+op)
    assert.equal(rls.update.user_condition.role,'admin')
    assert.equal(rls.delete.user_condition.role,'admin')
  }
  assert.equal(schema('SystemSetting').rls.create.user_condition.role,'admin')
  assert.equal(schema('FundRequest').rls.create.$and[0]['data.user_email'],'{{user.email}}')
})
test('balances cannot be supplied on signup or updated via profile',()=>{
  for(const field of ['wallet_balances','locked_balances']){
    assert.deepEqual(schema('User').properties[field].rls,{create:false,update:false})
  }
})
test('all handlers parse and check identity',()=>{
  for(const name of readdirSync(new URL('../base44/functions/',import.meta.url))){
    const s=source('functions/'+name+'/entry.ts')
    transformSync(s,{loader:'ts'})
    assert.match(s,/auth\.me\(/,name)
  }
})
const compile=async name=>{
  const code=transformSync(source('functions/'+name+'/entry.ts').replace(/^import .*@base44.*$/m,'const createClientFromRequest = req => req.sdk'),{loader:'ts',format:'esm'}).code
  return (await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default
}
const wallet=await compile('walletOperation')
function fixture(actor){
  const records={wallet_balances:{gold:4,usd:150},locked_balances:{},updated_date:'one',id:'1',email:'a@example.test'}
  const updates=[]
  const admin={User:{filter:()=>[records],updateMany:async(q,change)=>{updates.push(change.$set);return {updated:1}}},
    FundRequest:{get:()=>({created_by:'b@example.test',user_email:records.email,status:'pending'})},
    Stake:{create:data=>({...data,id:'s'}),update:()=>{}},Transaction:{create:()=>{}}}
  const sdk={auth:{me:async()=>actor},asServiceRole:{entities:admin},functions:{invoke:async()=>({data:{success:true,prices:{gold:2000}}})}}
  return {updates,run:async body=>(await wallet({sdk,json:async()=>body})).json()}
}
test('anonymous and non-admin reviews cannot write; mismatch rejected even for admin',async()=>{
  for(const actor of [null,{email:'a@example.test'},{role:'admin',email:'admin@example.test'}]){
    const f=fixture(actor)
    assert.equal((await f.run({action:'review',id:'r',status:'approved'})).success,false)
    assert.equal(f.updates.length,0)
  }
})
test('stake debits only available units and preserves other account values',async()=>{
  const f=fixture({email:'a@example.test'})
  assert.equal((await f.run({action:'stake',asset:'gold',units:5})).success,false)
  assert.equal((await f.run({action:'stake',asset:'gold',units:2})).success,true)
  assert.deepEqual(f.updates,[{wallet_balances:{gold:2,usd:150},locked_balances:{gold:2}}])
})
test('KYC form only writes approved profile keys and pending status',async()=>{
  const f=fixture({email:'a@example.test'})
  assert.equal((await f.run({action:'kyc',profile:{nationality:'SG',kyc_status:'approved',role:'admin'}})).success,true)
  assert.deepEqual(f.updates,[{nationality:'SG',kyc_status:'pending'}])
})
