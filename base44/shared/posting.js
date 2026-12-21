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
  const pending=await WalletPosting.filter(query,'created_date',2)
  const [fresh]=await User.filter({email:account.email})
  if (pending.length!==1 || pending[0].id!==ticket.id || fresh?.id!==id || fresh.updated_date!==version) {
    await WalletPosting.update(ticket.id,{state:'cancelled'})
    throw Error('Wallet busy or changed')
  }
  if(conditional){
    const result=await User.updateMany({id,updated_date:version},{$set:patch})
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
