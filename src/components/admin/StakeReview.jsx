import React,{useState} from 'react'
import {Stake} from '@/entities/all'
import {walletOperation} from '@/lib/walletOperation'
import {useLanguage} from '@/components/common/LanguageProvider'

export default function StakeReview({email}){
  const {copy:c,locale}=useLanguage()
  const [rows,set]=useState(null),[busy,wait]=useState(false),[message,tell]=useState('')
  const [detail,show]=useState(null),[proof,edit]=useState('')
  const title=c('历史质押核对','Legacy staking review','Verifikasi staking lama','Kiểm tra khoản cũ','ตรวจสอบรายการเดิม')
  const run=async(row,verify=false)=>{
    if(busy)return
    if(verify&&!confirm([title,email,row.id,row.amount+' '+row.asset,proof].join('\n')))return
    wait(true);tell('');show(null)
    try{
      if(verify){
        await walletOperation('verifyStake',{stakeId:row.id,proof,version:detail.version,stakeVersion:detail.stakeVersion})
        tell(c('核验完成，未变更余额','Verified. Balances unchanged.','Terverifikasi. Saldo tetap.','Đã xác minh. Số dư không đổi.','ตรวจสอบแล้ว ยอดไม่เปลี่ยน'))
      }
      if(row&&!verify)show({...await walletOperation('inspectStake',{stakeId:row.id}),id:row.id})
      else set((await Stake.filter({user_email:email,status:'active'},'-created_date',500)).filter(s=>!s.ledger_verified))
    }catch{tell(c('无法确认，请复查原始流水与锁仓','Check the original ledger and locks.','Periksa catatan asal.','Kiểm tra sổ gốc.','ตรวจสอบบัญชีเดิม'))}
    finally{edit('');wait(false)}
  }
  return <div className="my-3 rounded-xl border bg-white p-3 text-sm break-words space-y-2">
    <button type="button" disabled={busy} className="font-bold text-teal-800 underline" onClick={()=>run()}>{title} ↻</button>
    {message&&<p role="status">{message}</p>}
    {rows?.length===0&&<p>{c('无待核对记录','No outstanding reviews','Tidak ada tinjauan','Không có yêu cầu','ไม่มีรายการ')}</p>}
    {rows?.map(s=><div key={s.id} className="border-t pt-2">
      <button disabled={busy} className="text-left text-teal-800" onClick={()=>run(s)}>
        {new Date(s.start_date).toLocaleDateString(locale)} · {s.amount} {s.asset} · {s.apr}% ↗<br/>ID · {s.id}
      </button>
      {detail?.id===s.id&&<div className="space-y-2 mt-2">
        <p>{c('锁仓 / 质押本金 / 借款抵押','Locked / stakes / collateral','Terkunci / staking / agunan','Khóa / gốc / thế chấp','ยอดล็อก / เงินต้น / หลักประกัน')}</p>
        <b>{detail.report.locked} / {detail.report.principal} / {detail.report.reserved} {s.asset}</b>
        <p>{c('已核验本金 / 未分配锁仓','Verified / unassigned','Terverifikasi / tersisa','Đã xác minh / còn lại','ตรวจสอบแล้ว / คงเหลือ')} · {detail.report.verified} / {detail.report.available} {s.asset}</p>
        {detail.report.canVerify?<>
          {!detail.report.covered&&<p className="text-amber-800">{c('仅本笔与剩余锁仓匹配，仍须核实原始凭证。','Only this amount matches. Verify the original evidence.','Jumlah cocok. Periksa bukti asli.','Kiểm tra chứng từ gốc.','ตรวจสอบหลักฐานเดิม')}</p>}
          <p>{c('请核实原始扣款、未兑付及锁仓归属。核验后客户可解押领取本息。','Verify debit, no prior payout and lock ownership before enabling release.','Verifikasi debit, kepemilikan dan belum dibayar.','Xác minh ghi nợ, chưa trả và quyền sở hữu.','ตรวจสอบการหักเงิน เจ้าของ และยังไม่จ่าย')}</p>
          <input className="border rounded w-full p-2" placeholder={c('原始凭证编号与核对依据','Evidence and ledger reference','Bukti dan referensi','Chứng từ','หลักฐาน')} value={proof} onChange={e=>edit(e.target.value)} maxLength={250}/>
          <button disabled={busy||proof.trim().length<8} className="rounded-lg bg-teal-800 p-2 text-white disabled:opacity-40" onClick={()=>run(s,true)}>{c('确认锁仓已核实','Confirm verified lock','Konfirmasi','Xác nhận','ยืนยัน')}</button>
        </>:<p className="text-red-800">{c('锁仓不足，不可通过','Insufficient lock','Saldo terkunci kurang','Không đủ','ไม่เพียงพอ')}</p>}
      </div>}
    </div>)}
  </div>
}
