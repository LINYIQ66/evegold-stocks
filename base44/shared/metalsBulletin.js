// Build both editions from the same dated facts. Never return upstream HTML, URLs or raw headlines.
export const day = 86400000
const iso = t => new Date(t).toISOString().slice(0, 10)
const fmt = (n, d=0) => n.toLocaleString('en-US', {minimumFractionDigits:d, maximumFractionDigits:d})
const signed = (n,d=0) => (n>0?'+':'') + fmt(n,d)
const stamp = t => new Date(t).toISOString()
const pair = (zh,en) => ({zh,en})
const article = (key, date, group, source, title, intro, note) => ({
  id:key+'-'+date.slice(0,10), date, group, source, title, intro, note
})
function valid(v) {
  if (!v) throw Error('Missing or invalid source data')
}
export function quote(row, symbol, now) {
  const t=Date.parse(row.updatedAt)
  valid(row.symbol===symbol && row.currency==='USD' && Number.isFinite(row.price) && row.price>0 &&
    t>now-4*day && t<=now+60000)
  return {price:row.price,time:t}
}

export function metals(gold,silver,previous) {
  valid(Math.abs(gold.time-silver.time)<300000)
  const date=stamp(Math.min(gold.time,silver.time))
  const g=gold.price, s=silver.price
  const ratio=g/s
  const start=previous?.date===date.slice(0,10)?previous:{date:date.slice(0,10),g,s,at:date}
  const elapsed=Date.parse(date)-Date.parse(start.at)
  valid(elapsed>=0)
  const spot=article('spot',date,'spot','Gold API',
    pair('黄金每盎司 '+fmt(g,2)+' 美元，白银 '+fmt(s,2)+' 美元',
      'Gold at US$'+fmt(g,2)+', silver at US$'+fmt(s,2)+' per troy ounce'),
    pair('每盎司黄金的价格相当于 '+fmt(ratio,2)+' 盎司白银。金银比以同一计价货币的两项现货参考价相除。',
      'One ounce of gold is priced at '+fmt(ratio,2)+' ounces of silver. This ratio divides the two spot indications in US dollars.'),
    pair('快讯采用两笔报价中较早的时间。参考价和实际买卖报价可能不同。',
      'The timestamp is the earlier of the two quotes. Indicative prices may differ from executable prices.'))
  const stories=[spot]
  if(elapsed>=15*60000){
    const a=(g/start.g-1)*100, b=(s/start.s-1)*100
    const time=start.at.slice(11,16)+' UTC'
    stories.push(article('session',date,'spot','Gold API · EVE',
      pair('盘中对比｜黄金 '+signed(a,2)+'%，白银 '+signed(b,2)+'%',
        'Intraday comparison · Gold '+signed(a,2)+'%, silver '+signed(b,2)+'%'),
      pair('与 '+time+' 的本站观测值相比，黄金从 '+fmt(start.g,2)+' 美元变为 '+fmt(g,2)+' 美元，白银从 '+fmt(start.s,2)+' 美元变为 '+fmt(s,2)+' 美元。',
        'Since '+time+', gold moved from US$'+fmt(start.g,2)+' to US$'+fmt(g,2)+' and silver from US$'+fmt(start.s,2)+' to US$'+fmt(s,2)+' per troy ounce.'),
      pair('基准为本站当日首笔有效观测值（按 UTC 日期），不代表交易所开盘或前收盘。',
        'Changes use the first valid EVE observation of this UTC day, not an exchange opening price or previous close.')))
  }
  return {stories,start,quotes:{gold,silver}}
}

