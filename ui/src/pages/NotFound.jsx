import { Link } from 'react-router-dom'
import { Icon, Logo } from '../ui'

export default function NotFound() {
  return (
    <div className="nf">
      <div className="nf-card glass">
        <Logo size={30} />
        <div className="nf-code">404<span>.</span></div>
        <h1>This page fell outside the window.</h1>
        <p className="muted">Like a left pointer that moved backward, this link points somewhere that no longer exists.</p>
        <div className="row-gap center">
          <Link to="/" className="btn btn-ghost">Home</Link>
          <Link to="/today" className="btn btn-primary">Today <Icon name="arrow" size={15} /></Link>
        </div>
      </div>
    </div>
  )
}
