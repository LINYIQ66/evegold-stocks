import React,{useEffect,useState} from 'react'
import {walletOperation} from '@/lib/walletOperation'
import {earned,stakeKey} from '../../../base44/shared/staking.js'
import {useLanguage} from '@/components/common/LanguageProvider'
import {AssetBadge,unit,usd} from './StakeForm'
import {Clock3,ShieldCheck} from 'lucide-react'

let queue=Promise.resolve()
function LockCheck({id,asset,children}){
  const {copy:c,locale}=useLanguage()
  const [report,set]=useState(null)
  const inspect=async()=>{
    set({loading:true})
    // One at a time, so an account with many stakes does not hit request limits.
    const check=queue.catch(()=>{}).then(()=>walletOperation('inspectStake',{stakeId:id}))
    queue=check
    try{set((await check).report)}
    catch{set({failed:true})}
  }
  // Match the original records on arrival, so an eligible stake can be released straight away.
  useEffect(()=>{inspect()},[id])
  if(report?.canRelease)return children
  return <>
    <button className="mr-2" disabled={report?.loading} onClick={inspect}>{c('检查锁仓','Check lock','Cek saldo terkunci','Kiểm tra khóa','ตรวจสอบยอดล็อก')}</button>
    {report&&!report.loading&&<div role="status" className="my-2 text-xs leading-5">{report.failed?
      c('需人工核对流水','Manual review needed','Perlu verifikasi','Cần kiểm tra','ต้องตรวจสอบ'):
      <>{c('该资产锁仓 / 质押本金 / 借款抵押','Locked / stakes / collateral','Terkunci / staking / agunan','Khóa / gốc / thế chấp','ยอดล็อก / เงินต้น / หลักประกัน')} · {asset}<br/>
      {[report.locked,report.principal,report.reserved].map(n=>unit(n,locale)).join(' / ')}<br/>
      {!report.covered&&<p>{c('该资产总缺口','Total shortfall','Kekurangan','Thiếu','ขาด')} · {unit(report.principal+report.reserved-report.locked,locale)} {asset}</p>}
      {report.canRelease?children:report.canVerify?c('本笔锁仓数量匹配，待核验原始凭证','Sufficient lock. Evidence required.','Cukup. Perlu bukti.','Đủ. Cần chứng từ.','เพียงพอ รอหลักฐาน'):c('本笔暂无可匹配的锁仓，请核对流水','Insufficient lock. Check records.','Saldo terkunci kurang.','Không đủ.','ไม่เพียงพอ')}</>}
    </div>}
  </>
}
export default function ActiveStakes({rows,now,prices,busy,submit,tickets}){
  const {copy:c,locale}=useLanguage()
  const [past,history]=useState(false)
  const current=rows.filter(s=>s.status!=='unstaked')
  const list=past?rows.filter(s=>s.status==='unstaked'):current
  const date=s=>new Date(s).toLocaleDateString(locale,{year:'numeric',month:'short',day:'numeric',timeZone:'Asia/Singapore'})
  return <div className="st-list">
    <div className="st-tabs">{[c('当前质押','Positions','Posisi','Đang giữ','รายการปัจจุบัน'),c('解押记录','History','Riwayat','Lịch sử','ประวัติ')].map((name,i)=>
      <button key={name} onClick={()=>history(!!i)} aria-pressed={past===!!i}>{name} · {i?rows.length-current.length:current.length}</button>)}</div>
    {!list.length&&<section className="st-panel">{c('暂无记录','No records','Belum ada data','Chưa có dữ liệu','ยังไม่มีรายการ')}</section>}
    {list.map(s=>{
      const price=prices[stakeKey(s.asset)]
      const pending=s.status==='processing_review'
      const verified=s.ledger_verified===true
      const reward=past?s.reward_paid:earned(s,now)
      const elapsed=Math.max(0,Math.floor(((past?Date.parse(s.end_date):now)-Date.parse(s.start_date))/3600000))
      const release=c('解押并领取','Release & claim','Tarik dan klaim','Rút và nhận lãi','ถอนและรับผลตอบแทน')
      const requested=tickets.includes(s.id)
      const request=c('申请人工核对','Request review','Minta verifikasi','Yêu cầu kiểm tra','ขอตรวจสอบ')
      return <section className="st-panel" key={s.id}>
        <div className="st-line"><strong><AssetBadge asset={s.asset}/>{s.asset}</strong><b>{s.apr}% APR</b></div>
        <div className="st-numbers">{[s.amount,reward].map((v,i)=><div key={i}>
          <small>{i?(past?c('已领取','Paid','Dibayar','Đã nhận','รับแล้ว'):c('预估累计收益','Estimated rewards','Estimasi imbalan','Lãi dự kiến','ผลตอบแทนประมาณการ')):c('本金','Principal','Pokok','Gốc','เงินต้น')}</small>
          <b>{unit(v,locale)} {s.asset}</b>
          {!past&&<small>≈ {usd(Number.isFinite(v)?v*price:null,locale)}</small>}
        </div>)}</div>
        <div className="st-line"><span><Clock3 size={14}/> {date(s.start_date)}</span>
        {Number.isFinite(elapsed)&&<span>{Math.floor(elapsed/24)} {c('天','d','hari','ngày','วัน')} {elapsed%24} {c('小时','h','jam','giờ','ชม.')}</span>}</div>
        <p className="st-id">ID · {s.id}</p>
        {past?s.end_date&&<p>{date(s.end_date)}</p>:pending?<p role="status">{c('处理中，请核对流水，勿重复提交。','Pending. Check activity before retrying.','Diproses. Periksa riwayat.','Đang xử lý. Kiểm tra lịch sử.','กำลังดำเนินการ โปรดตรวจสอบประวัติ')}</p>:
        verified?<button className="st-release" disabled={busy||!price||reward===null}
          onClick={()=>submit('claim',{stakeId:s.id},release+' · '+unit(s.amount,locale)+' + ≈ '+unit(reward,locale)+' '+s.asset)}>
          <ShieldCheck size={16}/>{price?release:c('等待报价','Awaiting quote','Menunggu harga','Chờ giá','รอราคา')}</button>:
        <div className="st-warning"><p>{c('历史质押自动核对，原起息日保留。50 万美元以下且流水与锁仓相符，可直接解押。','Matched automatically, original start date kept. Under $500,000 with matching records, release directly.','Dicocokkan otomatis. Di bawah $500.000 dan cocok, bisa langsung ditarik.','Tự động đối chiếu. Dưới $500.000 và khớp sổ, có thể rút ngay.','ตรวจสอบอัตโนมัติ ต่ำกว่า $500,000 และข้อมูลตรงกัน ถอนได้ทันที')}</p>
          <LockCheck id={s.id} asset={s.asset}>
            <button className="st-release" disabled={busy||!price||reward===null}
              onClick={()=>submit('claim',{stakeId:s.id,confirmLegacy:true},release+' · '+unit(s.amount,locale)+' + ≈ '+unit(reward,locale)+' '+s.asset)}>
              {price?release:c('等待报价','Awaiting quote','Menunggu harga','Chờ giá','รอราคา')}
            </button>
          </LockCheck>
          <button disabled={busy||requested} onClick={()=>submit('ticket',{stakeId:s.id},request+' · '+s.id)}>
          {requested?c('已提交核对','Review requested','Diajukan','Đã gửi','ส่งแล้ว'):request}</button>
        </div>}
      </section>
    })}
  </div>
}