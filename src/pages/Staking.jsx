import React,{useEffect,useRef,useState} from 'react'
import {User, Stake, SupportTicket} from '@/entities/all'
import {getMetalPrices} from '@/functions/getMetalPrices'
import {getCryptoPrices} from '@/functions/getCryptoPrices'
import {unstakeAndClaim} from '@/functions/unstakeAndClaim'
import {walletOperation} from '@/lib/walletOperation'
import {useLanguage} from '@/components/common/LanguageProvider'
import {stakeTotals} from '../../base44/shared/staking.js'
import StakeForm,{usd} from '@/components/staking/StakeForm'
import ActiveStakes from '@/components/staking/ActiveStakes'
import {RefreshCw} from 'lucide-react'
import '@/components/staking/staking.css'

export default function Staking(){
  const {copy:c,locale}=useLanguage()
  const [data,set]=useState(null),[busy,wait]=useState(true),[notice,tell]=useState('')
  const [now,tick]=useState(Date.now),lock=useRef(false),seq=useRef(0)
  const load=async()=>{
    const id=++seq.current
    wait(true)
    try{
      const user=await User.me()
      if(!user?.email)throw Error()
      const owner={user_email:user.email}
      const [rows,metal,crypto,tickets]=await Promise.all([
        Stake.filter({...owner,status:{$in:['active','processing_review','unstaked']}},'-created_date',500),getMetalPrices().catch(()=>null),getCryptoPrices({}).catch(()=>null),
        SupportTicket.filter({...owner,status:{$in:['Open','In Progress']}},'-created_date',500).catch(()=>[])
      ])
      if(rows.length===500){
        const open=await Stake.filter({...owner,status:{$in:['active','processing_review']}},'-created_date',500)
        if(open.length===500)throw Error()
        rows.splice(0,rows.length,...open,...rows.filter(r=>r.status==='unstaked'))
      }
      if(id!==seq.current)return
      const prices={usdt:1}
      const m=metal?.data
      if(m?.success&&!m.fallback&&m.metalSource==='spot')for(const k of ['gold','silver','platinum','palladium'])if(m.prices[k]>0)prices[k]=m.prices[k]
      for(const k of ['crypto_btc','crypto_eth'])if(crypto?.data?.prices?.[k]>0)prices[k]=crypto.data.prices[k]
      tick(Date.now())
      set({user,rows,prices,tickets:tickets.map(t=>t.subject?.split('Stake #')[1])})
    }catch{if(id===seq.current)set(null)}
    finally{if(id===seq.current)wait(false)}
  }
  useEffect(()=>{
    load()
    const timer=setInterval(()=>tick(Date.now()),10000)
    return ()=>{seq.current++;clearInterval(timer)}
  },[])
  const submit=async(mode,payload,summary)=>{
    // Stake and release are confirmed by the slider.
    if(lock.current||busy||(mode==='ticket'&&!window.confirm(summary)))return false
    lock.current=true
    wait(true)
    tell('')
    let ok=false
    try{
      if(mode==='ticket'){
        await SupportTicket.create({subject:'Stake #'+payload.stakeId,message:summary,category:'Billing',user_email:data.user.email,status:'Open'})
      }else if(mode==='stake')await walletOperation('stake',payload)
      else{
        const result=(await unstakeAndClaim(payload)).data
        if(!result?.success)throw Error(result?.error||'pending')
      }
      tell(c('已完成','Completed','Selesai','Hoàn tất','สำเร็จ')+' · '+summary)
      ok=true
    }catch(e){
      tell(({
        uncovered:c('该资产原有锁仓不足，已暂停新增质押。请先核对历史流水。','Existing locks are short. New stakes for this asset are paused pending review.','Saldo terkunci kurang. Staking baru ditunda.','Tạm dừng khoản mới do thiếu tài sản khóa.','ระงับการวางเพิ่มเนื่องจากยอดล็อกไม่พอ'),
        short:c('可用或锁仓余额不足，请核对。','Check free and locked balances.','Periksa saldo.','Kiểm tra số dư.','ตรวจสอบยอดคงเหลือ'),
        limit:c('本息达到 50 万美元，需人工核对，未解押。请申请人工核对。','Worth $500,000 or more. Not released. Request a review.','Nilai mencapai $500.000. Minta verifikasi.','Giá trị từ $500.000. Hãy yêu cầu kiểm tra.','มูลค่าถึง $500,000 โปรดขอตรวจสอบ'),
        review:c('流水未能自动匹配，未解押。请申请人工核对。','Records did not match. Not released. Request a review.','Catatan tidak cocok. Minta verifikasi.','Không khớp sổ. Hãy yêu cầu kiểm tra.','รายการไม่ตรงกัน โปรดขอตรวจสอบ'),
        quote:c('暂无有效报价，未提交。','Quote unavailable. Not submitted.','Harga tidak tersedia.','Không có giá.','ไม่มีราคา'),
        refresh:c('账户已变化，请重新核对。','Account changed. Check again.','Akun berubah.','Tài khoản đã đổi.','บัญชีมีการเปลี่ยนแปลง')
      })[e.message]||c('结果待核对，请查看记录，勿重复操作。','Check your records before retrying.','Periksa riwayat sebelum mencoba lagi.','Kiểm tra lịch sử trước khi thử lại.','ตรวจสอบประวัติก่อนลองอีกครั้ง'))
    }finally{await load();lock.current=false}
    return ok
  }
  const rows=data?.rows||[]
  const totals=stakeTotals(rows.filter(s=>s.status==='active'),data?.prices||{},now)
  return <div className="stake-page"><div className="st-wrap">
    <header className="st-hero">
      <div className="st-line"><h1>{c('质押中心','Staking','Staking','Staking','การวางสินทรัพย์')}</h1>
        <button disabled={busy} onClick={load} aria-label={c('刷新','Refresh','Muat ulang','Tải lại','รีเฟรช')}><RefreshCw size={18} className={busy?'animate-spin':''}/></button></div>
      <small>{c('质押本金估值','Staked value','Nilai staking','Giá trị gốc','มูลค่าที่วาง')} · USD</small>
      <div className="st-amount">{data?usd(totals.total,locale):'—'}</div>
      <div className="st-numbers">{[c('预估累计收益','Estimated rewards','Estimasi imbalan','Lãi dự kiến','ผลตอบแทนประมาณการ'),c('预计全年收益','Annual estimate','Estimasi tahunan','Ước tính năm','ประมาณการต่อปี')].map((s,i)=><div key={s}><small>{s}</small><b>{data?usd(i?totals.year:totals.accrued,locale):'—'}</b></div>)}</div>
      {!!totals.missing.length&&<p>{c('估值待核对','Valuation unavailable','Nilai belum tersedia','Chưa có định giá','รอประเมิน')} · {totals.missing.join(', ')}</p>}
    </header>
    {notice&&<div className="st-notice" role="status">{notice}</div>}
    {data?<div className="st-grid"><StakeForm {...data} busy={busy} submit={submit}/><ActiveStakes {...data} now={now} busy={busy} submit={submit}/></div>:
      <p>{busy?'…':c('暂时无法加载，请刷新。','Unable to load. Refresh.','Muat ulang.','Vui lòng tải lại.','โปรดรีเฟรช')}</p>}
  </div></div>
}