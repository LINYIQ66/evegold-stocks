import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {transformSync} from 'esbuild'
import {sanitize,missingFields,estimateProject} from '../base44/shared/privateMarkets.js'
import {advance,emptyBook,samples,transact,ticket,ledgerCsv} from '../src/components/private/market.js'

const corporate={sector:'company',company:'Demo business',registration:'DEMO001',contact:'demo@example.org',region:'SG',currency:'SGD',project:'Warehouse refit',
  amount:300000,months:18,purpose:'Repairs',repayment:'Cash flow',debt:100000,cash:50000,revenue:1000000,income:200000,factor:5,assumptions:'Illustrative multiples at year end'}
const property={...corporate,sector:'property',location:'Singapore',factor:4}
test('two valuation models distinguish gross value, equity and stressed leverage',()=>{
  const d=sanitize(corporate)
  assert.deepEqual(estimateProject(d),{low:800000,base:1000000,high:1200000,equity:950000,ratio:40,stressRatio:50,method:'EV_EBITDA',version:1})
  assert.equal(estimateProject(sanitize(property)).base,5000000)
  assert.equal(estimateProject(sanitize(property)).equity,4900000)
  assert.equal(estimateProject({...d,debt:2000000}).equity,-950000)
  assert.equal(estimateProject({...d,factor:0}),null)
  for(const n of [-1,'abc',true,Infinity,'1e8','1.0001'])assert.throws(()=>sanitize({...corporate,income:n}))
  assert.ok(missingFields(sanitize({...corporate,months:1.5})).includes('months'))
})
test('simulation only supports whole lots, quotes, quarterly cash flows and one redemption',()=>{
  const b=samples[0], book=emptyBook()
  assert.equal(transact(book,b,9,'issue'),book)
  assert.equal(ticket(b,book,1.01,'buy'),null)
  assert.equal(ticket(b,book,1,'sell'),null)
  assert.equal(ticket(b,book,10000,'buy'),null)
  assert.equal(ticket(b,book,10,'issue').ytm.toFixed(3),'6.000')
  let position=transact(book,b,10,'issue')
  assert.equal(position.records[0].cents,-1000000)
  position=advance(position)
  assert.equal(position.records[0].cents,15000)
  assert.equal(ticket(b,position,10,'issue'),null)
  position=transact(position,b,2,'sell')
  assert.equal(position.records[0].cents,197000)
  for(let i=0;i<14;i++)position=advance(position)
  assert.equal(position.records.filter(r=>r.side==='redeem').length,1)
  assert.equal(position.records.filter(r=>r.side==='coupon').length,4)
  assert.equal(position.holdings[b.id],0)
  assert.equal(ticket(b,position,1,'buy'),null)
  assert.match(ledgerCsv(position),/DEMO,4,SG01,SGD,redeem,8,8000.00/)
})
const read=p=>readFileSync(new URL('../base44/'+p,import.meta.url),'utf8')
const code=transformSync(read('functions/privateMarkets/entry.ts')
 .replace(/^import .*@base44.*$/m,'const createClientFromRequest=req=>req.sdk')
 .replaceAll('../../shared/',new URL('../base44/shared/',import.meta.url).href),{loader:'ts',format:'esm'}).code
