import { withVerificationGuard } from './verificationGuard.js'

const fields = ['date_of_birth','nationality','contact_number','residential_address','occupation','source_of_funds']
const sources = ['Salary','Inheritance','Investment Income','Business Profit','Other']
const docs = ['passport','ic','drivers_license','proof_of_address']
const reply = error => Response.json({success:false,error})
const confirmed = () => Response.json({success:true})
const clean = v => typeof v === 'string' ? v.trim() : ''
const uncertain = '暂时无法确认实名认证资料是否保存，请刷新账户核对后再试。'

function profilePatch(profile) {
  const patch = {kyc_full_name:clean(profile?.full_name),kyc_status:'pending'}
  if (!patch.kyc_full_name || patch.kyc_full_name.length > 200) return reply('请填写证件上的完整姓名。')
  for (const key of fields) {
    patch[key] = clean(profile?.[key])
    if (!patch[key] || patch[key].length > 1000) return reply('请完整填写个人资料，每项不超过 1000 个字符。')
  }
  const dob = patch.date_of_birth
  const date = Date.parse(dob)
  if (!/^\d{4}-\d\d-\d\d$/.test(dob) || !Number.isFinite(date) ||
      new Date(date).toISOString().slice(0,10) !== dob || date > Date.now()) return reply('请核对出生日期。')
  if (!sources.includes(patch.source_of_funds)) return reply('请从列表选择资金来源。')
  return patch
}

// Base44 disallows bulk User writes. Serialize edits and reviews for the same account.
// Use a single partial write, then confirm persisted fields independently.
export async function saveIdentity(db, actor, body) {
  const review = body.action === 'reviewKyc'
  const userId = review ? body.id : actor.id
  if (!actor.id || !actor.email || actor.account_status === 'suspended' ||
      typeof userId !== 'string' || !userId || (review && actor.role !== 'admin')) return reply('请使用有权限的账户登录。')
  let stage = 'read'
  try {
    return await withVerificationGuard(db, 'kyc:' + userId, async assertLive => {
      const current = await db.User.get(userId)
      if (current?.id !== userId || !current.email || (!review && current.email !== actor.email) ||
          current.account_status === 'suspended') return reply('账户状态已变更，请重新登录。')
      if (current.kyc_status === 'approved') return reply('认证已通过，如需修改资料请联系客服。')
      let patch
      if (review) {
        if (current.kyc_status !== 'pending' || !body.version || current.updated_date !== body.version) {
          return reply('客户资料已更新，请刷新管理页面后重新核对。')
        }
        if (!['approved','rejected'].includes(body.status) || typeof body.notes !== 'string' ||
            !Array.isArray(body.riskTags) || !body.riskTags.every(tag=>typeof tag==='string')) return reply('请核对审核信息。')
        patch = {kyc_status:body.status,kyc_notes:body.notes,risk_tags:body.riskTags}
      } else if (body.documentType !== undefined) {
        const key = body.documentType
        const uri = clean(body.uri)
        if (!docs.includes(key) || !uri || /^(?:https?:|data:|javascript:|\/\/)/i.test(uri) || body.profile !== undefined) {
          return reply('证件类型或私密文件地址无效，请重新上传。')
        }
        patch = {kyc_documents:{...current.kyc_documents,[key]:uri}}
      } else {
        patch = profilePatch(body.profile)
        if (patch instanceof Response) return patch
      }
      assertLive()
      stage = 'write'
      await db.User.update(userId, patch)
      stage = 'readback'
      const saved = await db.User.get(userId)
      if (saved?.id !== userId || saved.email !== current.email) return reply(uncertain)
      for (const [key,value] of Object.entries(patch)) {
        if (key === 'kyc_documents') {
          if (!Object.entries(value).every(([k,v]) => saved.kyc_documents?.[k] === v)) return reply(uncertain)
        } else if (JSON.stringify(saved[key]) !== JSON.stringify(value)) return reply(uncertain)
      }
      return confirmed()
    })
  } catch {
    console.error('identity save failed', stage)
    return reply(stage === 'read' ? '暂时无法读取认证资料，请稍后重试。' : uncertain)
  }
}
