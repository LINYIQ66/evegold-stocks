import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { creditLabel, customerTransaction, transactionAmount, activity, currencyNote, walletUnits, availableQuantity, csvCell, period, positions, quantity, summarize } from '../base44/shared/statement.js'

test('funding displays native SGD instead of mislabelling the reporting column as USD',()=>{
  const tx={transaction_type:'deposit',asset:'SGD',native_amount:50000,amount_usd:37500}
  assert.equal(transactionAmount(tx),'50,000.00 SGD')
  assert.equal(transactionAmount({...tx,native_amount:undefined}),'— SGD')
  assert.equal(transactionAmount({...tx,transaction_type:'withdrawal'}),'50,000.00 SGD')
  assert.equal(transactionAmount({transaction_type:'swap',amount_usd:15}),'15.00 USD')
})

test('customer credits keep original values, lock state and references without internal notes',()=>{
  const zh=cn=>cn
  for(const description of ['Admin credit wallet','Added 50000 SGD to wallet balance. Notes: internal','管理员手动充值','Approved req','Admin credit locked','Added 1 USD to locked balance.']){
    const locked=description.includes('locked')
    const raw=Object.freeze({id:'tx1',transaction_type:'deposit',status:'completed',asset:'SGD',native_amount:50000,amount_usd:37500,
      reference_id:description.startsWith('Approved')?'req':'adj:123',description,created_by:'staff@example.test'})
    const view=customerTransaction(raw)
    assert.equal(creditLabel(view,zh),locked?'账户入账（已锁定）':'账户入账')
    assert.equal(creditLabel(activity(raw)),locked?'Account credit (locked)':'Account credit')
    assert.deepEqual(activity(raw),activity(view))
    assert.equal(view.reference_id,raw.reference_id)
    assert.equal(transactionAmount(view),'50,000.00 SGD')
    assert.equal(view.description,undefined)
    assert.equal(view.created_by,undefined)
    assert.equal(raw.description,description)
  }
  const withdrawal={transaction_type:'withdrawal',description:'withdrawal instructions'}
  assert.equal(creditLabel(withdrawal),null)
  assert.equal(customerTransaction(withdrawal),withdrawal)
})

test('display precision never changes holdings or hides dust',()=>{
  assert.equal(quantity(2.98,'AAPL'),'2.98')
  assert.equal(quantity(.009,'NVDA'),'0.009')
  assert.equal(quantity(1.23456,'crypto_btc'),'1.2346')
  assert.equal(quantity(10,'gold'),'10.00')
  assert.equal(quantity(10,'usdt'),'10.00')
  assert.equal(quantity(.0000001,'crypto_btc'),'<0.0001')
  const p=positions({wallet_balances:{aapl:1.25,frozen_aapl:.25},locked_balances:{aapl:.5}})
  assert.deepEqual(p,[{symbol:'AAPL',free:1.25,frozen:.25,locked:.5,total:2}])
})
test('Singapore leap month and end-exclusive boundary',()=>{
  assert.deepEqual(period('2024-02-01','2024-02-29'),{$gte:'2024-01-31T16:00:00.000Z',$lt:'2024-02-29T16:00:00.000Z'})
  assert.throws(()=>period('2025-02-29','2025-03-01'))
  assert.throws(()=>period('2025-04-01','2025-03-01'))
})
const tx={id:'t',status:'completed',transaction_type:'swap',amount_usd:100,from_asset:'USD',to_asset:'AAPL',fee_usd:.1,exchange_rate:100,created_date:'2024-02-12T10:00:00Z'}
test('cash ledger groups currencies, counts actual fees once and excludes nonfinal rows',()=>{
  const rows=[tx,{...tx,status:'pending'},{...tx,status:'failed'},
    {...tx,from_asset:'AAPL',to_asset:'USD'},
    {transaction_type:'deposit',asset:'SGD',reference_id:'r',amount_usd:100,native_amount:130,status:'completed'},
    {transaction_type:'withdrawal',asset:'USD',reference_id:'s',amount_usd:20,status:'completed'}].map(activity)
  const s=summarize(rows)
  assert.equal(s.trades,2)
  assert.equal(s.fees,.2)
  assert.equal(s.buys,100)
  assert.equal(s.sells,100)
  assert.deepEqual(s.funds,[{currency:'SGD',inbound:130,outbound:0},{currency:'USD',inbound:0,outbound:20}])
  assert.equal(s.exceptions,2)
})
test('CSV escapes formulas and separators',()=>{
  assert.equal(csvCell('=1'),'"\'=1"')
  assert.equal(csvCell('a,b"c'),'"a,b""c"')
})
const moduleCode=readFileSync(new URL('../base44/functions/generateMonthlyInvestmentStatement/entry.ts',import.meta.url),'utf8')
  .replace(/^import .*@base44.*$/m,'const createClientFromRequest=req=>req.sdk')
  .replace('npm:jspdf@4.2.1',import.meta.resolve('jspdf'))
  .replace('../../shared/credit.js',new URL('../base44/shared/credit.js',import.meta.url).href)
  .replace('../../shared/statement.js',new URL('../base44/shared/statement.js',import.meta.url).href)
