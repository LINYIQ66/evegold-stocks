// Keep the reservation short. Never place RPC calls inside the write section.
// Concurrent requests may both lose the claim. Retrying only repeats verification.
export async function withVerificationGuard(db, resource, run) {
  const guards = db.VerificationGuard
  const until = Date.now() + 60000
  const ticket = await guards.create({ resource, expires_at: new Date(until).toISOString() })
  if (!ticket?.id) throw Error('guard unavailable')
  try {
    const active = await guards.filter({ resource, expires_at: { $gt: new Date().toISOString() } }, 'created_date', 2)
    if (active.length !== 1 || active[0].id !== ticket.id) {
      return Response.json({ success: false, error: '正在核验，请稍后重试' }, { status: 409 })
    }
    return await run(() => {
      if (Date.now() >= until - 10000) throw Error('guard expired')
    })
  } finally {
    await guards.delete(ticket.id).catch(() => {})
  }
}
