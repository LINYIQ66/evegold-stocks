import React,{useState,useRef} from 'react'
import { Factory, Landmark, Warehouse, Boxes, Building2, SunMedium, Ship, Hotel, CirclePlay, ChevronRight, FileCheck2, X, ArrowUpRight, Check } from 'lucide-react'
import { cashPlan, profileFor, cycles, designs } from '../../../base44/shared/projectTerms'
import { usePM } from './PrivateMarkets'
import './studio.css'

const palette=[
  ['working',Landmark,'营运周转','Working capital','列出周转缺口、账龄与回款月份','Map working capital gaps and the collections calendar','账龄表与回款计划','Aging and collections schedules'],
  ['trade',Ship,'贸易订单','Trade finance','按采购、发货、收款节点说明资金用途','Map supplier payments, shipments and receipts','采购合同与订单','Contracts and purchase orders'],
  ['equipment',Factory,'设备升级','Equipment','拆分购置、安装及投产预算','Split acquisition, installation and startup costs','设备报价与产能预测','Quotes and capacity forecasts'],
  ['energy',SunMedium,'清洁能源','Clean energy','说明发电量假设、售电合同及运维成本','Explain projected output, contracts and O&M costs','购电合同与发电数据','Power contracts and output data'],
  ['office',Building2,'商业办公','Office','列明出租率、剩余租期及租户集中度','Explain occupancy, lease expiries and concentration','租户表与租赁合同','Rent roll and lease contracts'],
  ['logistics',Warehouse,'物流仓储','Logistics','列明仓储面积、使用率与主要客户','Provide floor area, utilization and key tenants','仓储租约与利用率','Leases and utilization'],
  ['hospitality',Hotel,'酒店运营','Hospitality','说明入住率、房价与淡旺季现金流','Detail occupancy, room rate and seasonal cash flows','经营月报与管理协议','Operating reports and management agreement'],
  ['rental',Boxes,'长租公寓','Rental housing','说明套数、租金和维护储备','Describe units, rental income and maintenance reserves','租约与维修预算','Leases and maintenance budget']
]
export const visibilityLabel=(key,t)=>({visible:t('已展示','Visible'),paused:t('已下架','Paused'),requested:t('待发布审核','Awaiting publication')})[key]||t('仅预审','Private')
const chapters=t=>[t('项目模板','Template'),t('融资条款','Terms'),t('还本付息','Cash flow'),t('估值区间','Valuation'),t('私密材料','Files'),t('授权展示','Release')]
export function Guide(){
  const {t,language}=usePM(),video=useRef(null)
  const [open,toggle]=useState(false),[url,setUrl]=useState(''),[chapter,seek]=useState(0),[failed,fail]=useState(false)
  async function show(){
    if(!open)seek(0)
    if(!open&&!url){fail(false);import('./studioFilm').then(m=>setUrl(m.default)).catch(()=>fail(true))}
    toggle(!open)
  }
  return <div className="ps-guide">
    <button className="ps-play" onClick={show} aria-expanded={open}>{open?<X size={18}/>:<CirclePlay size={19}/>}{t('发布教程','Studio guide')} · 00:24</button>
    {open&&<div className="ps-video">
      {failed?<p role="alert">{t('视频暂不可用，请重新打开。','Close and reopen to reload.')}</p>:url?<video controls playsInline preload="metadata" ref={video} src={url} onError={()=>{fail(true);setUrl('')}} onTimeUpdate={e=>seek(Math.min(5,Math.floor(e.currentTarget.currentTime/4)))} aria-label={t('中英双语项目发布教程','Bilingual studio tour')}/>:<span role="status">•••</span>}
      {url&&<p className="ps-caption" lang={language}>{[
        t('选择适合资金用途的模板。','Choose a template for the project.','Pilih templat sesuai tujuan dana.','Chọn mẫu theo mục đích dùng vốn.','เลือกแม่แบบตามวัตถุประสงค์'),
        t('示例 · 100 万新元，12 个月，年利率 6%。','Example · SGD 1 million, 12 months, 6% p.a.','Contoh · SGD 1 juta, 12 bulan, 6% per tahun.','Ví dụ · 1 triệu SGD, 12 tháng, 6%/năm.','ตัวอย่าง · 1 ล้าน SGD 12 เดือน 6% ต่อปี'),
        t('每季付息 15,000 新元，到期还本。','SGD 15,000 each quarter. Principal at maturity.','Bunga SGD 15.000 tiap triwulan. Pokok saat jatuh tempo.','Lãi 15.000 SGD mỗi quý. Trả gốc cuối kỳ.','ดอกเบี้ย 15,000 SGD ต่อไตรมาส คืนต้นเมื่อครบกำหนด'),
        t('对比经营收益变化时的估值。','Compare values as income changes.','Bandingkan nilai saat pendapatan berubah.','So sánh giá trị khi thu nhập thay đổi.','เปรียบเทียบมูลค่าเมื่อรายได้เปลี่ยน'),
        t('上传注册文件、财报和适用的产权证明。','Attach registration, accounts and any title evidence.','Unggah registrasi, laporan dan bukti hak bila perlu.','Tải đăng ký, báo cáo và giấy tờ sở hữu nếu cần.','อัปโหลดทะเบียน งบและหลักฐานกรรมสิทธิ์หากเกี่ยวข้อง'),
        t('双人复核后仅展示授权简介。','Two reviewers. Only the authorized profile is shared.','Dua pemeriksa. Hanya profil yang diizinkan terbit.','Hai người duyệt. Chỉ hiển thị hồ sơ được phép.','ผู้ดูแลสองคนตรวจ แสดงเฉพาะข้อมูลที่อนุญาต')
      ][chapter]}</p>}
      <div>{chapters(t).map((name,i)=><button key={i} disabled={!url} aria-pressed={chapter===i} onClick={()=>{video.current.currentTime=i*4;video.current.play().catch(()=>{})}}><b>0{i+1}</b> {name}</button>)}</div>
    </div>}
  </div>
}
function selected(d){return palette.find(v=>v[0]===d.design)||palette.find(v=>designs[v[0]]===d.sector)}
export function Templates({form,choose,locked,busy}){
  const {t}=usePM()
  const p=selected(form)
  return <>
    <div className="ps-designs">{palette.map(([key,Icon,cn,en],i)=>
      <button key={key} type="button" className={'ps-color-'+i%4} aria-pressed={form.design===key} disabled={busy||(locked&&designs[key]!==form.sector)} onClick={()=>choose(key)}>
        <Icon size={23}/><span>{t(cn,en)}</span>{form.design===key&&<Check size={15}/>}
      </button>)}</div>
    <div className="ps-tip" key={p[0]}><FileCheck2 size={20}/><span>{t(p[4],p[5])}<small>{t('建议附上','Suggested')} · {t(p[6],p[7])}</small></span></div>
  </>
}
export function Terms({form,update,busy,editing}){
  const {t,amount,fixed}=usePM()
  const plan=cashPlan(form)
  const label={1:t('每月','Monthly'),3:t('每季','Quarterly'),6:t('每半年','Semiannual'),12:t('每年','Annual'),end:t('到期一次','At maturity')}
  const money=n=>amount(n/100,form.currency)
  const peak=plan&&Math.max(...plan.rows.map(r=>r.interest))
  const amort=form.amort==='equal'?t('等额本金','Equal principal'):t('到期还本','Bullet')
  if(!form.design&&!editing)return null
  return <section className="ps-terms">
    <h3>{t('拟议融资条款','Proposed terms')}</h3>
    {editing?<div className="pm-fields">
      <label>{t('拟议年利率 %','Annual rate %')}<input type="number" inputMode="decimal" disabled={busy} min="0" max="100" step="0.01" placeholder="0.00" value={form.rate??''} onChange={e=>update('rate',e.target.value)}/></label>
      <label>{t('付息频率','Interest frequency')}<select disabled={busy} value={form.cycle} onChange={e=>{update('cycle',e.target.value);if(e.target.value==='end')update('amort','bullet')}}>{cycles.map(k=><option value={k} key={k}>{label[k]}</option>)}</select></label>
      <label className="pm-full">{t('本金偿还方式','Principal repayment')}<select disabled={busy||form.cycle==='end'} value={form.amort} onChange={e=>update('amort',e.target.value)}><option value="bullet">{t('到期还本','Bullet')}</option><option value="equal">{t('等额本金','Equal principal')}</option></select></label>
    </div>:<b>{fixed(+form.rate)}% · {label[form.cycle]} · {amort}</b>}
    {!plan?<p className="pm-note">{t('填写正数金额、1–360 个整月和 0–100% 年利率，金额与利率最多两位小数。','Enter a positive amount, 1–360 whole months and 0–100% p.a. Up to two decimals.')}</p>:<>
      <div className="ps-plan">
        <small>{t('预计总利息','Total interest')} · {plan.rows.length} {t('期','payments')}</small><strong>{money(plan.interest)}</strong>
        <div className="ps-bars" key={form.amort+form.cycle+form.rate} aria-hidden="true">{plan.rows.filter((_,i)=>i%Math.ceil(plan.rows.length/36)===0).map((r,i)=><i key={r.month} style={{height:(peak?Math.max(2,r.interest*100/peak):2)+'%',animationDelay:i*16+'ms'}}/>)}</div>
        <small>{t('各期利息走势 · 本息合计','Interest trend · Total due')} {money(plan.total)}</small>
      </div>
      <details><summary>{t('还本付息明细','Payment schedule')} · {form.currency}</summary>
        <div className="ps-scroll"><table><thead><tr>{[t('月末','Month'),t('本金','Principal'),t('利息','Interest'),t('应付','Due'),t('余额','Balance')].map(n=><th key={n}>{n}</th>)}</tr></thead>
        <tbody>{plan.rows.map(r=><tr key={r.month}><td>{r.month}</td>{[r.principal,r.interest,r.due,r.balance].map((n,i)=><td key={i}>{fixed(n/100)}</td>)}</tr>)}</tbody></table></div>
      </details><small>{t('按月计单利，30/360，末期结清尾差，不含税费。仅供内部预审。','Monthly simple interest, 30/360. Final balance settled at maturity. Excludes tax and fees. Internal review only.')}</small>
    </>}
  </section>
}
export function ProfileCard({data}){
  const {t}=usePM(),p=selected(data),Icon=p[1]
  return <article className={'ps-profile ps-color-'+palette.indexOf(p)%4}>
    <header><Icon size={23}/>{data.region}　/　{t(p[2],p[3])}</header>
    <h3>{data.headline||data.title||t('项目展示名称','Profile name')}</h3>
    <p>{data.teaser||data.description||t('介绍项目本身和运营进度。','Describe the project and current milestones.')}</p>
  </article>
}
export function ProfileSection({form,row,field,editing,review,run,busy}){
  const {t}=usePM()
  const [memo,setMemo]=useState(''),[checked,agree]=useState(false)
  const [release,revise]=useState(()=>row?.release||{headline:form.headline||'',teaser:form.teaser||''})
  const card=editing?form:{...form,...release}
  const change=(key,value)=>{agree(false);revise({...release,[key]:value})}
  const valid=profileFor(card),pending=row?.visibility==='requested',active=row?.visibility==='visible'
  const publish=review&&!row?.own&&pending,request=!review&&row?.own&&!pending&&!active
  if(!form.design)return null
  if(!editing&&!card.headline&&!card.teaser&&!(request&&row.stage==='ready'))return null
  const act=visibility=>{if(window.confirm(visibilityLabel(visibility,t)+'?')){run({action:'profile',visibility,consent:checked,note:memo,...(request?{release}:{})});agree(false);setMemo('')}}
  return <div className="ps-profile-edit">
    <h3>{t('项目展厅 · 可选','Project gallery · Optional')}</h3>
    <small>{t('仅展示以下卡片。简介限 12–300 字，请勿写入个人信息、联系方式、利率或招募信息。预审通过后另行授权。','Only this card is shared. Use 12–300 characters. Exclude personal data, contact details, rates and solicitations. Authorize after review.')}</small>
    {editing&&<div className="pm-fields">{field('headline')}{field('teaser')}</div>}
    {request&&row.stage==='ready'&&<div className="pm-fields">
      <label className="pm-full">{t('展示名称','Profile title')}<input value={release.headline} disabled={busy} maxLength={72} onChange={e=>change('headline',e.target.value)}/></label>
      <label className="pm-full">{t('展厅简介','Project description')}<textarea rows={3} disabled={busy} maxLength={300} value={release.teaser} onChange={e=>change('teaser',e.target.value)}/></label>
    </div>}
    <ProfileCard data={card}/>
    {(card.headline||card.teaser)&&!valid&&<p className="pm-warn">{t('请核对展示名称及简介，或同时留空。','Check both fields or leave both blank.')}</p>}
    {row?.stage==='ready'&&valid&&<><span className="pm-tag">{visibilityLabel(row.visibility,t)}</span>
      {review&&!row.own&&(pending||active)&&<textarea aria-label={t('发布审核意见','Publication note')} maxLength={600} placeholder={t('审核意见，至少 4 个字','Review note, at least 4 characters')} value={memo} onChange={e=>setMemo(e.target.value)}/>}
      {(request||publish)&&<label className="pm-check"><input type="checkbox" checked={checked} onChange={e=>agree(e.target.checked)}/>{request?t('我有授权，同意复核后向已登录的项目平台用户展示上方卡片。','I authorize sharing this card with signed-in platform members after review.'):t('已核实授权、简介及披露范围，确认不含招募条款或私人资料。','I verified authorization, scope and absence of solicitation or private data.')}</label>}
      {(request||publish)&&<button className="pm-primary" disabled={busy||!checked||(publish&&memo.trim().length<4)} onClick={()=>act(publish?'visible':'requested')}>{publish?t('发布到展厅','Publish profile'):t('提交发布申请','Request publication')} <ArrowUpRight size={16}/></button>}
      {(pending||active)&&(review?!row.own:row.own)&&<button className="pm-secondary" disabled={busy||(review&&memo.trim().length<4)} onClick={()=>act('paused')}>{active?t('下架简介','Unpublish'):t('取消发布申请','Cancel release')}</button>}
    </>}
  </div>
}
export function Overview({review,stage,visibility,filter}){
  const {t}=usePM()
  return <><div className="ps-header">
    <div><small>{review?'EVE　/　CONTROL ROOM':'EVE　/　ISSUER STUDIO'}</small><h2>{review?t('项目管理后台','Review center'):t('企业发布台','Issuer studio')}</h2></div><Guide/>
    </div><div className="ps-flow">{(review?[['submitted',t('待接收','Inbox')],['review',t('初审','Review')],['diligence',t('尽调','Checks')],['requested',t('待发布','Release')],['visible',t('已展示','Live')]]:[['draft',t('草稿','Draft')],['changes',t('补件','Revise')],['ready',t('已预审','Reviewed')],['requested',t('待发布','Release')],['visible',t('已展示','Live')]]).map(([k,name],i)=><button key={k} aria-pressed={(visibility||stage)===k} onClick={()=>filter(k)}><b>0{i+1}</b>{name}<ChevronRight size={13}/></button>)}</div>
    <p className="pm-note">{review?t('核实资料与利率测算，双人复核。发布前另查简介授权，必要时可下架。','Check documents and rates with separate sign-off. Verify consent before release. Unpublish when needed.'):t('选择模板，测算利息并提交资料。预审后可申请展示简介。','Choose a template, calculate payments and submit. Authorize a profile after review.')}</p></>
}
