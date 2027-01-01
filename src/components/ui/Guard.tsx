import { Component, type ReactNode } from 'react'
import { Button } from './index'

/** Keeps an error in one part of the screen from taking the rest, and the open project, with it. */
export class Guard extends Component<{ what: string; onClose?: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onClose?.() }
  render() {
    if (!this.state.failed) return this.props.children
    if (this.props.onClose) return null
    return (
      <div role="alert" className="m-3 rounded-xl bg-ground p-4 text-[13px]">
        <p className="font-medium">{this.props.what} stopped working</p>
        <p className="mt-1 text-soft">Your project is not affected.</p>
        <Button size="sm" className="mt-3" onClick={() => this.setState({ failed: false })}>Try again</Button>
      </div>
    )
  }
}
