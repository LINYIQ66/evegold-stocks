import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync,readdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {buildSync} from 'esbuild'
import {createUiText} from '../src/lib/uiText.js'
import {uiMessages} from '../src/lib/uiMessages.js'
import {languages} from '../src/lib/languages.js'

test('every literal ui call has a five-language catalogue entry',()=>{
  for(const f of readdirSync('src',{recursive:true}).filter(f=>f.endsWith('.jsx'))){
    const source=readFileSync(resolve('src',f),'utf8')
    for(const [,key] of source.matchAll(/\bui\(("(?:[^"\\]|\\.)*")\)/g)){
      assert.ok(uiMessages[JSON.parse(key)],f+' '+key)
    }
  }
  for(const [key,row] of Object.entries(uiMessages)){
    assert.equal(row.length,5,key)
    assert.ok(row.every(v=>typeof v==='string'&&v.trim()),key)
    assert.ok(!row.slice(1).some(v=>/\p{Script=Han}/u.test(v)),key)
  }
})

test('financial controls preserve units, rates, account state and identifiers',()=>{
  for(const lang of languages){
    const ui=createUiText(lang)
    for(const k of ['USD','USDT','SGD','AAPL','adj:ref','x@y.test','__proto__'])assert.equal(ui(k),k)
    for(const [k,row] of Object.entries(uiMessages)){
      if(!k.startsWith('买价含 0.3%')&&!k.startsWith('卖出仅限整股')&&!k.startsWith('手续费 0.5%')&&!k.startsWith('外汇和黄金')&&!k.startsWith('最高抵押率 70%'))continue
      const rates=x=>x.replaceAll(',','.').match(/[0-9.]+%/g)?.sort()
      assert.deepEqual(rates(ui(k)),rates(row[0]),lang.code+' '+k)
    }
    assert.equal(ui.status('approved'),ui('已通过'))
    assert.equal(ui.status('processing_review'),ui('待核账'))
    assert.equal(ui.status('completed'),ui('已完成'))
    assert.notEqual(ui('市价单'),ui('限价单'))
    assert.ok(ui('SGD - Singapore Dollar').startsWith('SGD · '))
  }
})

// Render real React components with synthetic data. No platform connection or account changes.
const bundle=buildSync({stdin:{contents:`
  import React from 'react'
  import {renderToStaticMarkup} from 'react-dom/server'
  import {LanguageProvider} from '@/components/common/LanguageProvider'
  import {StaticRouter} from 'react-router-dom'
  import KYCApproved from '@/components/kyc/KYCApproved'
  import KYCStatus from '@/components/kyc/KYCStatus'
  import KYCForm from '@/components/kyc/KYCForm'
  import DocumentUpload from '@/components/kyc/DocumentUpload'
  import ActivityFeed from '@/components/account/ActivityFeed'
  import TransactionHistory from '@/components/wallet/TransactionHistory'
  import SwapQuoteDetails from '@/components/trading/SwapQuoteDetails'
  export function quote(fromAsset,toAsset){
    return renderToStaticMarkup(<LanguageProvider>
      <SwapQuoteDetails fromAsset={fromAsset} toAsset={toAsset} quote={{prices:{aud:.65,cnh:.15,gold:100,usd:1,silver:35}}}/>
    </LanguageProvider>)
  }
  export function render(status) {
    const user={kyc_status:status,kyc_notes:'  '}
    const transactions=[{id:'receipt-test',transaction_type:'deposit',status:'completed',description:'Admin credit wallet',created_date:'2026-12-20T06:00:48Z',asset:'USD',amount_usd:50000}]
    return renderToStaticMarkup(<LanguageProvider>
      <StaticRouter><KYCApproved/></StaticRouter><KYCStatus user={user}/><KYCForm user={user}/><DocumentUpload user={user}/>
      <ActivityFeed transactions={transactions}/><TransactionHistory transactions={transactions}/>
    </LanguageProvider>)
  }
`,loader:'jsx',resolveDir:process.cwd()},alias:{'@':resolve('src')},platform:'node',format:'cjs',bundle:true,external:['react','react-dom','react-dom/server','framer-motion','react-hook-form','@radix-ui/*'],mainFields:['module','main'],write:false}).outputFiles[0].text
const require=createRequire(import.meta.url)
for(const lang of languages)test('member centre renders in '+lang.code,()=>{
  const module={exports:{}}
  const host={localStorage:{getItem:()=>lang.code}}
  new Function('require','module','window',bundle)(require,module,host)
  const ui=createUiText(lang)
  for(const [a,b] of [['GOLD','USD'],['USD','GOLD'],['AUD','CNH'],['CNH','AUD']]){
    const preview=module.exports.quote(a,b)
    assert.ok(preview.includes(ui('买入价'))&&preview.includes(ui('卖出价')))
    assert.doesNotMatch(preview,/0[.,]3%|手续费|扣费|fee|点差|偏离/i)
    if(a==='GOLD')assert.ok(preview.includes('100.30')&&preview.includes('99.70'))
  }
  assert.ok(module.exports.quote('USD','SILVER').includes('0.5%'))
  for(const status of ['approved','pending','rejected','not_started']){
    const html=module.exports.render(status)
    const visible=html.replace(/<[^>]*>/g,' ')
    for(const label of [ui('Start Trading'),ui('Go to Wallet'),ui('Verification Status'),ui.status(status),ui('Document Upload'),ui('Personal Information'),ui('账户入账'),'50,000.00 USD','receipt-test'])assert.ok(visible.includes(label),lang.code+' '+label)
    assert.equal(html.includes('>'+ui('Review Notes:')+'</h4>'),false)
    assert.doesNotMatch(visible,/Admin credit|管理员手动|\bAPPROVED\b/)
    if(lang.code!=='en')assert.doesNotMatch(visible,/Verification Status|Your identity has|Personal Information|Upload File|Review Notes|Last [0-9]|Recent Activity/)
    if(lang.code!=='zh')assert.doesNotMatch(visible,/\p{Script=Han}/u)
  }
})
