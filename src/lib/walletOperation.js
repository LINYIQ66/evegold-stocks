import {base44} from '@/api/base44Client'

export async function walletOperation(action, payload) {
  const {data} = await base44.functions.invoke('walletOperation', {...payload,action})
  if (!data?.success) throw new Error(data?.error || '状态待核对，请勿重复操作')
  return data
}
