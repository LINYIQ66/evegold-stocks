import {base44} from '@/api/base44Client'
export async function callMember(action,params={}){
  const {data}=await base44.functions.invoke('memberCenter',{action,...params})
  if(!data?.success)throw Error(data?.code||'failed')
  return data
}

export async function resizePost(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('imageError')
  const bmp=await createImageBitmap(file)
  try{
    const canvas=document.createElement('canvas')
    for(const max of [1120,840,640,480,320]){
      const ratio=Math.min(1,max/Math.max(bmp.width,bmp.height))
      canvas.width=Math.max(1,Math.round(bmp.width*ratio))
      canvas.height=Math.max(1,Math.round(bmp.height*ratio))
      const ctx=canvas.getContext('2d')
      ctx.fillStyle='white'
      ctx.fillRect(0,0,canvas.width,canvas.height)
      ctx.drawImage(bmp,0,0,canvas.width,canvas.height)
      const jpeg=canvas.toDataURL('image/jpeg',.78)
      if(jpeg.length<=94000)return jpeg
    }
    throw Error('imageError')
  }finally{bmp.close()}
}
