import React from "react";

/**
 * Application-level React Error Boundary.
 * Uses clean light theme styling.
 */
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("[ErrorBoundary] Caught error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            padding: "48px 24px",
            textAlign: "center",
            backgroundColor: "var(--color-background, var(--vi-surface))",
            color: "var(--color-text-primary, var(--vi-text))",
            minHeight: "100vh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <h2 style={{ fontSize: "1.5rem", color: "var(--color-error, var(--vi-negative))", marginBottom: "12px", fontWeight: "700" }}>
            Something went wrong
          </h2>
          <p style={{ color: "var(--color-text-secondary, var(--vi-text-2))", maxWidth: "500px", marginBottom: "24px" }}>
            An unexpected error occurred while rendering the application interface.
          </p>
          <button
            onClick={() => window.location.reload()}
            style={{
              padding: "10px 20px",
              backgroundColor: "var(--color-primary, var(--vi-blue))",
              color: "var(--vi-surface)",
              border: "none",
              borderRadius: "var(--radius-button, 8px)",
              fontWeight: "600",
              cursor: "pointer",
            }}
          >
            Reload Application
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
