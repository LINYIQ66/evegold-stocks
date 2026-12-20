import {Templates,Terms,Overview,ProfileSection,ProfileCard,Guide,visibilityLabel} from './Studio'
import {designs,galleryStates} from '../../../base44/shared/projectTerms'
import React,{useState,useRef,useEffect} from 'react'
import {useQuery,useQueryClient} from '@tanstack/react-query'
import {ChevronRight, RefreshCw, Plus, CheckCircle2, Building2, Building, FileText, LoaderCircle, Sparkles, UploadCloud} from 'lucide-react'
import {motion} from 'framer-motion'
import {base44} from '@/api/base44Client'
import {categories,currencies,editable,estimateProject,missingFields,reviewMoves,sanitize,stages,textLimits} from '../../../base44/shared/privateMarkets'
import {Back,usePM} from './PrivateMarkets'

const places='SG MY HK CN TW JP KR IN ID VN TH PH AE SA QA BH OM IL TR AU NZ US CA MX BR CL CO PE AR GB IE FR DE ES PT IT CH NL LU SE DK NO FI AT BE PL CZ GR CY MT EE LT LV RO ZA KE NG EG MU KY VG BM'.split(' ')
const initial={sector:'company',region:'SG',currency:'SGD',months:'12',design:'working',rate:'',amort:'bullet',cycle:'3'}
const labels=(t,property)=>({
  rate:t('拟议年利率及还款方式','Rate & schedule'),headline:t('展示名称','Profile title'),teaser:t('展厅简介','Project description'),
  company:t('公司全称','Legal company name'),registration:t('企业注册号','Registration no.'),contact:t('业务联系人 · 工作邮箱','Business contact email'),
  project:t('项目名称','Project name'),location:t('物业所在城市及区域','Property city & district'),
  region:t('项目地区','Project region'),currency:t('统一计价币种','Reporting currency'),amount:t('申请融资金额','Requested financing'),
  months:t('期限（月）','Term in months'),purpose:t('资金用途及分配','Use of proceeds'),repayment:t('还款来源与时间安排','Sources & timing of repayment'),
  income:property?t('年净营运收入 NOI','Annual NOI'):t('近 12 个月 EBITDA','Trailing EBITDA'),
  revenue:t('近 12 个月营业收入','Trailing revenue'),cash:t('账上现金','Cash on hand'),debt:property?t('现有物业债务','Current property debt'):t('现有有息债务','Interest-bearing debt'),
  factor:property?t('资本化率 %','Cap rate %'):t('EV / EBITDA 倍数','EV / EBITDA multiple'),assumptions:t('估值假设来源与财务基准日','Assumption source and financial as-of date')
})
const stageLabel=(s,t)=>({draft:t('草稿','Draft'),submitted:t('待接收','Submitted'),changes:t('待补件','Changes requested'),review:t('初审中','Review'),diligence:t('尽调中','Due diligence'),ready:t('已完成预审','Pre-screened'),declined:t('已结案','Closed'),withdrawn:t('已撤回','Withdrawn')})[s]
const docs=t=>({registration:t('公司注册文件','Company registration'),accounts:t('财务报表','Financial statements'),collateral:t('产权及估价证明','Title & appraisal'),other:t('补充说明','Supplementary file')})
const date=(s,locale)=>new Date(s).toLocaleString(locale,{dateStyle:'medium',timeStyle:'short'})
const message=(key,t)=>({
  conflict:t('资料版本已变化，请刷新核对后再继续。','Record changed. Refresh and check its status.'),
  role:t('此账户无操作权限。','Access denied.'),transition:t('不能执行此操作，请检查角色和进度。','Check permissions and stage.'),
  inactive:t('当前账户不可办理。','Account inactive.'),documents:t('请先上传必需文件。','Missing documents.'),
  limit:t('本次操作已达到限额。','Usage limit reached.'),size:t('仅支持有效的 PDF，最大 5 MB。','Valid PDF files up to 5 MB only.'),
  model:t('AI 暂不可用，基础测算及申请不受影响。','AI unavailable. Calculations and submission are still available.'),
  invalid:t('请检查资料与数字，最多 12 位整数、2 位小数。','Check your data. Use up to 12 digits and two decimals.'),
  incomplete:t('请补齐申请信息，检查金额、期限和估值假设。','Complete the form and check assumptions.'),
  login:t('请重新登录。','Sign in again.'),notFound:t('找不到可访问的申请。','Application unavailable.')
})[key]||t('服务暂未确认结果。请先刷新核对记录，勿重复提交。','Status unavailable. Refresh before retrying.')
async function request(data){
  try{
    const response=await base44.functions.invoke('privateMarkets',data)
    if(response?.data?.success)return response.data
    throw Error(response?.data?.error||'unavailable')
  }catch(error){throw Error(error.response?.data?.error||error.message||'unavailable')}
}