export function positions(data) {
  return ['GOLD','SILVER'].map((name,i)=>{
    const zh=i?'白银':'黄金',en=i?'Silver':'Gold'
    const rows=data.filter(r=>r.market_and_exchange_names===name+' - COMMODITY EXCHANGE INC.')
    const [a,b]=rows
    valid(a&&b && a.report_date_as_yyyy_mm_dd>b.report_date_as_yyyy_mm_dd)
    const net=r=>{
      const l=r.m_money_positions_long_all, s=r.m_money_positions_short_all
      valid(/^\d+$/.test(l)&&/^\d+$/.test(s))
      return Number(l)-Number(s)
    }
    const n=net(a), delta=n-net(b)
    return article(name.toLowerCase(),a.report_date_as_yyyy_mm_dd.slice(0,10),i?'silver':'gold','CFTC · COMEX',
      pair(zh+'期货｜管理基金净头寸 '+signed(n)+' 手',en+' futures · managed money net position '+signed(n)+' contracts'),
      pair('管理基金持有多头 '+fmt(+a.m_money_positions_long_all)+' 手、空头 '+fmt(+a.m_money_positions_short_all)+' 手。对比 '+b.report_date_as_yyyy_mm_dd.slice(0,10)+'，净头寸变化 '+signed(delta)+' 手。',
        'Money managers held '+fmt(+a.m_money_positions_long_all)+' long and '+fmt(+a.m_money_positions_short_all)+' short contracts. Net change since '+b.report_date_as_yyyy_mm_dd.slice(0,10)+': '+signed(delta)+' contracts.'),
      pair('数据截至报告日，仅含期货。净头寸为多头减空头，负数表示净空头。','As of the reporting date. Futures only. A negative difference between longs and shorts indicates a net short position.'))
  })
}

export function yields(xml) {
  const rows=Array.from(xml.matchAll(/<m:properties>([\s\S]*?)<\/m:properties>/g),m=>{
    const get=key=>m[1].match(new RegExp('<d:'+key+'[^>]*>([^<]+)<'))?.[1]
    return {date:get('NEW_DATE')?.slice(0,10), ten:Number(get('TC_10YEAR')),five:Number(get('TC_5YEAR'))}
  }).filter(r=>r.date&&Number.isFinite(r.ten)&&Number.isFinite(r.five)).sort((a,b)=>b.date.localeCompare(a.date))
  const [a,b]=rows
  valid(a&&b&&a.date>b.date)
  const change=signed(Math.round((a.ten-b.ten)*100))
  return [article('real-yield',a.date,'macro','U.S. Treasury',
    pair('美国十年期国债实际收益率报 '+fmt(a.ten,2)+'%', 'US 10-year real Treasury yield at '+fmt(a.ten,2)+'%'),
    pair('与 '+b.date+' 相比，十年期实际收益率变化 '+change+' 个基点。同期五年期实际收益率报 '+fmt(a.five,2)+'%。',
      'The 10-year real yield changed by '+change+' basis points from '+b.date+'. The five-year real yield stood at '+fmt(a.five,2)+'%.'),
    pair('金银本身不付息，实际收益率可用于比较持有贵金属的机会成本。一个基点为 0.01 个百分点。',
      'Bullion pays no interest. Real yields provide a benchmark for its opportunity cost. One basis point is 0.01 percentage point.'))]
}

export function inflation(xml) {
  const item=xml.split('</item>')[0]
  const month=item.match(/"1-month percent change, seasonally adjusted"[^>]*>([+-]?[\d.]+)%\s+in ([A-Za-z]+) (\d{4})/)
  const year=item.match(/"12-month percent change, not seasonally adjusted"[^>]*>([+-]?[\d.]+)%/)
  const t=Date.parse(item.match(/<pubDate>([^<]+)/)?.[1])
  valid(month&&year&&Number.isFinite(+month[1])&&Number.isFinite(+year[1])&&Number.isFinite(t))
  const m=new Date(month[2]+' 1, '+month[3]+' 00:00 GMT').getUTCMonth()+1
  valid(m && new Date(t).getUTCFullYear()-Number(month[3])<=1)
  return [article('cpi',stamp(t),'macro','U.S. BLS',
    pair('美国 '+m+' 月 CPI 同比 '+year[1]+'%', 'US CPI · '+year[1]+'% year over year in '+month[2]+' '+month[3]),
    pair(month[3]+' 年 '+m+' 月，全美城市居民消费价格指数经季调环比 '+month[1]+'%。同比数据未经季节调整。',
      'The all-items index for urban consumers changed '+month[1]+'% on a seasonally adjusted monthly basis. The annual figure is unadjusted.'),
    pair('通胀是观察实际利率的背景指标。时间为美国劳工统计局数据源的更新时间。',
      'Inflation gives context to real interest rates. The time shown is the BLS feed update.'))]
}

