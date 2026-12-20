import {base44} from '@/api/base44Client'

export async function walletOperation(action, payload) {
  const {data} = await base44.functions.invoke('walletOperation', {...payload,action}).catch(error=>{
    if (action !== 'kyc' && action !== 'reviewKyc') throw error
    const status = error?.response?.status || error?.status
    if (status === 401 || status === 403) throw Error('请重新登录后再提交认证资料。')
    if (status === 409) throw Error('认证资料正在更新，请稍后刷新核对。')
    throw Error('暂时无法确认保存结果，请刷新账户核对认证资料。')
  })
  if (!data?.success) {
    const error = new Error(data?.error || '状态待核对，请勿重复操作')
    error.review = data?.review !== false
    error.reference = data?.reference
    throw error
  }
  return data
}
