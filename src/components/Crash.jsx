import { Component } from 'react'

// Without this, one screen that fails to load or draw would leave the whole app blank.
export default class Crash extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidUpdate(prev) {
    if (this.state.failed && prev.path !== this.props.path) this.setState({ failed: false })
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="screen" role="alert" style={{ justifyContent: 'center', textAlign: 'center' }}>
        <div className="title">This screen didn’t open</div>
        <p className="small muted">Your diary is safe. Check your connection and try again.</p>
        <button className="btn btn-primary" onClick={() => window.location.reload()}>Try again</button>
      </div>
    )
  }
}