// Parse the decision sentence only. Omit the rate if the statement uses unfamiliar wording.
export function rateDecision(html) {
  const sentence=html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ')
  const match=sentence.match(/decided to (raise|lower|maintain|keep) the target range for the federal funds rate (?:by [\d/.-]+ percentage points? )?(?:at|to) ([\d/.-]+) to ([\d/.-]+) percent/i)
  if(!match)return null
  const rate=s=>{
    if(/^\d+(\.\d+)?$/.test(s))return Number(s)
    const parts=s.match(/^(?:(\d+)-)?(\d+)\/(\d+)$/)
    return parts?Number(parts[1]||0)+Number(parts[2])/Number(parts[3]):NaN
  }
  const lo=rate(match[2]), hi=rate(match[3])
  if(!(lo>=0&&hi>lo&&hi-lo<=1&&hi<=30))return null
  const verb=match[1].toLowerCase()
  const range=fmt(lo,2)+'%–'+fmt(hi,2)+'%'
  return pair('美联储'+(verb==='raise'?'上调':verb==='lower'?'下调':'维持')+'联邦基金利率目标区间'+(verb==='maintain'||verb==='keep'?'在':'至')+range,
    'Fed '+(verb==='raise'?'raises':verb==='lower'?'lowers':'holds')+' federal funds target range '+(verb==='raise'||verb==='lower'?'to ':'at ')+range)
}

async function fedNews(text){
  const xml=await text('https://www.federalreserve.gov/feeds/press_monetary.xml')
  const stories=policy(xml)
  const story=stories.find(s=>s.id.startsWith('statement-'))
  if(story){
    const date=story.date.slice(0,10).replaceAll('-','')
    const url=xml.match(new RegExp('https://www\\.federalreserve\\.gov/newsevents/pressreleases/monetary'+date+'[a-z]\\.htm'))?.[0]
    if(url){
      const title=await text(url).then(rateDecision).catch(()=>null)
      if(title)story.title=title
    }
  }
  return {stories}
}

