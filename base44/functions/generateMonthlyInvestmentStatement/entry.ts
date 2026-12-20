import {outstanding} from '../../shared/credit.js'
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'
import { jsPDF } from 'npm:jspdf@4.2.1'
import { activity, creditLabel, cashBalance, cashText, daySG, period, positions, stamp, summarize } from '../../shared/statement.js'

async function collect(entity,query,sort='created_date') {
  const rows=[]
  for(let skip=0;skip<50000;){
    const page=await entity.filter(query,sort,500,skip)
    if(!page.length)return rows
    rows.push(...page)
    skip+=page.length
    if(page.length<500)return rows
  }
  throw Error('请缩短查询期间，当前区间记录过多')
}
function render(report) {
  const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'})
  const {summary,rows,requests,holdings}=report
  const num=n=>Number.isFinite(n)?cashText(n):'-'
  const units=(n,key)=>cashBalance(key)?num(n):Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:10}):'-'
  let y=0
  function header(){
    doc.setFillColor(12,37,53).rect(0,0,297,27,'F')
    doc.setTextColor(241,207,136).setFontSize(15).text('EVE FINANCE    /    ACCOUNT ACTIVITY',12,12)
    doc.setFontSize(9).setTextColor(255).text(report.start+'    -    '+report.end+'     |    SGT    |    '+report.ref,12,21)
    doc.text('Generated '+stamp(report.generated)+' SGT',285,12,{align:'right'})
    doc.setTextColor(24,47,63)
    y=36
  }
  function line(str,bold=false){
    const text=String(str).replace(/[^\x20-\x7e]/g,'?')
    doc.setFont('courier',bold?'bold':'normal').setFontSize(bold?10:8)
    for(const part of doc.splitTextToSize(text,270)){
      if(y>192){doc.addPage();header();doc.setFontSize(bold?10:8)}
      doc.text(part,12,y)
      y+=bold?7:5
    }
  }
  header()
  line('Account: '+report.email+'     |     Records: '+rows.length+'     |     Review flags: '+summary.exceptions,true)
  line('Completed trades: '+summary.trades+'   Buy amount USD: '+num(summary.buys)+'   Sale gross USD: '+num(summary.sells)+'   Recorded fees USD: '+num(summary.fees))
  line('01    CASH MOVEMENTS  /  completed only, by original currency',true)
  for(const f of summary.funds)line([f.currency,'IN '+num(f.inbound),'OUT '+num(f.outbound),'NET '+num(f.inbound-f.outbound)].join('     '))
  if(!summary.funds.length)line('No classified movements.')
  line('02    ACTIVITY  /  timestamp, type, pair, quantity, rate, amount, fee USD, state, ID',true)
  for(const r of rows) {
    line([stamp(r.posted),report.admin?r.side:creditLabel(r)||r.side,r.funding?r.asset:[r.from,r.to].filter(Boolean).join(' > ')||r.asset,units(r.units,r.asset),num(r.price),
      num(r.amount)+' '+r.currency,num(r.fee),r.status,r.id,r.flags.length?'REVIEW':''].join(' | '))
    if(r.reference||r.source!=null)line('    Ref '+r.reference+'   From '+units(r.source,r.from)+'   To '+units(r.target,r.to))
  }
  line('03    FUND REQUESTS  /  not added to cash movements',true)
  for(const r of requests)line([stamp(r.created_date),r.request_type,r.asset,num(r.amount),r.method,r.status,r.id].join(' | '))
  line('04    CURRENT POSITIONS  /  as of generation, NOT historical closing balances',true)
  line('Symbol   |   Available   |   Frozen   |   Locked   |   Total')
  for(const p of holdings)line([p.symbol,units(p.free,p.symbol),units(p.frozen,p.symbol),units(p.locked,p.symbol),units(p.total,p.symbol)].join('   |   '))
  line('05    CURRENT BORROWINGS  /  at generation, original currencies',true)
  if(!report.debts)line('Unavailable - verify loans separately.')
  else if(!report.debts.length)line('No open loans.')
  else {
    line('Collateral | Currency | Principal | Interest | Due | State | Loan ID')
    for(const d of report.debts)line([d.collateral,d.currency,num(d.principal),num(d.interest),num(d.due),d.status,d.id,d.legacy?'REVIEW':''].join(' | '))
  }
  line('Recorded fees are shown separately; do not deduct twice. A dash means unavailable. REVIEW indicates missing or unconfirmed details.')
  line('Legacy non-USD funding amounts require currency confirmation. Excludes unrecorded spreads. Not a tax statement or an independent audit.')
  line('Report discrepancies with the transaction ID through Account > Support.')
  const count=doc.getNumberOfPages()
  for(let i=1;i<=count;i++){
    doc.setPage(i)
    doc.setFont('helvetica','normal').setFontSize(8).text('CONFIDENTIAL     /     EVE FINANCE     /     '+report.ref+'      '+i+' / '+count,12,203)
  }
  return doc.output('datauristring').split(',')[1]
}