function Timeline({row}){
  const {t,locale}=usePM()
  const track=['draft','submitted','review','diligence','ready']
  const index=Math.max(0,track.indexOf(row.stage==='changes'?'review':row.stage))
  return <section className="pm-panel">
    <div className="pm-line"><h2>{t('审核进度','Progress')}</h2><span className="pm-tag">{stageLabel(row.stage,t)}</span></div>
    {!['declined','withdrawn'].includes(row.stage)&&<div className="pm-track">
      <motion.i initial={{width:0}} animate={{width:(index*25)+'%'}} transition={{duration:.55}}/>
      {track.map((k,i)=><span key={k} data-on={i<=index}><i/>{stageLabel(k,t)}</span>)}
    </div>}
    {row.stage==='ready'&&<p className="pm-note">{t('仅完成资料预审，尚未获批融资、发行或挂牌。','Documentation reviewed only. No financing, issuance or admission approved.')}</p>}
    {[...row.events].reverse().map((e,i)=><div className="pm-event" key={i}><b>{e.visibility?visibilityLabel(e.visibility,t):stageLabel(e.stage,t)}</b> · {date(e.at,locale)}
      {e.note&&<p>{e.note}</p>}
      {e.snapshot?.payload&&<details><summary>{t('查看提交快照','View submission')} · v{e.snapshot.revision}</summary><Summary data={e.snapshot.payload}/></details>}
    </div>)}
  </section>
}
function Summary({data}){
  const {t}=usePM(), names=labels(t,data.sector==='property')
  return <dl>{Object.entries(names).filter(([k])=>data[k]!==''&&data[k]!=null).map(([k,name])=><div key={k}><dt>{name}</dt><dd>{data[k]}</dd></div>)}</dl>
}

