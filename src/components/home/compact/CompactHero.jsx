import '@/components/common/Desk.css'
import './cinema.css'
import '@/components/common/liquidGlass.css'
import React from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import PlatformFilm from './PlatformFilm'
import bullion from './media/bullion'
import district from './media/district'

export default function CompactHero({ copy, company }) {
  return (
    <section className="eve-cinema">
      <img src={company ? district : bullion} alt="" fetchPriority="high" />
      <div className="eve-cinema-inner">
        <div className={company ? undefined : 'eve-cinema-copy lg-glass'}>
          <div className="eve-cinema-label">{company?.eyebrow ?? 'EVE FINANCE'}</div>
          <h1>{company?.title ?? copy.title}</h1>
          <p>{company?.intro ?? copy.sub}</p>
          <div className="eve-cinema-actions">
            <Link to={company ? '/Home' : '/Trading'}>
              {company ? company.venuesLink : copy.prices}<ArrowRight size={16} />
            </Link>
            <PlatformFilm copy={copy} />
          </div>
        </div>
      </div>
    </section>
  )
}