export default async function(req){
  try{
    const client=createClientFromRequest(req)
    const actor=await client.auth.me()
    if(!actor?.email)return Response.json({error:'Unauthorized'},{status:401})
    const input=await req.json()
    const email=input.userEmail ?? actor.email
    const admin=actor.role==='admin'
    if(typeof email!=='string'||!email.trim()||(!admin && email!==actor.email))return Response.json({error:'Forbidden'},{status:403})
    let {start,end}=input
    if(input.month){
      if(typeof input.month!=='string'||!/^20\d\d-(0[1-9]|1[0-2])$/.test(input.month))return Response.json({error:'月份格式错误'},{status:400})
      start=input.month+'-01'
      end=new Date(Date.UTC(+start.slice(0,4),+start.slice(5,7),0)).toISOString().slice(0,10)
    }
    let range
    try{range=period(start,end)}catch(e){return Response.json({error:"日期范围无效，请选择一年以内的期间"},{status:400})}
    const generated=new Date().toISOString()
    if(start>daySG(generated))return Response.json({error:'不能查询未来期间'},{status:400})
    const db=client.asServiceRole.entities
    const [account]=await db.User.filter({email})
    if(!account||account.email!==email)return Response.json({error:'Account unavailable'},{status:404})
    const ref='EV-'+crypto.randomUUID().slice(0,12).toUpperCase()
    const owner={user_email:email}
    const select={$or:[owner,{created_by_id:account.id},{created_by:email}]}
    const [debts,created,updated,funds,logs]=await Promise.all([
      outstanding(db,account,Date.parse(generated)).catch(()=>null),
      collect(db.Transaction,{...select,created_date:range}),
      collect(db.Transaction,{...select,transaction_type:'swap',updated_date:range},'updated_date'),
      collect(db.FundRequest,{...owner,created_date:range}),
      admin?collect(db.AuditLog,{target_user_email:email,created_date:range}):[]
    ])
    const rows=[...new Map([...created,...updated].map(t=>[t.id,t])).values()]
      .filter(t=>t.user_email?t.user_email===email:t.created_by_id===account.id||t.created_by===email)
      .map(activity).filter(r=>Date.parse(r.posted)>=Date.parse(range.$gte)&&Date.parse(r.posted)<Date.parse(range.$lt))
      .sort((a,b)=>Date.parse(a.posted)-Date.parse(b.posted)||a.id.localeCompare(b.id))
    const requests=funds.filter(f=>f.user_email===email).map(({id,request_type,amount,asset,status,created_date,method})=>
      ({id,request_type,amount,asset,status,created_date,method,review:''}))
    const byReference=new Map()
    for(const row of rows){
      if(!row.funding || row.status!=='completed' || !row.reference) continue
      const group=byReference.get(row.reference)||[]
      group.push(row)
      byReference.set(row.reference,group)
    }
    for(const list of byReference.values()) if(list.length>1) for(const row of list)row.flags.push('同申请多笔入账')
    for(const request of requests){
      const attached=byReference.get(request.id)||[]
      request.review=request.status!=='approved'?'—':!attached.length?'期内未关联':attached.length>1?'多笔关联':
        attached[0].side===request.request_type && attached[0].currency===String(request.asset).toUpperCase() &&
        attached[0].amount===request.amount?'一致':'金额或资产待核'
      if(request.review==='金额或资产待核')attached[0].flags.push(request.review)
    }
    const audit=logs.filter(l=>l.target_user_email===email).map(({id,admin_email,action,created_date})=>({id,admin_email,action,created_date}))
    const report={debts,email,start,end,generated,ref,rows,summary:summarize(rows),holdings:positions(account),requests,audit,admin}
    const pdf=input.format!=='json'
    const result=pdf?{filename:'EVE-'+start+'-'+end+'.pdf',pdfBase64:render(report)}:report
    await db.AuditLog.create({admin_email:actor.email,target_user_email:email,
      action:pdf?'statement_pdf':'statement_view',details:[ref,start,end,rows.length].join(' ')})
    return Response.json(result,{headers:{'Cache-Control':'private, no-store'}})
  }catch(e){
    console.error('statement',e.message)
    return Response.json({error:'账单生成失败，请缩短期间或联系管理员。未返回不完整数据。'},{status:500})
  }
}