const handler=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default
const alice={id:'alice_id',email:'alice@example.org',role:'user'}
const admin={id:'admin_id',email:'admin@example.org',role:'admin'}
function fixture(){
 const rows=[],prompts=[]
 const match=(r,q)=>Object.entries(q).every(([k,v])=>v?.$gt?r[k]>v.$gt:v?.$in?v.$in.includes(r[k]):r[k]===v)
 const table={
  create:async d=>{const row={...d,id:'record_'+rows.length,created_date:new Date().toISOString()};rows.push(row);return structuredClone(row)},
  filter:async (q,_,n,offset=0)=>structuredClone(rows.filter(r=>match(r,q)).slice(offset,n+offset)),
  updateMany:async (q,p)=>{const row=rows.find(r=>match(r,q));if(row)Object.assign(row,p.$set);return {updated:row?1:0}}
 }
 const core={UploadPrivateFile:async()=>({file_uri:'private://owned'}),CreateFileSignedUrl:async()=>({signed_url:'https://example.org/demo'}),
  InvokeLLM:async x=>{prompts.push(x.prompt);return {dropPercent:25,method:'Model',sensitivity:'Range',verify:'Check'}}}
 const call=async (person,body)=>{
  const sdk={auth:{me:async()=>person},asServiceRole:{entities:{FinanceApplication:table,VerificationGuard:{create:async()=>({id:'guard'}),filter:async()=>[{id:'guard'}],delete:async()=>{}}},integrations:{Core:core}},integrations:{Core:core}}
  const req={sdk,method:'POST',headers:new Headers(body.file?{'content-type':'multipart/form-data'}:{}),formData:async()=>Object.entries(body),json:async()=>body}
  const response=await handler(req)
  return {status:response.status,...await response.json()}
 }
 const create=(person=alice,payload=corporate)=>call(person,{action:'create',key:'demo_key',payload})
 return {rows,prompts,call,create}
}
test('private entity is function-only, identity and access are server enforced',async()=>{
 assert.deepEqual(JSON.parse(read('entities/FinanceApplication.jsonc')).rls,{create:false,read:false,update:false,delete:false})
 const {call,create,rows}=fixture()
 assert.equal((await create(null)).status,401)
 assert.equal((await create({...alice,account_status:'suspended'})).status,403)
 assert.equal((await create({...alice,role:'customer_viewer'})).status,403)
 const {row}=await create(alice,{...corporate,stage:'ready',owner_id:admin.id,valuation:{base:10}})
 await create()
 assert.equal(rows.length,1)
 assert.equal(row.stage,'draft')
 assert.equal(rows[0].owner_id,alice.id)
 assert.equal(row.valuation.base,1000000)
 for(const person of [admin,{...alice,id:'other_id'}])assert.equal((await call(person,{id:row.id,action:'get'})).status,404)
 assert.equal((await call(alice,{action:'list',scope:'review'})).status,403)
 assert.equal((await call(admin,{action:'list',scope:'review'})).rows.length,0)
 assert.equal((await call(alice,{action:'submit',id:row.id,revision:1,consent:true})).error,'documents')
 assert.equal((await call(alice,{action:'publish',id:row.id,revision:1})).status,400)
})
test('AI is optional, consented, redacted and invalidated by edits',async()=>{
 const {call,create,prompts}=fixture()
 const {row}=await create()
 const request={id:row.id,revision:1,action:'analyze',lang:'en'}
 assert.equal((await call(alice,request)).error,'consent')
 const result=await call(alice,{...request,consent:true})
 assert.equal(result.row.analysis.method,'Model')
 assert.equal(result.row.analysis.scenarioValue,750000)
 assert.doesNotMatch(prompts[0],/demo|warehouse|example.org|1000000|300000/i)
 assert.equal((await call(alice,{...request,consent:true})).status,409)
 const edited=await call(alice,{id:row.id,revision:2,action:'save',payload:corporate})
 assert.deepEqual(edited.row.analysis,{})
})
test('property documents, correction cycle, private access and independent signoff',async()=>{
 const {rows,create,call}=fixture()
 const {row}=await create(alice,property)
 const act=(person,action,extra={})=>call(person,{action,id:row.id,revision:rows[0].revision,...extra})
 const file=new File(['%PDF-1.7'],'doc.pdf',{type:'application/pdf'})
 for(const category of ['registration','accounts'])assert.equal((await act(alice,'attach',{file,category})).status,200)
 assert.equal((await act(alice,'submit',{consent:true})).error,'documents')
 const attached=await act(alice,'attach',{file,category:'collateral'})
 assert.doesNotMatch(JSON.stringify(attached),/private:\/\//)
 assert.equal((await act(alice,'submit',{consent:true})).row.stage,'submitted')
 assert.equal((await act({...alice,id:'other'},'document',{category:'accounts'})).status,404)
 assert.equal((await act(admin,'document',{category:'accounts'})).status,200)
 assert.equal((await act(alice,'save',{payload:property})).status,403)
 const move=(person,stage)=>act(person,'move',{stage,note:'reviewed'})
 assert.equal((await move(alice,'review')).status,403)
 await move(admin,'changes')
 await act(alice,'save',{payload:property})
 await act(alice,'submit',{consent:true})
 await move(admin,'review')
 await move(admin,'diligence')
 assert.equal((await move(admin,'ready')).status,403)
 assert.equal((await move({...admin,id:'second_admin'},'ready')).row.stage,'ready')
 assert.equal((await move(alice,'withdrawn')).status,403)
 assert.equal((await act(alice,'get')).row.events[0].actor,undefined)
 assert.equal((await act(admin,'get')).row.events[0].snapshot.payload.project,property.project)
})

import {cashPlan,profileFor} from '../base44/shared/projectTerms.js'
const issuer={...corporate,design:'equipment',amount:1000000,months:12,cycle:'3',amort:'bullet',rate:'6.00',
  headline:'Production expansion',teaser:'Installing a new production line in Singapore.'}
test('proposed terms, final stub, penny conservation and zero rate',()=>{
  const plan=cashPlan(sanitize(issuer))
  assert.equal(plan.total,106000000)
  assert.deepEqual(plan.rows.map(r=>r.interest),[1500000,1500000,1500000,1500000])
  assert.equal(cashPlan({...issuer,months:13}).rows.at(-1).interest,500000)
  for(const cycle of ['1','3','6','12'])for(const rate of [0,6.25,100]){
    const example=cashPlan({...issuer,rate,cycle,amount:101.23,months:29,amort:'equal'})
    assert.equal(example.rows.at(-1).balance,0)
    assert.equal(example.rows.reduce((a,r)=>a+r.due,0),example.total)
    assert.equal(example.total-example.interest,10123)
  }
  for(const rate of [1.001,-1,'1e2',101])assert.throws(()=>sanitize({...issuer,rate}))
  assert.ok(missingFields(sanitize({...issuer,rate:''})).includes('rate'))
  assert.throws(()=>sanitize({...issuer,design:'office'}))
  assert.equal(profileFor({...issuer,teaser:'offer 9% contact me now'}),null)
})
test('publication is separate, opt-in, moderated, revocable and excludes confidential terms',async()=>{
  const {rows,call,create}=fixture()
  const {row}=await create(alice,issuer)
  const outsider={...alice,id:'member_2'}
  const change=(u,visibility,over={})=>call(u,{id:row.id,action:'profile',visibility,revision:rows[0].revision,consent:true,note:'approved profile',...over})
  const gallery=()=>call(outsider,{action:'gallery'})
  assert.equal((await change(alice,'requested')).status,403)
  assert.equal((await call(null,{action:'gallery'})).status,401)
  rows[0].stage='ready'
  assert.equal((await change(admin,'visible')).status,403)
  assert.equal((await change(alice,'requested',{consent:false})).error,'consent')
  assert.equal((await change(alice,'requested')).row.visibility,'requested')
  assert.equal((await change(alice,'visible')).status,403)
  assert.equal((await change(admin,'visible',{revision:1})).status,409)
  assert.equal((await change(admin,'visible',{note:''})).error,'note')
  assert.deepEqual((await gallery()).rows,[])
  assert.equal((await change(admin,'visible')).row.visibility,'visible')
  assert.deepEqual((await gallery()).rows,[{id:row.id,...profileFor(issuer)}])
  assert.equal((await call(outsider,{id:row.id,action:'get'})).status,404)
  assert.equal((await change(outsider,'paused')).status,404)
  assert.equal((await change(alice,'paused')).row.visibility,'paused')
  assert.deepEqual((await gallery()).rows,[])
  assert.equal((await change(admin,'visible')).status,403)
  const release={headline:'Updated overview',teaser:'Second phase of the project in Singapore.',rate:88}
  await change(alice,'requested',{release})
  assert.deepEqual((await gallery()).rows,[])
  await change(admin,'visible',{release:{headline:'Tampered'}})
  assert.deepEqual((await gallery()).rows,[{id:row.id,...profileFor({...issuer,...release})}])
  assert.equal(rows[0].payload.rate,6)
  assert.equal((await change(admin,'paused')).row.visibility,'paused')
  assert.deepEqual((await gallery()).rows,[])
})

test('AI notes accept only supported languages and retain their language tag',async()=>{
 for(const [lang,name] of Object.entries({id:'Indonesian',vi:'Vietnamese',th:'Thai'})){
   const {create,call,prompts}=fixture()
   const {row}=await create()
   const request={id:row.id,revision:1,action:'analyze',consent:true}
   assert.equal((await call(alice,{...request,lang:'constructor'})).status,400)
   assert.equal(prompts.length,0)
   assert.equal((await call(alice,{...request,lang})).row.analysis.lang,lang)
   assert.ok(prompts[0].startsWith('Write in '+name+'.'))
 }
})
