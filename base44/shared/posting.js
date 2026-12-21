// Reserve before reading again. Ambiguous writes stay pending for reconciliation.
export async function postWallet(db, account, patch, operation, conditional=false) {
  const {User, WalletPosting} = db
  const {id,updated_date:version} = account
  if (!id || !version) throw Error('Missing wallet version')
  for (const balances of Object.values(patch)) {
    if (Object.values(balances).some(v=>v!=null && (!Number.isFinite(v)||v<0))) throw Error('Invalid balances')
  }
  const query={account:id,state:'pending'}
  const ticket=await WalletPosting.create({...query,version,operation})
  const batch=conditional&&operation.startsWith('legacySell:')
  const records=await WalletPosting.filter(query,'created_date',batch?50:2)
  // A stale stake reservation cannot write against a newer account version.
  // Retain it for reconciliation. Never ignore another sale, live lock or incomplete query.
  const pending=batch&&records.length<50?records.filter(row=>!(
    row.operation?.startsWith('stake:')&&Date.parse(row.version)<Date.parse(version)&&
    Date.parse(row.created_date)<Date.now()-3600000
  )):records
  const [fresh]=await User.filter({email:account.email})
  if (pending.length!==1 || pending[0].id!==ticket.id || fresh?.id!==id || fresh.updated_date!==version) {
    await WalletPosting.update(ticket.id,{state:'cancelled'})
    throw Object.assign(Error('Wallet busy or changed'),{notPosted:true})
  }
  if(conditional){
    const result=await User.updateMany({id,updated_date:version},{$set:patch})
    if(batch&&result?.updated===0&&result.success===true){
      await WalletPosting.update(ticket.id,{state:'cancelled'})
      throw Object.assign(Error('Wallet version changed'),{notPosted:true})
    }
    if(result?.updated!==1)throw Error('Wallet version changed')
  }else await User.update(id,patch)
  const [saved]=await User.filter({email:account.email})
  if (saved?.id!==id || !saved.updated_date || saved.updated_date===version) throw Error('Unconfirmed version')
  for (const [field,balances] of Object.entries(patch)) {
    for (const [key,value] of Object.entries(balances)) {
      if (value!=null && saved[field]?.[key]!==value) throw Error('Unconfirmed balance')
    }
  }
  return {id:ticket.id,finish:()=>WalletPosting.update(ticket.id,{state:'posted'})}
}