export function policy(xml) {
  const items=xml.split('<item>').slice(1)
  const stories=[]
  for(const item of items){
    const kind=/issues FOMC statement/i.test(item)?'statement':/Minutes of the Federal Open Market Committee/i.test(item)?'minutes':null
    if(!kind||stories.some(x=>x.id.startsWith(kind)))continue
    const date=stamp(item.match(/<pubDate>(?:<!\[CDATA\[)?([^<\]]+)/)?.[1])
    const decision=kind==='statement'
    stories.push(article(kind,date,'macro','Federal Reserve',
      decision?pair('美联储公布议息声明','Federal Reserve releases policy statement'):pair('美联储发布议息会议纪要','Federal Reserve publishes meeting minutes'),
      decision?pair('联邦公开市场委员会已公布本次货币政策决定。声明反映委员会对就业、物价和政策方向的判断。','The FOMC has released its monetary policy decision, including its assessment of employment, prices and the policy outlook.'):pair('联邦公开市场委员会公布上次会议讨论记录。纪要披露委员对经济和政策风险的不同看法，不是新的利率决定。','The FOMC has published its account of the preceding meeting. The minutes describe the discussion of risks and are not a new rate decision.'),
      pair('美元利率影响持有无息金银的机会成本。可结合实际收益率数据阅读。','Dollar interest rates affect the opportunity cost of holding bullion. Compare the real-yield bulletin for additional context.')))
  }
  valid(stories.length)
  return stories
}

export function reserves(strings,sheet,published) {
  const labels=Array.from(strings.matchAll(/<si>([\s\S]*?)<\/si>/g),m=>m[1].replace(/<[^>]*>/g,'').trim())
  const months={}, amounts=[]
  for(const [,col,attrs,raw] of sheet.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)>\s*<v>([^<]+)<\/v>/g)){
    const text=/t="s"/.test(attrs)?labels[Number(raw)]:raw
    if(/^20\d\d\.\d\d$/.test(text))months[col]=text
    const gold=text?.match(/^([0-9.]+)\s*万盎司$/)
    if(gold&&months[col]&&Number(gold[1])>0)amounts.push({month:months[col],oz:Number(gold[1])*10000})
  }
  const a=amounts.at(-1),b=amounts.at(-2)
  valid(a&&a.month.replace('.','-')<=published.slice(0,7))
  const compare=b&&a.month>b.month
  return [article('reserves',published,'gold','国家外汇管理局 · SAFE',
    pair('中国 '+a.month+' 黄金储备 '+fmt(a.oz/10000)+' 万盎司','China reports '+fmt(a.oz)+' oz of gold reserves · '+a.month),
    pair('中国官方储备资产表显示，黄金储备为 '+fmt(a.oz)+' 盎司。'+(compare?'较 '+b.month+' 变化 '+signed(a.oz-b.oz)+' 盎司。':''),
      'China’s official reserve assets include '+fmt(a.oz)+' troy ounces of gold.'+(compare?' The change from '+b.month+' was '+signed(a.oz-b.oz)+' ounces.':'')),
    pair('这里比较实物数量，金价变动也会影响以美元计的储备市值。日期为数据文件发布日。',
      'This measure tracks physical quantity. Dollar valuations also reflect changes in gold prices. The date is the release file date.'))]
}

