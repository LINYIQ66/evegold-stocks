import { profileFor, galleryStates } from '../../shared/projectTerms.js'
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'
import { sanitize, missingFields, estimateProject, analysisMetrics, canMove, canApply, editable, categories, stages } from '../../shared/privateMarkets.js'
import { withVerificationGuard } from '../../shared/verificationGuard.js'

const ok=data=>Response.json({success:true,...data},{headers:{'Cache-Control':'no-store'}})
const fail=(error,status=400)=>Response.json({success:false,error},{status})
const summary=['id','stage','revision','title','region','sector','currency','amount','updated_date','visibility']
const project=(row,admin)=>{
  const selected=Object.fromEntries(summary.map(k=>[k,row[k]]))
  return {...selected,payload:row.payload,release:row.profile?.title?{headline:row.profile.title,teaser:row.profile.description}:null,valuation:row.valuation,analysis:row.analysis,
    attachments:Object.keys(row.attachments||{}).filter(k=>categories.includes(k)),
    events:(row.events||[]).map(({at,stage,note,actor,snapshot,visibility})=>({at,stage,note,visibility,...(admin?{actor,snapshot}:{})})),
    ...(admin?{contact:row.contact}:{})}
}
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{6,90}$/.test(v)
const reportLanguages={zh:'Simplified Chinese',en:'English',id:'Indonesian',vi:'Vietnamese',th:'Thai'}
async function analyze(core,metrics,lang){
  const result=await core.InvokeLLM({
    prompt:'Write in '+reportLanguages[lang]+'. Explain one indicative valuation model. Use only these anonymized ratios. NOI_CAP factor is a cap rate in percent. EV_EBITDA factor is a multiple. postDebtPercent is pro forma debt to gross value. down20DebtPercent assumes income falls 20 percent. For a separate illustrative downside valuation, choose an income decline (dropPercent) of exactly 10, 15, 25 or 30 percent, explain the choice as a hypothetical in sensitivity. Do not predict the probability. Flag one assumption to verify, request a supporting document. No price targets, approvals, scoring, investment advice, links or invented facts. Each field up to 240 characters. '+JSON.stringify(metrics),
    add_context_from_internet:false,
    response_json_schema:{type:'object',properties:{dropPercent:{type:'integer',enum:[10,15,25,30]},method:{type:'string'},sensitivity:{type:'string'},verify:{type:'string'}},required:['dropPercent','method','sensitivity','verify']}
  })
  const report={}
  for(const key of ['method','sensitivity','verify']){
    if(typeof result?.[key]!=='string'||!result[key].trim())throw Error('model')
    report[key]=result[key].slice(0,500)
  }
  if(![10,15,25,30].includes(result.dropPercent))throw Error('model')
  return {...report,dropPercent:result.dropPercent,at:new Date().toISOString(),lang}
}

