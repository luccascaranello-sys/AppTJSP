import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-boundary-shell">
          <div className="error-boundary-card">
            <div className="error-boundary-icon">
              <AlertTriangle size={30} strokeWidth={1.7} />
            </div>

            <h2 className="error-boundary-title">Não foi possível exibir esta página</h2>
            <p className="error-boundary-copy">Ocorreu um erro inesperado. Recarregue a aplicação para tentar novamente.</p>

            {import.meta.env.DEV && (
              <pre className="error-boundary-details">
                {this.state.error?.stack}
              </pre>
            )}

            <button
              onClick={() => window.location.reload()}
              className="error-boundary-action"
            >
              <RotateCcw size={16} />
              Recarregar página
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
