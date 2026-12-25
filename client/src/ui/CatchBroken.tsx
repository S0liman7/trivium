import { Component } from 'react';
import type { ReactNode } from 'react';

type Props = { onBroken?: () => void; children: ReactNode };

/**
 * For parts the page can do without, such as the 3D views. When one can't be downloaded or crashes,
 * it is left out, and the page around it goes on.
 */
export class CatchBroken extends Component<Props> {
  override state = { isBroken: false };
  static getDerivedStateFromError = () => ({ isBroken: true });
  override componentDidCatch = () => this.props.onBroken?.();
  override render = () => (this.state.isBroken ? null : this.props.children);
}
