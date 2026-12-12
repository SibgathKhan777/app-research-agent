import { Component, type ReactNode } from "react";
import { ErrorState } from "../components/ui/feedback";

/** Keeps one broken page from blanking the whole app; the shell and navigation stay usable. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  render() {
    if (this.state.error) {
      return <ErrorState what="this page" error={this.state.error} onRetry={() => this.setState({ error: null })} />;
    }
    return this.props.children;
  }
}
