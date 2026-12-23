import { base44 } from '@/api/base44Client'

export async function uploadDocument(file) {
  if (!file || !['image/jpeg','image/png','image/webp','application/pdf'].includes(file.type) ||
      !file.size || file.size>10*1024*1024) throw Error('请选择不超过 10 MB 的 JPG、PNG、WebP 或 PDF')
  const {file_uri} = await base44.integrations.Core.UploadPrivateFile({file})
  if (!file_uri) throw Error('文件保存失败')
  return file_uri
}

export async function signDocument(uri) {
  // Never navigate directly to a URL supplied by an account.
  if (!uri || /^https?:/i.test(uri)) throw Error('历史文件需要重新私密上传')
  const {signed_url} = await base44.integrations.Core.CreateFileSignedUrl({file_uri:uri,expires_in:60})
  const link=new URL(signed_url)
  if (link.protocol!=='https:' || link.username || link.password || link.port) throw Error()
  return link.href
}

export async function openDocument(uri) {
  try {
    window.open(await signDocument(uri),'_blank','noopener,noreferrer')
  } catch {
    window.alert('无法安全预览此文件。历史公开文件需重新私密上传。')
  }
}