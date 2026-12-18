import React from 'react'
import StatementDesk from '@/components/statement/StatementDesk'

export default function StatementGenerator({users}){
  return <StatementDesk users={users || []}/>
}
