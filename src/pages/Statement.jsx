import React from 'react'
import {useLocation} from 'react-router-dom'
import StatementDesk from '@/components/statement/StatementDesk'

export default function Statement(){
  const {search}=useLocation()
  const query=new URLSearchParams(search)
  return <StatementDesk key={search} initial={{email:query.get('user_email'),start:query.get('start_date'),end:query.get('end_date')}}/>
}
