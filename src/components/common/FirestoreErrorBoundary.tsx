import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class FirestoreErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[FocusTrace ErrorBoundary]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { operationType?: string; path?: string; error?: string };
        if (parsed.operationType && parsed.error) {
          friendly = `Firestore ${parsed.operationType} on ${parsed.path || 'workspace'}: ${parsed.error}`;
        }
      } catch {
        // Non-JSON runtime error
      }

      return (
        <div className="min-h-screen bg-[#080B12] text-[#F9FAFB] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-xl border border-amber-500/40 bg-[#111827] p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-[#F59E0B]">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h2 className="text-base font-semibold text-white">FocusTrace Recovery Notice</h2>
            </div>
            <p className="text-sm text-[#D1D5DB] leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"
            >
              <RotateCcw className="h-4 w-4" />
              Reload Workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
