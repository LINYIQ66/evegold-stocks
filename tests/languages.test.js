import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {languages,createLanguageStore,storageKey,resolveLanguage} from '../src/lib/languages.js'
import {interfaceCopy} from '../src/components/common/interfaceCopy.js'
import {getHomeCopy} from '../src/components/home/compact/homeCopy.js'

test('language preferences handle variants, invalid storage and tab synchronization',()=>{
 let stored='bad',listener,count=0
 const host={navigator:{languages:['de-DE','vi-VN']},localStorage:{
  getItem:k=>k===storageKey?stored:null,setItem:(k,v)=>{assert.equal(k,storageKey);stored=v}
 },addEventListener:(name,fn)=>{listener=fn},removeEventListener:(name,fn)=>{assert.equal(fn,listener);listener=null}}
 const store=createLanguageStore(host)
 assert.equal(store.get(),'vi')
 const off=store.subscribe(()=>count++)
 store.set('ZH_hans_CN')
 assert.equal(stored,'zh')
 assert.equal(createLanguageStore(host).get(),'zh')
 store.set('unknown')
 assert.equal(stored,'zh')
 stored='th-TH'
 listener({key:'other'})
 assert.equal(store.get(),'zh')
 listener({key:storageKey})
 assert.equal(store.get(),'th')
 assert.equal(count,2)
 off()
 assert.equal(listener,null)
 assert.equal(resolveLanguage(null),undefined)
})
test('private browsing keeps selection without localStorage',()=>{
 const store=createLanguageStore({get localStorage(){throw Error('denied')}})
 assert.equal(store.get(),'zh')
 store.set('id')
 assert.equal(store.get(),'id')
})
test('fixed studio, market, wallet and mobile text has translations in every selectable locale',()=>{
 const read=file=>readFileSync(new URL('../src/components/'+file+'.jsx',import.meta.url),'utf8')
 for(const file of ['private/PrivateMarkets','private/Applications','private/Exchange','private/Studio','wallet/BalanceCards','wallet/EquityHeader','common/MobileNav']){
   for(const [,key] of read(file).matchAll(/\b(?:t|copy|label)\('([^']*)','[^']*'\)/g)){
     for(const lang of ['id','vi','th'])assert.ok(interfaceCopy[key]?.[lang],file+' '+key+' '+lang)
   }
 }
 for(const {code,locale} of languages){
  assert.equal(resolveLanguage(locale),code)
  const home=getHomeCopy(code)
  assert.equal(Object.keys(home.markets).length,6)
  assert.equal(home.chapters.length,3)
  for(const text of [home.film,home.failed,home.close,home.prices,home.sub,...home.chapters.flat()]){
    assert.ok(text?.trim(),code)
  }
  if(code!=='en')assert.notEqual(home.title,getHomeCopy('en').title)
 }
})