const handle=(await import('data:text/javascript;base64,'+Buffer.from(moduleCode).toString('base64'))).default
function fixture(extra=[]){
  const email='customer@example.test'
  const logs=[]
  const list=Array.from({length:501},(_,i)=>({...tx,user_email:email,id:'t'+i}))
  list.push(...extra.map(row=>({...row,user_email:email,created_date:tx.created_date})))
  list.push({...tx,id:'foreign',user_email:'someone-else'})
  list.push({...tx,id:'carry',created_date:'2024-01-31T12:00:00Z',description:JSON.stringify({executedAt:tx.created_date,sharesReceived:1})})
  list.push({...tx,id:'out',executed_at:'2024-02-29T16:00:00Z',user_email:email})
  const empty={filter:async()=>[]}
  const db={User:{filter:async()=>[{email,id:'a'}]},Transaction:{filter:async(q,sort,limit,skip)=>list.map(r=>({...r,created_by_id:'a'})).slice(skip,skip+limit)},
    Loan:empty,SecuredLoan:{filter:async()=>[{id:'self',user_email:email,status:'active',created_date:tx.created_date,principal:5000,apr:8.5,symbol:'INTC'},{id:'other',user_email:'other',status:'active'}]},
    FundRequest:empty,AuditLog:{...empty,create:row=>logs.push(row)}}
  return {logs,run:opts=>handle({json:async()=>({month:'2024-02',...opts}),sdk:{auth:{me:async()=>({email})},asServiceRole:{entities:db}}})}
}
test('no cross-account access, deterministic page deduplication, period by execution',async()=>{
  const f=fixture()
  assert.equal((await f.run({userEmail:'other'})).status,403)
  const report=await (await f.run({format:'json'})).json()
  assert.equal(report.rows.length,502)
  assert.deepEqual(report.debts.map(d=>d.id),['self'])
  assert.equal(report.debts[0].principal,5000)
  assert.equal(report.requests.length,0)
  assert.equal(report.audit.length,0)
  assert.equal(report.rows.some(r=>r.id==='carry'),true)
  assert.equal(report.rows.some(r=>r.id==='foreign'||r.id==='out'),false)
  assert.equal(f.logs.length,1)
})
test('customer PDF and statement retain posting IDs and original currency without operator notes',async()=>{
  const f=fixture([{id:'tx-credit',status:'completed',transaction_type:'deposit',asset:'USD',amount_usd:50000,
    reference_id:'adj:sample',description:'Admin credit wallet',created_by:'staff@example.test'}])
  const report=await (await f.run({format:'json'})).json()
  assert.deepEqual(report.summary.funds,[{currency:'USD',inbound:50000,outbound:0}])
  assert.doesNotMatch(JSON.stringify(report),/Admin credit|staff@example/)
  const data=await (await f.run({})).json()
  const pdf=Buffer.from(data.pdfBase64,'base64').toString('latin1')
  for(const part of ['Account credit','50,000.00 USD','tx-credit','adj:sample'])assert.ok(pdf.includes(part),part)
  assert.doesNotMatch(pdf,/Admin credit|staff@example/)
})
test('real multipage PDF renders from synthetic data and logs export',async()=>{
  const f=fixture()
  const data=await (await f.run({})).json()
  const pdf=Buffer.from(data.pdfBase64,'base64').toString('latin1')
  assert.equal(pdf.startsWith('%PDF'),true)
  assert.ok(pdf.match(/\/Type \/Page\b/g).length>2)
  assert.equal(f.logs[0].action,'statement_pdf')
})

test('available fiat and USDT show only spendable cents, other assets retain their units',()=>{
  for(const symbol of 'USD usdt JPY EUR SGD CNH HKD VND LAK IDR INR GBP AED THB TWD AUD NZD MYR CAD CHF CNY'.split(' ')){
    assert.equal(availableQuantity(10092.9012656258,symbol),'10,092.90')
    assert.equal(availableQuantity(9.9999,symbol),'9.99')
    assert.equal(availableQuantity(1.15,symbol),'1.15')
    assert.equal(availableQuantity(0.009,symbol),'0.00')
    assert.equal(availableQuantity(null,symbol),'—')
  }
  assert.equal(availableQuantity(1.23456,'crypto_btc'),'1.2346')
})

test('wallet separates whole shares from existing fractional entitlements',()=>{
  assert.equal(walletUnits(.9999,'MRNA'),'0.9999')
  assert.equal(walletUnits(16.62,'SPCX'),'16.62')
  assert.equal(walletUnits(.00000001,'QQQ'),'0.00000001')
  assert.equal(walletUnits(10,'MRNA'),'10')
  assert.equal(walletUnits(1.2345,'crypto_btc'),'1.2345')
})

test('cash presentation includes subcent charges, wallet totals and historical receipts',()=>{
  assert.equal(walletUnits(1177.8130530653,'usdt'),'1,177.81')
  assert.equal(quantity(.0004,'JPY'),'<0.01')
  assert.equal(currencyNote('实收 16 HOOD · 实付 1,177.8130530653 USD'),'实收 16 HOOD · 实付 1,177.81 USD')
  assert.equal(currencyNote('实收 16 HOOD · 实付 1177.8130530653 USD'),'实收 16 HOOD · 实付 1,177.81 USD')
  assert.equal(currencyNote('费用 $0.0002 / 2.344869 USDT / 1.123456 BTC'),'费用 $<0.01 / 2.34 USDT / 1.123456 BTC')
  assert.equal(currencyNote('{"side":"buy","symbol":"HOOD","limitPrice":73.47978,"currency":"USD"}'),'HOOD 限价买入 73.48 USD')
})
