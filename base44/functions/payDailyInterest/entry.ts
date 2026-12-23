import { postWallet } from '../../shared/posting.js'
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.67';

// 4% annual interest, paid daily
const ANNUAL_RATE = 0.04;
const DAILY_RATE = ANNUAL_RATE / 365;

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const actor = await base44.auth.me().catch(() => null);
    if (!actor || actor.role !== 'admin') return Response.json({error:'Forbidden'}, {status:403});

    // Fetch all users (paginated)
    let allUsers = [];
    let hasMore = true;
    let skip = 0;
    while (hasMore) {
      const batch = await base44.asServiceRole.entities.User.list('-created_date', 100);
      allUsers = allUsers.concat(batch);
      hasMore = batch.length === 100;
      if (hasMore) {
        // User.list doesn't support skip; break if we hit exactly 100 to avoid infinite loop
        break;
      }
    }

    let totalInterestPaid = 0;
    let usersPaid = 0;
    const records = [];
    const skipped = [];

    const today = new Date().toISOString().slice(0,10);
    for (const user of allUsers) {
      if (!user.updated_date || user.last_interest_day === today) continue;
      // Admin-only risk tag: no interest accrues while it is present.
      if (user.risk_tags?.includes('暂停计息')) continue;
      const balances = user.wallet_balances || {};
      const locked = user.locked_balances || {};

      // A withdrawal hold has already left the free balance, so it is not deducted a second time.
      const withdrawing = { USD: 0, USDT: 0 };
      if (user.email && (balances.frozen_usd > 0 || balances.frozen_usdt > 0)) {
        const holds = await base44.asServiceRole.entities.FundRequest.filter({ user_email: user.email, request_type: 'withdrawal', funds_held: true }, '-created_date', 500);
        for (const row of holds) if (row.asset in withdrawing && row.amount > 0) withdrawing[row.asset] += row.amount;
      }
      // Available balance = total - frozen - locked
      const usdAvailable = (balances.usd || 0) - Math.max(0, (balances.frozen_usd || 0) - withdrawing.USD) - (locked.usd || 0);
      // Staking already removes principal from the free wallet. Do not deduct
      // that same principal twice when applying the existing idle-balance rule.
      let staked=0
      if(locked.usdt>0 && balances.usdt>0 && user.email){
        const rows=await base44.asServiceRole.entities.Stake.filter({user_email:user.email,asset:'USDT',status:'active',ledger_verified:true},'-created_date',500)
        staked=rows.reduce((n,r)=>Number.isFinite(r.amount)&&r.amount>0?n+r.amount:n,0)
      }
      const usdtAvailable = (balances.usdt || 0) - Math.max(0, (balances.frozen_usdt || 0) - withdrawing.USDT) - Math.max(0,(locked.usdt || 0)-staked);

      const interestUsd = usdAvailable > 0 ? usdAvailable * DAILY_RATE : 0;
      const interestUsdt = usdtAvailable > 0 ? usdtAvailable * DAILY_RATE : 0;

      // Skip if both are below $0.01
      if (interestUsd < 0.01 && interestUsdt < 0.01) continue;

      // Update wallet balances
      const newBalances = { ...balances };
      if (interestUsd >= 0.01) {
        newBalances.usd = (balances.usd || 0) + interestUsd;
      }
      if (interestUsdt >= 0.01) {
        newBalances.usdt = (balances.usdt || 0) + interestUsdt;
      }

      // The paid day is saved together with the balance, so a rerun never pays twice.
      // One busy or failed account must not stop everyone else's interest.
      try {
      const posting = await postWallet(base44.asServiceRole.entities, user,
        {wallet_balances:newBalances,last_interest_day:today}, 'interest:'+today);

      // Create transaction record for USD interest
      if (interestUsd >= 0.01) {
        await base44.asServiceRole.entities.Transaction.create({
          transaction_type: "interest", reference_id: posting.id,
          user_email: user.email,
          asset: "USD",
          amount_usd: interestUsd,
          status: "completed",
          description: `每日利息 | 可用余额 $${usdAvailable.toFixed(2)} × ${ANNUAL_RATE * 100}% ÷ 365 = $${interestUsd.toFixed(4)}`
        });
        totalInterestPaid += interestUsd;
        records.push({ email: user.email, asset: 'USD', amount: interestUsd, principal: usdAvailable });
      }

      // Create transaction record for USDT interest
      if (interestUsdt >= 0.01) {
        await base44.asServiceRole.entities.Transaction.create({
          transaction_type: "interest", reference_id: posting.id,
          user_email: user.email,
          asset: "USDT",
          amount_usd: interestUsdt,
          status: "completed",
          description: `每日利息 | 可用余额 $${usdtAvailable.toFixed(2)} × ${ANNUAL_RATE * 100}% ÷ 365 = $${interestUsdt.toFixed(4)}`
        });
        totalInterestPaid += interestUsdt;
        records.push({ email: user.email, asset: 'USDT', amount: interestUsdt, principal: usdtAvailable });
      }

      await posting.finish();
      usersPaid++;
      } catch (error) {
        console.error('interest', user.id, error.message);
        skipped.push({ email: user.email, review: !error?.notPosted });
      }
    }

    // A non-success status keeps skipped accounts visible in the run history.
    return Response.json({
      success: skipped.length === 0,
      skipped,
      usersPaid,
      totalInterestPaid: totalInterestPaid.toFixed(4),
      totalRecords: records.length,
      records: records.slice(0, 50),
      rate: `${(ANNUAL_RATE * 100).toFixed(1)}% APY / 365 days`,
      timestamp: new Date().toISOString()
    }, { status: skipped.length ? 500 : 200 });
  } catch (error) {
    console.error('Error paying daily interest:', error);
    return Response.json({ success: false, error: 'Service unavailable. Please check status before retrying.' }, { status: 500 });
  }
});