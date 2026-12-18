import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'

const DAY = 86400000
const iso = ms => new Date(ms).toISOString().slice(0,10)
const shift = (date, days) => iso(Date.parse(date+'T12:00:00Z') + days*DAY)
const ny = new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'})
function completedDay(now){
  const p = Object.fromEntries(ny.formatToParts(now).map(x=>[x.type,x.value]))
  const date = [p.year,p.month,p.day].join('-')
  // Give end-of-day feeds time to settle. Never rank an in-progress session.
  return Number(p.hour) < 17 ? shift(date,-1) : date
}
function baselineDate(date,period){
  if(period==='day') return shift(date,-1)
  if(period==='week') return shift(date,-7)
  if(period==='ytd') return (Number(date.slice(0,4))-1)+'-12-31'
  const last = shift(date.slice(0,8)+'01',-1)
  return last.slice(0,8)+String(Math.min(+last.slice(8),+date.slice(8))).padStart(2,'0')
}

const cache = new Map()
async function cached(key,load){
  const hit=cache.get(key)
  if(hit && Date.now()-hit.time<300000) return hit.value
  if(cache.size>=20) cache.delete(cache.keys().next().value)
  const value=load()
  cache.set(key,{time:Date.now(),value})
  try { return await value }
  catch(e){ cache.delete(key); throw e }
}
async function request(url,headers){
  const r=await fetch(url,{headers,signal:AbortSignal.timeout(4000)})
  if(!r.ok){
    await r.body?.cancel()
    throw Error('HTTP '+r.status)
  }
  return r.json()
}
const usable = r => /^[A-Z][A-Z0-9.-]{0,14}$/.test(r.T) && Number.isFinite(r.c) && r.c>0
async function grouped(anchor){
  const key=Deno.env.get('POLYGON_API_KEY')
  if(!key) throw Error('no grouped feed')
  for(let n=0;n<=7;n++){
    const date=shift(anchor,-n)
    if([0,6].includes(new Date(date).getUTCDay())) continue
    const rows=await cached('us:'+date,async()=>{
      const json=await request('https://api.polygon.io/v2/aggs/grouped/locale/us/market/stocks/'+date+'?adjusted=true',{Authorization:'Bearer '+key})
      if(json.status==='ERROR') throw Error('grouped error')
      return (json.results||[]).filter(usable)
    })
    if(rows.length) return {date,rows}
  }
  throw Error('no grouped session')
}

// A bounded, explicitly labelled universe for outages or plan restrictions.
const symbols='AAPL MSFT NVDA AMZN GOOGL META TSLA AMD INTC SNDK MU MSTR PLTR HOOD NFLX ORCL COIN BABA CRWV SPY QQQ DIA IWM TQQQ SQQQ SOXL SOXS YINN FXI KWEB GLD SLV TLT VOO VTI XLK XLF SMH XLE XBI ARKK IBIT ETHA AVGO QCOM ARM TSM ASML AMAT LRCX MRVL DELL SMCI IBM CSCO CRM ADBE NOW PANW CRWD NET SHOP UBER ABNB DASH RBLX RDDT SNAP PINS PYPL XYZ SOFI AFRM JPM BAC WFC GS MS C V MA AXP WMT COST TGT HD NKE SBUX MCD DIS KO PEP BA CAT GE F GM RIVN NIO XPEV LI PDD JD BIDU XOM CVX OXY LLY UNH JNJ PFE MRK ABBV GILD MRNA RKLB ASTS OKLO IONQ MARA RIOT HUT'.split(' ')
async function bars(anchor,feed){
  const headers={'APCA-API-KEY-ID':Deno.env.get('ALPACA_API_KEY'),'APCA-API-SECRET-KEY':Deno.env.get('ALPACA_SECRET_KEY')}
  if(!headers['APCA-API-KEY-ID'] || !headers['APCA-API-SECRET-KEY']) throw Error('no bars feed')
  return cached(feed+':'+anchor,async()=>{
    const params=new URLSearchParams({symbols:symbols.join(','),timeframe:'1Day',adjustment:'split',feed,start:shift(anchor,-9),end:anchor+'T21:00:00Z',limit:'10000'})
    const days=new Map()
    for(let n=0;n<4;n++){
      const json=await request('https://data.alpaca.markets/v2/stocks/bars?'+params,headers)
      for(const [T,list] of Object.entries(json.bars||{})){
        if(!Array.isArray(list)) continue
        for(const bar of list){
          const date=bar.t?.slice(0,10)
          const row={T,c:bar.c,v:bar.v,vw:bar.vw}
          if(!date || date>anchor || !usable(row)) continue
          if(!days.has(date)) days.set(date,[])
          days.get(date).push(row)
        }
      }
      if(!json.next_page_token) return days
      params.set('page_token',json.next_page_token)
    }
    throw Error('partial bars')
  })
}
function choose(days,anchor){
  const date=[...days.keys()].filter(d=>d<=anchor && d>=shift(anchor,-7)).sort().pop()
  if(!date) throw Error('no completed session')
  return {date,rows:days.get(date)}
}
async function ranking(view,period,anchor,feed){
  const full=feed==='grouped'
  const days=full?null:await bars(anchor,feed)
  const latest=full?await grouped(anchor):choose(days,anchor)
  const info={view,asOf:latest.date,feed,coverage:latest.rows.length}
  const liquid=latest.rows.filter(r=>r.c>=1 && Number.isFinite(r.v) && r.v>0)
  if(view==='popular'){
    const rows=liquid.filter(r=>Number.isFinite(r.vw)&&r.vw>0)
      .map(r=>({symbol:r.T,price:r.c,volume:r.v,turnover:r.v*r.vw}))
      .sort((a,b)=>b.turnover-a.turnover).slice(0,50)
    if(!rows.length) throw Error('no turnover')
    return {...info,rows}
  }
  const base=baselineDate(latest.date,period)
  const prior=full?await grouped(base):choose(base>=shift(anchor,-3)?days:await bars(base,feed),base)
  const prices=new Map(prior.rows.map(r=>[r.T,r.c]))
  const ranked=liquid.filter(r=>(!full||r.v>=1000000)&&prices.has(r.T))
    .map(r=>({symbol:r.T,price:r.c,volume:r.v,change:(r.c/prices.get(r.T)-1)*100}))
    .filter(r=>Number.isFinite(r.change)).sort((a,b)=>b.change-a.change)
  if(!ranked.length) throw Error('no comparable closes')
  return {...info,period,baseline:prior.date,gainers:ranked.filter(r=>r.change>0).slice(0,30),losers:ranked.filter(r=>r.change<0).reverse().slice(0,30)}
}

Deno.serve(async req=>{
  const user=await createClientFromRequest(req).auth.me().catch(()=>null)
  if(!user) return Response.json({error:'请先登录'},{status:401})
  const {view='popular',period='day'}=await req.json().catch(()=>({})) || {}
  if(!['popular','movers'].includes(view)||!['day','week','month','ytd'].includes(period))
    return Response.json({error:'无效的排行条件'},{status:400})
  const anchor=completedDay(new Date())
  for(const feed of ['grouped','sip','iex']){
    try { return Response.json(await ranking(view,period,anchor,feed)) }
    catch(e){ console.warn('ranking_feed',feed,/^HTTP [0-9]{3}$/.test(e?.message)?e.message:'unavailable') }
  }
  return Response.json({error:'暂时无法获取收盘数据，请稍后重试。'},{status:503})
})
