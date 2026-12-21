export const personal=['alias','bio','region','city','languages','profession','experience','focus','horizon','style']
export const corporate=['legalName','tradeName','registration','jurisdiction','founded','industry','website','office','representative','representativeTitle','signatory','businessEmail','businessPhone','businessScope']
function clean(s,n){
  if(typeof s!=='string'||s.length>n||/[\u0000-\u0008\u000b-\u001f\u202a-\u202e]/.test(s))throw Error('text')
  return s.trim()
}
function profile(input){
  const type=input?.type==='company'?'company':'personal'
  const fields=type==='company'?[...personal,...corporate]:personal
  const details={type}
  for(const k of fields)details[k]=clean(input[k]??'',k==='alias'?32:k==='bio'||k==='businessScope'?500:160)
  if(!details.alias||/@|https?:|\d{7}/i.test(details.alias))throw Error('alias')
  if(type==='company'&&(!details.legalName||!details.registration||!details.representative||!details.jurisdiction))throw Error('company')
  if(details.businessEmail&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(details.businessEmail))throw Error('email')
  if(details.founded&&(!/^\d{4}-\d\d-\d\d$/.test(details.founded)||!Number.isFinite(Date.parse(details.founded))||Date.parse(details.founded)>Date.now()))throw Error('date')
  return details
}
function jpeg(value){
  if(!value)return ''
  if(typeof value!=='string'||value.length>94000||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('image')
  const raw=atob(value.split(',')[1])
  if(!raw.endsWith('\xff\xd9'))throw Error('image')
  // Accept only small baseline JPEGs with no EXIF, ICC, embedded comments or external links.
  const word=i=>raw.charCodeAt(i)*256+raw.charCodeAt(i+1)
  let valid=false
  for(let i=2;i<raw.length-4;){
    if(raw.charCodeAt(i)!==255)throw Error('jpeg')
    const tag=raw.charCodeAt(i+1),size=word(i+2)
    if(size<2||i+2+size>raw.length||![224,219,192,196,218,221].includes(tag))throw Error('jpeg')
    if(tag===192)valid=word(i+5)>0&&word(i+7)>0&&Math.max(word(i+5),word(i+7))<=1280
    if(tag===218&&valid)return value
    i+=size+2
  }
  throw Error('image')
}

export async function members(db,actor,input){
  const owner=actor?.id,admin=actor?.role==='admin',fail={success:false,code:'invalid'}
  if(!owner||actor.account_status==='suspended')return fail
  const {action,id}=input
  const profiles=db.MemberProfile,posts=db.MemberPost
  const mine=async()=> (await profiles.filter({owner},'-updated_date',1))[0]
  const view=p=>({id:p.id,alias:p.alias,topic:p.topic,body:p.body,picture:p.picture,parent:p.parent==='root'?'':p.parent,
    created:p.created_date,state:p.state,mine:p.owner===owner})
  if(action==='profile'){
    const row=await mine()
    return {success:true,details:row?.details||{},version:row?.updated_date||null}
  }
  if(action==='save'){
    const row=await mine()
    if((row?.updated_date||null)!==input.version)return {success:false,code:'changed'}
    let details
    try{details=profile(input.details)}catch{return fail}
    if(row){
      const result=await profiles.updateMany({id:row.id,owner,updated_date:row.updated_date},{$set:{details}})
      if(result.updated!==1)return {success:false,code:'changed'}
    }else await profiles.create({owner,details})
    return members(db,actor,{action:'profile'})
  }
  if(action==='feed'||action==='mine'||action==='queue'||action==='comments'){
    const offset=Number.isSafeInteger(input.offset)&&input.offset>=0&&input.offset<=5000?input.offset:0
    if(action==='queue'&&!admin)return fail
    let where={state:'published',parent:'root'}
    if(action==='comments'){
      if(!id||(await posts.get(id))?.state!=='published')return fail
      where={state:'published',parent:id}
    }
    if(action==='mine')where={owner,state:{$in:['pending','published']}}
    if(action==='queue')where={state:'pending'}
    const list=await posts.filter(where,'-created_date',11,offset)
    return {success:true,list:list.slice(0,10).map(view),more:list.length>10}
  }
  if(action==='publish'){
    const details=(await mine())?.details
    if(!details?.alias)return {success:false,code:'needProfile'}
    const recent=await posts.filter({owner},'-created_date',10)
    if(recent.length===10&&Date.now()-Date.parse(recent[9].created_date)<60000)return {success:false,code:'slow'}
    let entry
    try{
      const parent=clean(input.parent??'',80)
      const body=clean(input.body, parent?600:2500)
      const topic=clean(input.topic??'',20).toUpperCase()
      if(!body||topic&&!/^[A-Z0-9.-]+$/.test(topic))return fail
      if(parent){
        const post=await posts.get(parent)
        if(post?.parent!=='root'||post?.state!=='published')return fail
      }
      entry={owner,alias:details.alias,topic,parent:parent||'root',body,picture:parent?'':jpeg(input.picture),state:'pending'}
    }catch{return fail}
    await posts.create(entry)
    return {success:true}
  }
  if(action==='remove'||action==='approve'){
    if(!id||typeof id!=='string'||action==='approve'&&!admin)return fail
    const post=await posts.get(id)
    if(!post||!admin&&post.owner!==owner||post.state==='removed')return fail
    if(action==='approve'&&(post.state!=='pending'||post.parent!=='root'&&(await posts.get(post.parent))?.state!=='published'))return fail
    const changes=action==='approve'?{state:'published'}:{state:'removed',body:'',picture:''}
    const result=await posts.updateMany({id,state:post.state},{$set:changes})
    return {success:result.updated===1}
  }
  return fail
}
