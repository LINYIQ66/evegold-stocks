// Educational instruments only, settled in memory. No route into a live wallet.
export const samples=[
  ['SG01','SG','company','SGD','海峡物流','Strait Logistics',600,1000,10,5000,12,9850,9970,'仓储设备更新','Warehouse upgrades','经营现金流','Operating cash flow','无担保 · 客户集中','Unsecured · client concentration'],
  ['AE02','AE','property','USD','海湾商务园','Gulf Office Park',720,5000,2,2000,24,9610,9840,'办公楼改造','Office refurbishment','办公租金','Office rents','物业抵押假设 · 空置率','Assumed mortgage · vacancy'],
  ['HK03','HK','company','HKD','维港金属','Harbour Metals',540,10000,5,3500,6,9910,10020,'贵金属库存周转','Metals inventory','销售回款','Sales receipts','库存质押假设 · 价格波动','Assumed stock pledge · price volatility'],
  ['GB04','GB','property','GBP','北岸公寓','Northbank Residences',680,1000,5,4200,18,9720,9890,'住宅翻新','Housing renovation','住宅租金','Rental income','物业抵押假设 · 工程延期','Assumed mortgage · delays'],
  ['AU05','AU','company','AUD','南星能源','Southern Solar',620,1000,10,8000,36,9810,9930,'光伏项目建设','Solar construction','售电收入','Power revenues','无担保 · 建设成本','Unsecured · cost overruns'],
  ['DE06','DE','property','EUR','莱茵仓储','Rhine Storage',480,1000,5,3200,12,9910,10050,'物流仓库收购','Logistics acquisition','租金收入','Lease income','物业抵押假设 · 租户集中','Assumed mortgage · tenant concentration']
].map(([id,region,sector,currency,cn,en,bps,lot,min,units,months,bid,ask,useCN,useEN,repayCN,repayEN,riskCN,riskEN])=>({id,region,sector,currency,cn,en,bps,lot,min,units,months,bid,ask,useCN,useEN,repayCN,repayEN,riskCN,riskEN}))
export const emptyBook=()=>({records:[],holdings:{},period:0})
export function ticket(b,book,qty,side){
  const held=book.holdings[b.id]||0
  const remaining=b.months/3-book.period
  const price=side==='issue'?10000:side==='sell'?b.bid:b.ask
  const units=Number(qty)
  if(!['buy','sell','issue'].includes(side)||remaining<=0||(side==='issue'&&book.period!==0)||
    !Number.isSafeInteger(units)||units<(side==='issue'?b.min:1)||units>(side==='sell'?held:b.units-held))return null
  // Model trades on coupon dates just after payment, 30/360, zero accrued, no fees.
  const face=b.lot*units
  const cents=Math.round(face*price/100)
  const coupon=Math.round(face*b.bps/400)
  let lo=-.5,hi=1
  for(let i=0;i<48;i++){
    const mid=(lo+hi)/2
    const pv=Array.from({length:remaining},(_,j)=>(coupon+(j===remaining-1?face*100:0))/(1+mid)**(j+1)).reduce((x,y)=>x+y,0)
    if(pv>cents)lo=mid
    else hi=mid
  }
  return {id:b.id,period:book.period,side,units,price,face,cents:side==='sell'?cents:-cents,coupon,ytm:lo*400}
}
export function transact(book,b,qty,side){
  const t=ticket(b,book,qty,side)
  if(!t)return book
  const units=(book.holdings[b.id]||0)+(side==='sell'?-1:1)*t.units
  return {...book,holdings:{...book.holdings,[b.id]:units},records:[t,...book.records]}
}
export function advance(book){
  if(book.period>=12)return book
  const period=book.period+1,holdings={...book.holdings},records=[]
  for(const b of samples){
    const units=holdings[b.id]
    if(!units||period*3>b.months)continue
    const face=b.lot*units
    records.push({id:b.id,period,units,side:'coupon',cents:Math.round(face*b.bps/400)})
    if(period*3===b.months){
      holdings[b.id]=0
      records.push({id:b.id,period,units,side:'redeem',cents:face*100})
    }
  }
  return {holdings,period,records:[...records,...book.records]}
}
export function ledgerCsv(book){
  return ['SIMULATION,quarter,instrument,currency,event,units,amount',...book.records.map(t=>['DEMO',t.period,t.id,samples.find(b=>b.id===t.id).currency,t.side,t.units,(t.cents/100).toFixed(2)].join(','))].join('\r\n')
}