function Estimate({data,row,run,busy,dirty,editing}){
  const {t,amount,locale,language,fixed}=usePM()
  const [consent,agree]=useState(false)
  const v=estimateProject(data), analysis=row?.analysis
  const property=data.sector==='property'
  return <section className="pm-panel pm-model">
    <h2><Sparkles size={19}/> {t('估值工作台','Valuation lab')}</h2>
    <p className="pm-note">{property?t('物业价值 = 年净营运收入 ÷ 资本化率','Property value = annual NOI ÷ cap rate'):t('企业价值 = EBITDA × 用户输入倍数','Enterprise value = EBITDA × supplied multiple')}</p>
    {!v?<p className="pm-warn">{t('填写收入、债务、金额和估值参数后生成测算。参数范围 0.1–100。','Supply income, debt, amount and valuation inputs. Factor range 0.1–100.')}</p>:<>
      <small>{property?t('物业价值','Property value'):t('企业价值 EV','Enterprise value')}</small>
      <strong className="pm-value">{amount(v.base,data.currency)}</strong>
      {[['low',t('下行','Down')],['base',t('基准','Base')],['high',t('上行','Up')]].map(([key,title])=>
        <div key={key} className="pm-range"><div className="pm-line"><small>{title}</small><b>{amount(v[key],data.currency)}</b></div><div><motion.i initial={{width:0}} animate={{width:v[key]/v.high*100+'%'}}/></div></div>)}
      <dl><div><dt>{property?t('当前净权益','Current equity'):t('股权价值估算','Indicative equity')}</dt><dd>{amount(v.equity,data.currency)}</dd></div>
        <div><dt>{t('融资后总债务 / 估值','Pro forma debt / value')}</dt><dd>{fixed(v.ratio)}%</dd></div>
        <div><dt>{t('收入下降 20% 时','With 20% lower income')}</dt><dd>{fixed(v.stressRatio)}%</dd></div></dl>
      <p className="pm-note">{t('按输入的 EBITDA 或 NOI 上下浮动 20%，其他参数不变。假设全额新增债务。未经独立核验，不是授信额度或正式评估。','EBITDA or NOI varies ±20%, all else fixed. Assumes full additional borrowing. Unverified, not credit approval or a formal appraisal.')}</p>
      {analysis?.method&&!dirty&&(analysis.lang===language||!editing)?<div className="pm-analysis"><b lang={locale}>{t('AI 估值解读','AI valuation notes')}</b>
        {analysis.dropPercent&&<p>{t('AI 假设收入下降 ','AI scenario · income falls ')}{analysis.dropPercent}% · {t('对应估值 ','value ')}<strong>{amount(analysis.scenarioValue,data.currency)}</strong></p>}{['method','sensitivity','verify'].map(k=><p key={k} lang={analysis.lang}>{analysis[k]}</p>)}<small>{date(analysis.at,locale)} · {t('需人工核对','Verify independently')}</small></div>:
      editing&&<><label className="pm-check"><input type="checkbox" checked={consent} onChange={e=>agree(e.target.checked)}/>{t('同意向 AI 服务发送行业模型、估值参数、期限及去标识比例，不发送公司名、金额原值或附件。','Share model, assumptions, term and anonymous ratios with AI. No name, raw amounts or documents.')}</label>
        <button type="button" className="pm-secondary pm-wide" disabled={!consent||busy||dirty||!row||missingFields(data).length>0} onClick={()=>run({action:'analyze',lang:language,consent})}><Sparkles size={16}/>{t('生成 AI 解读','Generate AI notes')}</button>
        <small>{t('先补齐并保存数据。AI 可选，不影响提交。','Complete and save first. AI is optional.')}</small></>}
    </>}
  </section>
}

