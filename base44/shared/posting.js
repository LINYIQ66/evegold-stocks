// Reserve before reading again. Ambiguous writes stay pending for reconciliation.
export async function postWallet(db, account, patch, operation, conditional=false) {
  const {User, WalletPosting} = db
  const {id,updated_date:version} = account
  if (!id || !version) throw Error('Missing wallet version')
  // Scalar fields (such as the last interest day) settle in the same write as the balances.
  const maps=Object.entries(patch).filter(([,value])=>value&&typeof value==='object')
  for (const [,balances] of maps) {
    if (Object.values(balances).some(v=>v!=null && (!Number.isFinite(v)||v<0))) throw Object.assign(Error('Invalid balances'),{notPosted:true})
  }
  const query={account:id,state:'pending'}
  const ticket=await WalletPosting.create({...query,version,operation})
  const batch=conditional&&operation.startsWith('legacySell:')
  const [records,[fresh]]=await Promise.all([
    WalletPosting.filter(query,'created_date',50),User.filter({email:account.email})
  ])
  // Every wallet write changes the account version. An old reservation against the
  // still-current version therefore never moved funds and must not block the account.
  const unwritten=row=>row.id!==ticket.id&&row.version===version&&Date.parse(row.created_date)<Date.now()-15*60000
  const heal=records.length<50&&fresh?.id===id&&fresh.updated_date===version
  if(heal)for(const row of records.filter(unwritten))await WalletPosting.update(row.id,{state:'cancelled'})
  const open=heal?records.filter(row=>!unwritten(row)):records
  // A stale stake reservation cannot write against a newer account version.
  // Retain it for reconciliation. Never ignore another sale, live lock or incomplete query.
  const pending=batch&&records.length<50?open.filter(row=>!(
    row.operation?.startsWith('stake:')&&Date.parse(row.version)<Date.parse(version)&&
    Date.parse(row.created_date)<Date.now()-3600000
  )):open
  if (pending.length!==1 || pending[0].id!==ticket.id || fresh?.id!==id || fresh.updated_date!==version) {
    await WalletPosting.update(ticket.id,{state:'cancelled'})
    throw Object.assign(Error('Wallet busy or changed'),{notPosted:true})
  }
  if(batch){
    // Same single-account API as regular stock trades. Recheck the reservation,
    // account snapshot and exact available balances immediately before writing.
    const latest=await User.get(id)
    const before=account.wallet_balances
    const current=latest?.wallet_balances
    if(latest?.id!==id||latest.updated_date!==version||latest.email!==account.email||
       latest.kyc_status!=='approved'||latest.account_status!==account.account_status||
       !current||Object.keys(before).length!==Object.keys(current).length||
       Object.keys(before).some(k=>current[k]!==before[k])||
       !(Date.now()-Date.parse(ticket.created_date)<60000)){
      await WalletPosting.update(ticket.id,{state:'cancelled'})
      throw Object.assign(Error('Wallet changed'),{notPosted:true})
    }
    try{await User.update(id,patch)}
    catch(error){
      // A definitive validation/permission rejection plus an unchanged version is not a settlement.
      if([400,401,403,405,422].includes(error?.status)){
        const after=await User.get(id)
        if(after?.id===id&&after.updated_date===version){
          await WalletPosting.update(ticket.id,{state:'cancelled'})
          console.error('legacySell rejected',ticket.id,error.status)
          throw Object.assign(error,{notPosted:true})
        }
      }
      throw Object.assign(error,{stage:'single-account'})
    }
  }else await User.update(id,patch) // The platform rejects bulk User updates (405).
  const [saved]=await User.filter({email:account.email})
  if (saved?.id!==id || !saved.updated_date || saved.updated_date===version) throw Error('Unconfirmed version')
  if (Object.entries(patch).some(([field,value])=>typeof value!=='object'&&saved[field]!==value)) throw Error('Unconfirmed field')
  for (const [field,balances] of maps) {
    for (const [key,value] of Object.entries(balances)) {
      if (value!=null && saved[field]?.[key]!==value) throw Error('Unconfirmed balance')
    }
  }
  return {id:ticket.id,finish:()=>WalletPosting.update(ticket.id,{state:'posted'})}
}