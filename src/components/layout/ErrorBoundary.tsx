import React from 'react';

export interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Top-level React error boundary that keeps workspace failures recoverable
 * without blanking the entire page.
 */
export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Unhandled workspace error:', error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  private handleReload = () => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (this.state.error) {
      return (
        <main className="error-boundary-shell" role="alert">
          <div className="error-boundary-card">
            <h1>Something went wrong</h1>
            <p>
              GardenBeaver hit an unexpected rendering error. Your saved project data in this
              browser is preserved.
            </p>
            <pre className="error-boundary-detail">{this.state.error.message}</pre>
            <div className="error-boundary-actions">
              <button
                type="button"
                className="hud-btn primary"
                onClick={this.handleReload}
              >
                Reload Workspace
              </button>
              <button
                type="button"
                className="hud-btn"
                onClick={this.handleReset}
              >
                Try Again
              </button>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
