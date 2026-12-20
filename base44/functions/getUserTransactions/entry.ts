import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

import { customerTransaction } from '../../shared/statement.js'

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user?.email || user.account_status === 'suspended') {
      return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Fetch all transactions for this user using service role to bypass RLS quirks
    // Matches both user_email and created_by fields
    const all = async query => {
      const rows = []
      const seen = new Set()
      for (;;) {
        const page = await base44.asServiceRole.entities.Transaction.filter(query, '-created_date', 500, rows.length)
        if (!Array.isArray(page) || (page.length && seen.has(page[0].id))) throw Error('Invalid page')
        if (page.length) seen.add(page[0].id)
        rows.push(...page)
        if (page.length < 500) return rows
      }
    }
    const [byEmail, byCreator, byId] = await Promise.all([
      all({user_email:user.email}), all({created_by:user.email}), user.id ? all({created_by_id:user.id}) : []
    ])

    // Merge and deduplicate by id
    const txMap = new Map();
    [...byEmail, ...byCreator, ...byId].filter(tx=>tx.user_email ? tx.user_email===user.email : (tx.created_by===user.email || (user.id && tx.created_by_id===user.id))).forEach(tx => txMap.set(tx.id, tx));
    const transactions = Array.from(txMap.values())
      .sort((a, b) => new Date(b.created_date) - new Date(a.created_date));

    return Response.json({ transactions: transactions.map(customerTransaction) });
  } catch (error) {
    return Response.json({ error: 'Service unavailable. Please check status before retrying.' }, { status: 500 });
  }
});