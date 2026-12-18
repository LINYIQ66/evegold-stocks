// Time out the UI wait only. Never retry a financial operation.
export async function receipt(request, invoke, lookup, delay=8000) {
  let timer
  const pause=()=>new Promise(resolve=>{timer=setTimeout(()=>resolve(null),delay)})
  const response=Promise.resolve().then(()=>invoke(request)).then(r=>r?.data).catch(()=>null)
  try {
    const data=await Promise.race([response,pause()])
    clearTimeout(timer)
    if (data && !data.review) return data
    const read=async()=>{
      for(let i=0;i<3;i++){
        if(i) await new Promise(resolve=>setTimeout(resolve,1500))
        const row=await lookup(request)
        if(row && (request.action==='borrow' ? row.status==='active' && row.request_id===request.requestId && row.principal===request.principal && row.symbol===request.symbol && row.currency===request.currency : row.id===request.id && row.status==='repaid')) return {success:true}
      }
      return null
    }
    const result=await Promise.race([read().catch(()=>null),pause(),response.then(r=>r && !r.review?r:new Promise(()=>{}))])
    return result || {review:true,error:'尚未确认结果，请刷新借据和余额，勿重复提交。'}
  } finally {clearTimeout(timer)}
}