export default async function(req){
  try{
    if(req.method!=='POST')return fail('method',405)
    const client=createClientFromRequest(req)
    const me=await client.auth.me().catch(()=>null)
    if(!me?.id||!me.email)return fail('login',401)
    if(me.account_status&&me.account_status!=='active'&&!(me.account_status==='pending'&&me.kyc_status==='approved'))return fail('inactive',403)
    const multi=(req.headers.get('content-type')||'').includes('multipart/form-data')
    if(Number(req.headers.get('content-length'))>(multi?5500000:32000))return fail('size',413)
    const body=multi?Object.fromEntries(await req.formData()):await req.json().catch(()=>null)
    if(!body||multi!==(body.action==='attach'))return fail('invalid')
    const {action,id}=body
    const admin=me.role==='admin'
    if(!canApply(me.role))return fail('role',403)
    const db=client.asServiceRole.entities
    const table=db.FinanceApplication
    const owner={owner_id:me.id}
    if(action==='gallery'){
      const offset=body.offset??0
      if(!Number.isInteger(offset)||offset<0||offset>10000)return fail('invalid')
      const rows=await table.filter({stage:'ready',visibility:'visible'},'-updated_date',13,offset,['id','profile'])
      return ok({rows:rows.slice(0,12).flatMap(({id,profile:p})=>p?[{id,title:p.title,description:p.description,design:p.design,sector:p.sector,region:p.region}]:[]),more:rows.length>12})
    }
    if(action==='list'){
      const {scope,stage,offset=0}=body
      if(scope==='review'&&!admin)return fail('role',403)
      if(!['review','mine'].includes(scope)||!Number.isInteger(offset)||offset<0||offset>10000)return fail('invalid')
      if(stage&&(!stages.includes(stage)||scope==='review'&&stage==='draft'))return fail('invalid')
      const query=scope==='mine'?{...owner}:{stage:{$in:stages.slice(1)}}
      if(stage)query.stage=stage
      if(body.visibility){
        if(!galleryStates.includes(body.visibility))return fail('invalid')
        query.visibility=body.visibility
        query.stage='ready'
      }
      const rows=await table.filter(query,'-updated_date',16,offset,summary)
      return ok({rows:rows.slice(0,15).map(r=>Object.fromEntries(summary.map(k=>[k,r[k]]))),more:rows.length>15})
    }
    if(action==='create'){
      if(!validId(body.key))return fail('invalid')
      return await withVerificationGuard(db,'pm-create-'+me.id,async live=>{
        const [existing]=await table.filter({...owner,request_key:body.key},'-created_date',1)
        if(existing)return ok({row:project(existing,false)})
        const recent=await table.filter({...owner,created_date:{$gt:new Date(Date.now()-86400000).toISOString()}},'-created_date',10,0,['id'])
        if(recent.length>=10)return fail('limit',429)
        let payload
        try{payload=sanitize(body.payload)}catch{return fail('invalid')}
        if(!payload.company||!payload.project)return fail('invalid')
        const {sector,currency,region,project:title}=payload
        live()
        const row=await table.create({...owner,contact:me.email,request_key:body.key,stage:'draft',revision:1,
          title,sector,currency,region,amount:payload.amount||0,payload,valuation:estimateProject(payload)||{},
          attachments:{},analysis:{},events:[],ai_count:0,upload_count:0})
        return ok({row:project(row,false)})
      })
    }
    if(!validId(id))return fail('invalid')
    const [row]=await table.filter({id,...(admin?{}:owner)},'-updated_date',1)
    const own=row?.owner_id===me.id
    if(!row||(!own&&(!admin||row.stage==='draft')))return fail('notFound',404)
    if(action==='get')return ok({row:{...project(row,!own),own,canFinalize:canMove(row,me,'ready')}})
    if(action==='document'){
      const uri=categories.includes(body.category)&&row.attachments?.[body.category]?.uri
      if(!uri)return fail('notFound',404)
      const {signed_url}=await client.asServiceRole.integrations.Core.CreateFileSignedUrl({file_uri:uri,expires_in:60})
      const link=new URL(signed_url)
      if(link.protocol!=='https:'||link.username||link.password)throw Error('url')
      return ok({url:link.href})
    }
    if((multi?Number(body.revision):body.revision)!==row.revision)return fail('conflict',409)
    const commit=async patch=>{
      const version=row.revision+1
      const result=await table.updateMany({id,owner_id:row.owner_id,revision:row.revision,stage:row.stage},{$set:{...patch,revision:version}})
      if(result?.updated!==1)return fail('conflict',409)
      const [fresh]=await table.filter({id,owner_id:row.owner_id},'-updated_date',1)
      if(!fresh||fresh.revision!==version)return fail('conflict',409)
      return ok({row:{...project(fresh,!own),own,canFinalize:canMove(fresh,me,'ready')}})
    }
    const event=(stage,note,snapshot={})=>[...(row.events||[]),{stage,at:new Date().toISOString(),actor:me.id,note,snapshot}]
    if(action==='profile'){
      const state=row.visibility||'private', to=body.visibility
      const adminAction=admin&&!own
      if(row.stage!=='ready'||!galleryStates.includes(to)||(to==='requested'&&row.events?.length>=96))return fail('transition',403)
      const request=own&&to==='requested'&&['private','paused'].includes(state)
      const publish=adminAction&&to==='visible'&&state==='requested'
      const pause=(own||adminAction)&&to==='paused'&&['visible','requested'].includes(state)
      if(!request&&!publish&&!pause)return fail('transition',403)
      const note=typeof body.note==='string'?body.note.trim():''
      if((adminAction&&note.length<4)||note.length>600)return fail('note')
      if(!pause&&body.consent!==true)return fail('consent')
      const source={...row.payload}
      if(request&&body.release!=null){
        if(typeof body.release.headline!=='string'||typeof body.release.teaser!=='string')return fail('invalid')
        source.headline=body.release.headline
        source.teaser=body.release.teaser
      }else if(row.profile?.title){
        source.headline=row.profile.title
        source.teaser=row.profile.description
      }
      const profile=profileFor(source)
      if(!pause&&!profile)return fail('incomplete')
      const logged=[...(row.events||[]),{stage:'ready',at:new Date().toISOString(),actor:me.id,note,visibility:to,
        snapshot:{profile,from:state,to,revision:row.revision,consent:pause?'withdraw':'profile-v1'}}]
      return await commit({visibility:to,profile:profile||{},events:logged})
    }
    if(action==='move'){
      if(!canMove(row,me,body.stage))return fail('transition',403)
      const note=typeof body.note==='string'?body.note.trim():''
      if((!own&&note.length<4)||note.length>600)return fail('note')
      return await commit({stage:body.stage,events:event(body.stage,note)})
    }
    if(!own||!editable(row.stage))return fail('transition',403)
    if(action==='attach'){
      const {category,file}=body
      if(!categories.includes(category)||!(file instanceof File)||file.type!=='application/pdf'||!file.size||file.size>5242880)return fail('size')
      if(await file.slice(0,5).text()!=='%PDF-')return fail('size')
      if((row.upload_count||0)>=18)return fail('limit',429)
      const safe=new File([file],category+'.pdf',{type:'application/pdf'})
      const {file_uri}=await client.asServiceRole.integrations.Core.UploadPrivateFile({file:safe})
      if(!file_uri||/^https?:/i.test(file_uri))throw Error('private')
      return await commit({attachments:{...row.attachments,[category]:{uri:file_uri}},upload_count:(row.upload_count||0)+1})
    }
    if(action==='save'){
      let payload
      try{payload=sanitize(body.payload)}catch{return fail('invalid')}
      if(!payload.company||!payload.project)return fail('invalid')
      const {sector,currency,region,project:title}=payload
      if(sector!==row.sector)return fail('invalid')
      return await commit({payload,title,region,currency,amount:payload.amount||0,valuation:estimateProject(payload)||{},analysis:{}})
    }
    const data=sanitize(row.payload)
    const v=estimateProject(data)
    if(missingFields(data).length||!v)return fail('incomplete')
    if(action==='analyze'){
      if(body.consent!==true||typeof body.lang!=='string'||!Object.hasOwn(reportLanguages,body.lang))return fail('consent')
      return await withVerificationGuard(db,'pm-analysis-'+me.id,async live=>{
        const [latest]=await table.filter({id,...owner},'-updated_date',1)
        if(latest?.revision!==row.revision)return fail('conflict',409)
        if(row.analysis?.method&&row.analysis.lang===body.lang)return ok({row:project(row,false)})
        if((row.ai_count||0)>=4)return fail('limit',429)
        try{
          const analysis=await analyze(client.integrations.Core,analysisMetrics(data,v),body.lang)
          live()
          return await commit({analysis:{...analysis,scenarioValue:Math.round(v.base*(100-analysis.dropPercent))/100},ai_count:(row.ai_count||0)+1})
        }catch{return fail('model',503)}
      })
    }
    if(action==='submit'){
      if(body.consent!==true)return fail('consent')
      if(!row.attachments?.registration?.uri||!row.attachments?.accounts?.uri||data.sector==='property'&&!row.attachments?.collateral?.uri)return fail('documents')
      if((row.events||[]).length>=60)return fail('limit')
      return await commit({stage:'submitted',valuation:v,events:event('submitted','',{payload:data,valuation:v,revision:row.revision,documents:Object.keys(row.attachments),consent:'review-v1'})})
    }
    return fail('invalid')
  }catch{return fail('unavailable',503)}
}