function Application({initialRow,review}){
  const {t,locale,user,go,guard}=usePM(),cache=useQueryClient()
  const [row,setRow]=useState(initialRow)
  const [form,setForm]=useState(()=>initialRow?.payload&&!initialRow.payload.design&&!review&&editable(initialRow.stage)?{...initial,...initialRow.payload,design:initialRow.sector==='company'?'working':'office'}:initialRow?.payload||initial)
  const [step,setStep]=useState(0), [error,setError]=useState(''),[notice,setNotice]=useState('')
  const [busy,setBusy]=useState(''),[consent,agree]=useState(false),[note,setNote]=useState(''),[target,setTarget]=useState('')
  const key=useRef(crypto.randomUUID()), lock=useRef(false)
  useEffect(()=>{
    if(!notice)return
    const timer=setTimeout(()=>setNotice(''),2800)
    return ()=>clearTimeout(timer)
  },[notice])
  const property=form.sector==='property', names=labels(t,property)
  const editing=!review&&(!row||editable(row.stage))
  const dirty=editing&&JSON.stringify(form)!==JSON.stringify(row?.payload||initial)
  const required=property?categories.slice(0,3):categories.slice(0,2)
  const missing=missingFields(form)
  const complete=!!row&&!dirty&&!missing.length&&required.every(k=>row.attachments.includes(k))
  const back=()=>go(review?'review':'apply')
  useEffect(()=>{
    guard.current=()=>!busy&&(!dirty||window.confirm(t('放弃未保存修改？','Discard unsaved changes?')))
    return ()=>{guard.current=null}
  },[guard,busy,dirty,t])
  useEffect(()=>{
    if(!dirty)return
    const alert=e=>{e.preventDefault();e.returnValue=''}
    window.addEventListener('beforeunload',alert)
    return ()=>window.removeEventListener('beforeunload',alert)
  },[dirty])
  const update=(k,value)=>{setForm(prev=>({...prev,[k]:value}));setError('');setNotice('');agree(false)}
  async function run(args){
    if(lock.current)return false
    lock.current=true
    setError('');setNotice('');setBusy(args.action)
    try{
      const data=await request({...args,...(row?{id:row.id,revision:row.revision}:{})})
      if(args.action==='document'){
        const url=new URL(data.url)
        if(url.protocol!=='https:')throw Error()
        window.open(url.href,'_blank','noopener,noreferrer')
        return true
      }
      if(!data.row)throw Error()
      setRow(data.row);setForm(data.row.payload);agree(false);setTarget('');setNote('')
      cache.removeQueries({queryKey:['pm',user.id],type:'inactive'})
      setNotice(args.action==='submit'?t('已提交，等待人工审核。','Submitted for manual review.'):t('记录已更新','Saved'))
      return true
    }catch(err){setError(message(err.message,t));return false}
    finally{setBusy('');lock.current=false}
  }
  async function save(){
    if(!dirty&&row)return true
    let payload
    try{payload=sanitize(form)}catch{setError(message('invalid',t));return false}
    if(!payload.company||!payload.project){setError(t('请先填写公司及项目名称。','Add a company and project name.'));return false}
    return run({action:row?'save':'create',key:key.current,payload})
  }
  const regionNames=React.useMemo(()=>new Intl.DisplayNames([locale],{type:'region'}),[locale])
  const field=k=>{
    const multi=['purpose','repayment','assumptions','teaser'].includes(k)
    const num=['amount','months','factor','revenue','income','cash','debt'].includes(k)
    const opts=k==='currency'?currencies:k==='region'?places:null
    const props={value:form[k]??'',onChange:e=>update(k,e.target.value),disabled:!!busy}
    return <label className={multi?'pm-full':''} key={k}>{names[k]}
      {opts?<select {...props}>{opts.map(v=><option value={v} key={v}>{k==='region'?v+' · '+regionNames.of(v):v}</option>)}</select>:
      multi?<textarea rows={3} maxLength={textLimits[k]} {...props}/>:<input type={num?'number':k==='contact'?'email':'text'} maxLength={textLimits[k]} min={num?0:undefined} step={k==='months'?1:0.01} inputMode={num?'decimal':undefined} {...props}/>}
    </label>
  }
  const files=<div>
    <h3>{t('私密材料','Private documents')}</h3>
    {editing&&<p className="pm-note">{t('仅 PDF，每项最多 5 MB。请遮盖无关个人资料。仅上传有权提供的材料，提交后供平台管理员审核。','PDF up to 5 MB each. Redact unrelated personal data. Upload authorized material only for administrator review.')}</p>}
    {categories.filter(k=>editing||row?.attachments.includes(k)).map(k=><div key={k} className="pm-row">
      <span>{docs(t)[k]}{required.includes(k)?' *':''}</span>
      <span className="pm-line">{row?.attachments.includes(k)&&<button className="pm-link" type="button" disabled={!!busy} onClick={()=>run({action:'document',category:k})}><FileText size={15}/>{t('预览','View')}</button>}
      {editing&&<label className="pm-upload"><UploadCloud size={16}/>{row?.attachments.includes(k)?t('替换','Replace'):t('上传','Upload')}
        <input type="file" accept="application/pdf" disabled={!!busy||dirty||!row} onChange={e=>{
          const file=e.target.files[0];e.target.value=''
          if(!file)return
          if(file.size>5242880||file.type!=='application/pdf'){setError(message('size',t));return}
          run({action:'attach',category:k,file})
        }}/></label>}</span>
    </div>)}
  </div>
  const title=[t('企业信息','Company'),t('财务与估值','Valuation'),t('材料与提交','Submit')]
  return <>
    <Back onClick={back}>{t('申请列表','Applications')}</Back>
    {editing&&<Guide/>}
    <div className="pm-line pm-title"><h2>{row?.title||t('新融资申请','Financing application')}</h2>{row&&<small>#{row.id.slice(-7)} · v{row.revision}</small>}</div>
    {row?.stage!=='draft'&&row&&<Timeline row={row}/>}
    {editing&&<div className="pm-steps">{title.map((v,i)=><button key={i} disabled={!!busy} aria-current={i===step?'step':undefined} onClick={async()=>{if(i<step||await save())setStep(i)}}><b>{i+1}</b>{v}</button>)}</div>}
    <div className={step===0&&editing?'':'pm-split'}>
      <section className="pm-panel">
        {editing?<motion.div key={step} initial={{opacity:.25}} animate={{opacity:1}}>
          {step===0&&<>
            <div className="pm-options">{[['company',Building,t('企业融资','Corporate')],['property',Building2,t('房地产','Property')]].map(([k,Icon,label])=>
              <button key={k} disabled={!!row||!!busy} aria-pressed={form.sector===k} onClick={()=>{if(form.sector!==k){update('sector',k);update('design',k==='company'?'working':'office');update('factor','');update('income','')}}}><Icon size={18}/>{label}</button>)}</div>
            <Templates form={form} busy={!!busy} locked={!!row} choose={key=>{
              const sector=designs[key];if(sector!==form.sector){update('factor','');update('income','')}
              update('sector',sector);update('design',key)
            }}/>
            <div className="pm-fields">{['company','registration','contact','project','region','currency',...(property?['location']:[]),'amount','months','purpose','repayment'].map(field)}</div>
            <Terms form={form} update={update} busy={!!busy} editing/>
          </>}
          {step===1&&<>
            <h2>{property?t('收益资本化法','Income capitalization'):t('企业价值倍数法','EV multiple approach')}</h2>
            <p className="pm-note">{form.currency} · {t('统一使用同币种，金额按元填写。当前模型仅支持正的经营收益。','Use major units in one currency. Model requires positive operating income.')}</p>
            <div className="pm-fields">{[...(property?[]:['revenue','cash']),'income','debt','factor','assumptions'].map(field)}</div>
          </>}
          {step===2&&<>
            <ProfileSection form={form} row={row} field={field} editing/>
            {dirty&&<button type="button" className="pm-secondary" disabled={!!busy} onClick={save}>{t('保存后上传材料','Save to enable uploads')}</button>}
            {files}
            <details><summary>{t('核对申请数据','Review application data')}</summary><Summary data={form}/></details>
            {missing.length>0&&<p className="pm-warn">{t('请补齐或修正','Check')} · {missing.map(k=>names[k]).join(' / ')}</p>}
            <label className="pm-check"><input type="checkbox" checked={consent} onChange={e=>agree(e.target.checked)}/>{t('我获授权代表该企业，确认资料真实，同意提交给平台进行融资预审。提交不产生发行、借贷或挂牌承诺。','I am authorized to submit accurate information for review. This creates no financing or listing commitment.')}</label>
          </>}
          <div className="pm-controls">
            <button type="button" className="pm-secondary" disabled={!!busy||!dirty} onClick={save}>{t('保存草稿','Save draft')}</button>
            {step<2?<button className="pm-primary" disabled={!!busy} onClick={async()=>{if(await save()){setStep(step+1);window.scrollTo(0,0)}}}>{t('下一步','Continue')} <ChevronRight size={16}/></button>:
              <button className="pm-primary" disabled={!!busy||!consent||!complete} onClick={()=>run({action:'submit',consent})}>{t('提交预审','Submit')}</button>}
          </div>
        </motion.div>:<>
          <h2>{t('申请详情','Application')}</h2>
          {row.contact&&<small>{row.contact}</small>}
          <ProfileSection key={row.revision} form={form} row={row} review={review} run={run} busy={!!busy}/>
          <Terms form={form}/><Summary data={form}/>{files}
        </>}
        {review&&!row?.own&&Object.hasOwn(reviewMoves,row.stage)&&<>
          <h3>{t('人工审核','Manual review')}</h3>
          <p className="pm-note">{t('审核意见对申请人可见。尽调与预审完成须由两名不同管理员执行。','Feedback is visible to applicants. Diligence and completion require separate administrators.')}</p>
          <select aria-label={t('下一阶段','Next stage')} value={target} onChange={e=>setTarget(e.target.value)}>
            <option value="">{t('选择处理结果','Choose outcome')}</option>
            {reviewMoves[row.stage].map(s=><option key={s} value={s} disabled={s==='ready'&&!row.canFinalize}>{stageLabel(s,t)}</option>)}
          </select>
          <textarea aria-label={t('审核意见','Feedback')} placeholder={t('填写审核意见，至少 4 个字','Feedback, minimum 4 characters')} maxLength={600} value={note} onChange={e=>setNote(e.target.value)}/>
          <button className="pm-primary" disabled={!target||note.trim().length<4||!!busy} onClick={()=>{if(window.confirm(stageLabel(target,t)+'?'))run({action:'move',stage:target,note})}}>{t('确认更新','Confirm update')}</button>
        </>}
        {!review&&row&&['submitted','review','changes','diligence'].includes(row.stage)&&<button className="pm-link" disabled={!!busy} onClick={()=>{if(window.confirm(t('确认撤回申请？','Withdraw application?')))run({action:'move',stage:'withdrawn'})}}>{t('撤回申请','Withdraw')}</button>}
      </section>
      {(step>0||!editing)&&<Estimate data={form} row={row} run={run} editing={editing} dirty={dirty} busy={!!busy}/>}
    </div>
    {(busy||notice||error)&&<div className={'pm-feedback '+(error?'pm-warn':'pm-success')} role={error?'alert':'status'}>
      {busy?<><LoaderCircle className="animate-spin" size={16}/>{busy==='analyze'?t('AI 正在解读模型…','Analyzing…'):t('正在同步…','Syncing…')}</>:error||<><CheckCircle2 size={16}/>{notice}</>}
      {!busy&&<button onClick={()=>{setNotice('');setError('')}} aria-label={t('关闭','Close')}>×</button>}</div>}
  </>
}

export default function Applications(){
  const {t,tab,user,go,detail,locale,amount}=usePM()
  const [offset,setOffset]=useState(0),[stage,setStage]=useState('')
  const [visibility,setVisibility]=useState('')
  const gallery=tab==='gallery'
  const filter=k=>{
    const next=k===(visibility||stage)?'':k
    setOffset(0);setStage(galleryStates.includes(next)?'':next);setVisibility(galleryStates.includes(next)?next:'')
  }
  const review=tab==='review',fresh=detail==='new'&&!review
  const {data,error,isFetching,refetch}=useQuery({queryKey:['pm',user.id,tab,detail,offset,stage,visibility],
    enabled:!fresh,gcTime:0,retry:false,refetchOnWindowFocus:false,
    queryFn:()=>request(gallery?{action:'gallery',offset}:detail?{action:'get',id:detail}:{action:'list',scope:review?'review':'mine',stage,offset,visibility})})
  if(user.account_status&&user.account_status!=='active'&&!(user.account_status==='pending'&&user.kyc_status==='approved'))return <section className="pm-panel"><p>{t('请先在账户页核对账号状态及认证，再提交申请。','Check account status and verification before applying.')}</p><a className="pm-link" href="/Account">{t('查看账户','Account')} →</a></section>
  if(fresh)return <Application initialRow={null} review={false}/>
  if(error)return <section className="pm-panel" role="alert"><Back onClick={()=>go(tab)}>{t('返回','Back')}</Back><p>{message(error.message,t)}</p><button className="pm-link" onClick={()=>refetch()}>{t('重试','Retry')}</button></section>
  if(!data)return <div className="pm-loading" role="status"><LoaderCircle className="animate-spin"/>{t('读取申请…','Loading…')}</div>
  if(gallery)return <section className="pm-panel">
    <div className="pm-line"><h2>{t('项目展厅','Project gallery')}</h2><button className="pm-link" disabled={isFetching} onClick={()=>refetch()}><RefreshCw size={16}/>{t('刷新','Refresh')}</button></div>
    <p className="pm-note">{t('仅展示企业授权的项目简介，不接受投资或询价。','Authorized profiles only. No investments or bids.')}</p>
    {data.rows.length?<div className="pm-list">{data.rows.map(r=><ProfileCard key={r.id} data={r}/>)}</div>:<div className="pm-loading">{t('暂无已授权展示的项目','No released profiles yet')}</div>}
    <div className="pm-line"><button className="pm-primary" onClick={()=>go('apply')}>{t('进入企业发布台','Open issuer studio')}</button>
      {offset>0&&<button className="pm-link" onClick={()=>setOffset(offset-12)}>← {t('上页','Prev')}</button>}
      {data.more&&<button className="pm-link" onClick={()=>setOffset(offset+12)}>{t('下页','Next')} →</button>}
    </div></section>
  if(detail)return <Application initialRow={data.row} review={review}/>
  return <section className="pm-panel">
    <Overview review={review} filter={filter} stage={stage} visibility={visibility}/>
    <div className="pm-line"><h2>{review?t('项目审核','Review queue'):t('我的融资申请','My applications')}</h2>
      <button className="pm-link" disabled={isFetching} onClick={()=>refetch()}><RefreshCw size={15}/>{t('刷新','Refresh')}</button></div>
    <p className="pm-note">{review?t('仅管理员可见。审核操作留下具名记录，无资金操作。','Admin only. Review actions are logged and cannot move funds.'):t('真实申请 · 项目仅供预审，不会自动公开。草稿仅本账号可查看。','Real submissions for review only. Drafts are private and never listed.')}</p>
    <div className="pm-line pm-controls">
      <select aria-label={t('进度','Status')} value={visibility||stage} onChange={e=>filter(e.target.value)}>
        <option value="">{t('所有阶段','All stages')}</option>
        {stages.slice(review?1:0).map(s=><option key={s} value={s}>{stageLabel(s,t)}</option>)}
        {galleryStates.map(k=><option key={k} value={k}>{visibilityLabel(k,t)}</option>)}
      </select>
      {!review&&<button className="pm-primary" onClick={()=>go('apply',{id:'new'})}><Plus size={17}/>{t('创建项目','New project')}</button>}
    </div>
    {!data.rows.length&&<div className="pm-loading"><FileText size={22}/>{t('暂无对应申请','No applications found')}</div>}
    {data.rows.map(r=><button className="pm-row" key={r.id} onClick={()=>go(tab,{id:r.id})}>
      <span>{r.title}<small>{r.region} · {date(r.updated_date,locale)}</small></span><span>{amount(r.amount,r.currency)}<small>{r.visibility?visibilityLabel(r.visibility,t):stageLabel(r.stage,t)} →</small></span>
    </button>)}
    {(offset>0||data.more)&&<div className="pm-line"><button className="pm-link" disabled={!offset} onClick={()=>setOffset(offset-15)}>← {t('上一页','Prev')}</button>{1+offset/15}<button className="pm-link" disabled={!data.more} onClick={()=>setOffset(offset+15)}>{t('下一页','Next')} →</button></div>}
  </section>
}
