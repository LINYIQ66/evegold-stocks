import React from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import WithdrawFlow from './WithdrawFlow'
import { useWithdrawCopy } from './withdrawCopy'

export default function WithdrawDialog({ isOpen, onClose, onDone, user }) {
  const w = useWithdrawCopy()
  const [locked, setLocked] = React.useState(false)
  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open && !locked) onClose() }}>
      <DialogContent
        onInteractOutside={event => event.preventDefault()}
        className="flex h-[100dvh] max-w-none flex-col gap-0 overflow-hidden border-0 p-0 sm:h-auto sm:max-h-[90dvh] sm:max-w-md sm:rounded-2xl"
      >
        <DialogTitle className="px-5 pb-1 pt-5 text-lg text-desk-navy">{w('title')}</DialogTitle>
        <DialogDescription className="sr-only">{w('holdNote')}</DialogDescription>
        <WithdrawFlow user={user} onClose={onClose} onDone={onDone} onBusy={setLocked} />
      </DialogContent>
    </Dialog>
  )
}