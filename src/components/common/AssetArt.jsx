import React, {useId} from 'react'

const tones={
  Trading:['#fff6ad','#ffb02e','#bc5308'], Physical:['#fff9d2','#efb755','#925019'],
  Wallet:['#aafff6','#16cbbb','#036370'], USStocks:['#b2eaff','#478aff','#3339ac'],
  Lending:['#eddcff','#a98cff','#4c32a2'], Staking:['#ffd9d3','#ff8972','#b23464']
}

export default function AssetArt({page='Trading',size=60}){
  const id=useId().replaceAll(':','')
  const [light,mid,dark]=tones[page]||tones.Trading
  const fill='url(#'+id+')'
  const block=(x,y,w,h,d,key)=> <g key={key} transform={'translate('+x+' '+y+')'}>
    <path d={`M0 0l${w} ${w*.43}v${h}L0 ${h}Z`} fill={fill}/>
    <path d={`M${w} ${w*.43}l${d} ${-d*.5}v${h}l${-d} ${d*.5}Z`} fill={dark}/>
    <path d={`M0 0l${d} ${-d*.5}l${w} ${w*.43}l${-d} ${d*.5}Z`} fill={light} stroke="#fff" strokeOpacity=".6"/>
  </g>
  const coin=(x,y,r,key)=><g key={key} transform={'translate('+x+' '+y+')'}>
    <ellipse rx={r} ry={r*.45} cy="7" fill={dark}/>
    <path d={`M-${r} 0h${r*2}v7Q0 ${r} -${r} 7Z`} fill={fill}/>
    <ellipse rx={r} ry={r*.45} fill={light} stroke={mid}/>
    <ellipse rx={r*.72} ry={r*.31} fill={fill}/>
  </g>
  return <svg aria-hidden="true" className="asset-art" width={size} height={size} viewBox="0 0 120 120">
    <defs><linearGradient id={id} x2="1" y2=".25"><stop stopColor={dark}/><stop offset=".32" stopColor={mid}/><stop offset=".51" stopColor={light}/><stop offset=".76" stopColor={mid}/><stop offset="1" stopColor={dark}/></linearGradient></defs>
    <ellipse cx="60" cy="94" rx="50" ry="15" fill={dark} opacity=".12"/>
    {page==='USStocks'? [28,45,68].map((h,i)=>block(10+31*i,89-h-5*i,17,h,17,i)):
     page==='Physical'? <>{block(6,66,51,16,23)}{block(33,52,51,16,23)}{block(20,40,51,16,23)}</>:
     page==='Wallet'? <>{block(12,39,70,42,24)}<path d="M20 54l33 14" stroke="white" strokeWidth="5"/>{coin(84,78,25)}</>:
     page==='Lending'? <>{[0,1,2].map(i=>block(14,64-i*18,48,10,43,i))}</>:
     page==='Staking'? <>{[0,1,2,3,4].map(i=>coin(46,80-i*11,34,i))}{coin(85,83,24)}</>:
     <>{block(10,64,50,16,28)}{[0,1,2].map(i=>coin(77,66-i*13,30,i))}</>}
  </svg>
}

export function GoldOrbit(){
  return <div className="eve-orbit" aria-hidden="true">
    <div className="eve-mint">
      {Array.from({length:11},(_,i)=><i key={i} style={{transform:'translateZ('+(i-5)*1.3+'px)'}}/>)}
      <b>E</b><b>E</b>
    </div>
  </div>
}
