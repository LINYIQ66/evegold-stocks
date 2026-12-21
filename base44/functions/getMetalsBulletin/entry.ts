import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67'
import { unzipSync } from 'npm:fflate@0.8.2'
import { sources, interval, refresh, publicFeed } from '../../shared/metalsBulletin.js'

// Guests can only read public data via GET. Only authenticated refreshes may persist a snapshot. The request supplies no provider, URL, article text or account ID.
const cachesByMode = {public: {} as CacheState, member: {} as CacheState}
type CacheState = {memo?: any, pending?: Promise<any>}
async function load(client, member: boolean, memo) {
  const now = Date.now()
  const table = client.entities.MetalsBulletin
  const feed = 'metals-v1'
  let row, prior = memo
  try {
    const rows = await table.filter({feed}, '-updated_date', 1)
    row = rows[0]
    const saved = row && JSON.parse(row.snapshot)
    if (saved && (!prior || saved.at > prior.at)) prior = saved
  } catch {
    console.warn('Bulletin cache unavailable')
  }
  if (prior && now - prior.at < interval) return prior
  const signal = AbortSignal.timeout(8500)
  const get = async (url: string) => {
    const r = await fetch(url, {signal, headers:{'User-Agent':'EVE-MetalsDesk/1.0 (+https://app.evemetal.com/MetalsNews)'}})
    if (!r.ok) throw Error('Source unavailable')
    return r
  }
  const fresh = await refresh(prior, sources(get, unzipSync, now), now)
  if (!member) return fresh
  try {
    const writer = client.asServiceRole.entities.MetalsBulletin
    const snapshot = JSON.stringify(fresh)
    if (row) await writer.update(row.id, {snapshot})
    else await writer.create({feed, snapshot})
  } catch {
    console.warn('Bulletin not persisted')
  }
  return fresh
}

Deno.serve(async (req) => {
  try {
    if (!['GET','POST'].includes(req.method)) return new Response(null,{status:405})
    const client = createClientFromRequest(req)
    const member = req.method==='POST'
    if (member && !await client.auth.me().catch(()=>null)) {
      return Response.json({error:'Unauthorized'}, {status:401})
    }
    const cache = member ? cachesByMode.member : cachesByMode.public
    if (!cache.memo || Date.now()-cache.memo.at >= interval) {
      cache.pending ??= load(client,member,cache.memo).finally(()=>{ cache.pending = undefined })
      cache.memo = await cache.pending
    }
    return Response.json(publicFeed(cache.memo, Date.now()), {headers:{'Cache-Control':member?'no-store':'public, max-age=30'}})
  } catch {
    return Response.json({error:'News temporarily unavailable'}, {status:503})
  }
})
