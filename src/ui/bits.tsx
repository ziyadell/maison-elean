import { useRef, type ReactNode } from 'react'
import gsap from 'gsap'
import raw from '../brand/mark.svg?raw'

export const markFile = raw.replace(/fill="#260307"/, 'fill="#f3ecdd" width="2604" height="349"')
const mark = raw.replace(/<\?xml.*?\?>/s, '').replace(/<title>.*?<\/title>/s, '').replace(/fill="(?!none)[^"]*"/g, 'fill="currentColor"').replace('<svg', '<svg aria-hidden="true" focusable="false"')
/** the supplied wordmark, coloured by its surroundings */
export const Mark = ({ className }: { className?: string }) => <span className={className} dangerouslySetInnerHTML={{ __html: mark }} />

export function Chars({ children }: { children: string }) {
  return (<><span className="sr">{children}</span><span aria-hidden="true">{children.split(' ').map((w, i) => (
    <span key={i} style={{ whiteSpace: 'nowrap', display: 'inline-block' }}>{[...w].map((c, k) => <span className="ch" key={k}><i className="soft">{c}</i><i className="crisp">{c}</i></span>)}{i < children.split(' ').length - 1 ? '\u00a0' : ''}</span>
  ))}</span></>)
}

const flat = 'M0 6 C 30 6 70 6 100 6', slack = 'M0 6 C 30 15 70 15 100 6'
interface LineProps { children: ReactNode; onClick?: () => void; href?: string; className?: string; label?: string; pressed?: boolean; disabled?: boolean }
/** a control hangs from one thread, touching it plucks the thread */
export function Line({ children, onClick, href, className = '', label, pressed, disabled }: LineProps) {
  const a = useRef<SVGPathElement>(null), b = useRef<SVGPathElement>(null)
  const pluck = () => { const t = [a.current, b.current]; gsap.killTweensOf(t); gsap.timeline().to(t, { attr: { d: slack }, duration: 0.22, ease: 'power2.out' }).to(t, { attr: { d: flat }, duration: 1.3, ease: 'elastic.out(1.1,.28)' }) }
  const inner = <>{children}<svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true"><path ref={a} d={flat} /><path ref={b} className="glint" d={flat} /></svg></>
  const p = { className: `line ${className}`, onPointerEnter: pluck, onFocus: pluck, 'aria-label': label }
  return href ? <a {...p} href={href} onClick={(e) => { if (onClick) { e.preventDefault(); onClick() } }}>{inner}</a> : <button type="button" {...p} aria-pressed={pressed} disabled={disabled} onClick={onClick}>{inner}</button>
}