export function fx(xml) {
  const [a,b]=Array.from(xml.matchAll(/<Cube time=['"](\d{4}-\d\d-\d\d)['"]>([\s\S]*?)<\/Cube>/g),m=>{
    const rate=k=>Number(m[2].match(new RegExp('currency=[\'"]'+k+'[\'"] rate=[\'"]([0-9.]+)'))?.[1])
    return {date:m[1],value:rate('SGD')/rate('USD')}
  })
  valid(a&&b&&a.date>b.date&&[a,b].every(r=>Number.isFinite(r.value)&&r.value>0))
  const pct=signed(100*(a.value/b.value-1),3)
  return [article('usd-sgd',a.date,'macro','ECB',
    pair('美元兑新元参考汇率 '+fmt(a.value,4)+'，变化 '+pct+'%','USD/SGD reference rate at '+fmt(a.value,4)+' · '+pct+'%'),
    pair('根据欧洲央行欧元参考汇率交叉折算，1 美元约合 '+fmt(a.value,4)+' 新元。'+b.date+' 的参考值为 '+fmt(b.value,4)+'。',
      'ECB euro reference rates imply S$'+fmt(a.value,4)+' per US dollar, compared with S$'+fmt(b.value,4)+' on '+b.date+'.'),
    pair('美元计价的金银即使价格不变，折算成新元的金额也可能随汇率变动。仅供参考。',
      'Even at an unchanged dollar price, the cost of bullion in Singapore dollars can move with the exchange rate. Indicative only.'))]
}

const ttl=story=>story.group==='spot'?4:story.id.startsWith('reserves-')?45:story.group==='macro'&&
  story.id.startsWith('cpi-')?35:15
export function visible(story,now) {
  const age=now-Date.parse(story.date)
  return age>=-60000 && age<=ttl(story)*day
}

export function sources(get,unzip,now) {
  const text=async url=>(await get(url)).text()
  const json=async url=>(await get(url)).json()
  const safe='https://www.safe.gov.cn'
  const ym=iso(now).slice(0,7).replace('-','')
  const treasury=async month=>text('https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_real_yield_curve&field_tdr_date_value_month='+month)
  return {
    spot:async old=>{
      const gold=quote(await json('https://api.gold-api.com/price/XAU'),'XAU',Date.now())
      await new Promise(resolve=>setTimeout(resolve,1050))
      const silver=quote(await json('https://api.gold-api.com/price/XAG'),'XAG',Date.now())
      valid(!old?.quotes || gold.time>=old.quotes.gold.time && silver.time>=old.quotes.silver.time)
      return metals(gold,silver,old?.start)
    },
    cot:async()=>({stories:positions(await json('https://publicreporting.cftc.gov/resource/72hh-3qpy.json?$where=cftc_contract_market_code%20in(%27088691%27,%27084691%27)&$order=report_date_as_yyyy_mm_dd%20DESC&$limit=8'))}),
    rates:async()=>{
      let xml=await treasury(ym)
      if(xml.split('<m:properties>').length<3){
        const prev=new Date(iso(now).slice(0,7)+'-01T00:00:00Z').getTime()-day
        xml+=await treasury(iso(prev).slice(0,7).replace('-',''))
      }
      return {stories:yields(xml)}
    },
    sgd:async()=>({stories:fx(await text('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml'))}),
    fed:()=>fedNews(text),
    cpi:async()=>({stories:inflation(await text('https://www.bls.gov/feed/cpi_latest.rss'))}),
    safe:async()=>{
      const index=await text(safe+'/safe/whcb/index.html')
      const url=index.match(/href="(\/safe\/\d{4}\/\d{4}\/\d+\.html)"[^>]*>官方储备资产（\d{4}年）/i)?.[1]
      valid(url)
      const file=(await text(safe+url)).match(/href="(\/safe\/file\/file\/(\d{4})(\d\d)(\d\d)\/[a-f0-9]+\.xlsx)"/i)
      valid(file)
      const bytes=new Uint8Array(await (await get(safe+file[1])).arrayBuffer())
      valid(bytes.length<1000000)
      const files=unzip(bytes,{filter:f=>['xl/sharedStrings.xml','xl/worksheets/sheet1.xml'].includes(f.name)&&f.originalSize<2000000})
      const decode=k=>new TextDecoder().decode(files['xl/'+k+'.xml'])
      return {stories:reserves(decode('sharedStrings'),decode('worksheets/sheet1'),file.slice(2).join('-'))}
    }
  }
}

export const interval=120000
export async function refresh(old,providers,now) {
  const results=await Promise.all(Object.entries(providers).map(async ([key,load])=>{
    const prior=old?.feeds?.[key]
    if(prior && now-prior.tried<(key==='spot'?interval:prior.failed?300000:900000))return [key,prior]
    try{
      const result=await load(prior)
      valid(result.stories.some(s=>visible(s,now)))
      return [key,{...result,tried:now,failed:false}]
    }catch{
      return [key,{...prior,tried:now,failed:true}]
    }
  }))
  const feeds=Object.fromEntries(results)
  const latest=results.flatMap(([,r])=>r.stories||[]).filter(s=>visible(s,now))
  const ids=new Set(latest.map(s=>s.id))
  const archive=[...(old?.latest||[]),...(old?.archive||[])].filter(s=>!ids.has(s.id)&&now-Date.parse(s.date)<30*day).slice(0,60)
  return {at:now,feeds,latest:latest.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)),archive}
}

export function publicFeed(state,now) {
  const items=state.latest.filter(s=>visible(s,now))
  const spot=state.feeds.spot
  return {
    checked:state.at,items,archive:state.archive.filter(s=>now-Date.parse(s.date)<30*day),
    quotes:items.some(s=>s.id.startsWith('spot-'))?spot?.quotes:null,
    delayed:!!spot?.failed, unavailable:Object.values(state.feeds).filter(r=>r.failed).length
  }
}
