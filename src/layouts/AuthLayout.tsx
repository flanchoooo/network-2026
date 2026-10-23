import { ArrowUpRight, ShieldCheck, Globe2 } from 'lucide-react'
import { Outlet, Link } from 'react-router-dom'
import { Brand } from '../components/Brand'
export function AuthLayout() {
  return (
    <main className="auth-layout">
      <aside className="auth-story">
        <Link to="/login" aria-label="Network Connection sign in">
          <Brand />
        </Link>
        <div className="story-content">
          <span className="story-kicker">
            <span /> CONNECTING PEOPLE. MOVING POSSIBILITIES.
          </span>
          <h1>
            A world closer.
            <br />A better way
            <br />
            to connect.
          </h1>
          <p>
            Your people, your branch, your everyday work.
            <br className="desktop-break" /> All connected in one secure workspace.
          </p>
          <div className="connection-art" aria-hidden="true">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <div className="orbit orbit-three" />
            <span className="orbit-dot dot-one" />
            <span className="orbit-dot dot-two" />
            <div className="connection-center">
              <Globe2 size={44} strokeWidth={1} />
            </div>
            <span className="art-label label-one">CONNECTED</span>
            <span className="art-label label-two">
              ACROSS BORDERS <ArrowUpRight size={14} />
            </span>
          </div>
        </div>
        <div className="story-footer">
          <span>Network Connection</span>
          <span>
            <ShieldCheck size={15} /> Built on trust
          </span>
        </div>
      </aside>
      <section className="auth-main">
        <div className="auth-mobile-brand">
          <Brand />
        </div>
        <div className="auth-form-wrap">
          <Outlet />
        </div>
        <footer>
          © {new Date().getFullYear()} Network Connection<span className="footer-dot">·</span>Your
          connection matters.
        </footer>
      </section>
    </main>
  )
}
