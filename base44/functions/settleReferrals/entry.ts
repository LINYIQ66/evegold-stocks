import { createClientFromRequest } from 'npm:@base44/sdk@0.8.71'
import { settleReferral } from '../../shared/referral.js'

// Daily: 30% of invited customers' trading fees, plus the one-time welcome bonuses.
export default async function(req) {
  try {
    const client = createClientFromRequest(req)
    const actor = await client.auth.me().catch(() => null)
    if (!actor) return Response.json({ error: 'Unauthorized' }, { status: 401 })
    if (actor.role !== 'admin') return Response.json({ error: 'Forbidden' }, { status: 403 })
    const db = client.asServiceRole.entities
    const failed = []
    let checked = 0
    let paid = 0
    for (let skip = 0; ; skip += 100) {
      const rows = await db.Referral.filter({ inviter: { $nin: ['', null] } }, 'created_date', 100, skip)
      for (const row of rows) {
        checked++
        // One busy account must not hold up everyone else. It is picked up again on the next run.
        try { paid += await settleReferral(db, row) }
        catch (error) {
          console.error('referral', row.id, error.message)
          failed.push(row.id)
        }
      }
      if (rows.length < 100) break
    }
    return Response.json({ success: failed.length === 0, checked, paid: Math.round(paid * 100) / 100, failed })
  } catch (error) {
    console.error('settleReferrals', error.message)
    return Response.json({ success: false, error: 'Service unavailable' }, { status: 500 })
  }
}