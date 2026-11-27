import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || "An unexpected application error occurred.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Suraksh ErrorBoundary caught error:", error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage =
        "Something went wrong while syncing your safety data. You can reload to recover.";
      try {
        const parsed = JSON.parse(this.state.errorMessage) as {
          error?: string;
        };
        if (parsed.error?.includes("Quota exceeded")) {
          friendlyMessage =
            "Daily Firestore free-tier quota exceeded. Quota resets tomorrow.";
        } else if (parsed.error) {
          friendlyMessage = `Cloud sync issue: ${parsed.error}`;
        }
      } catch {
        // Non-JSON error
      }

      return (
        <div className="min-h-screen bg-[#FAF6F0] dark:bg-[#160812] text-[#21121B] dark:text-[#FAF3EB] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-3xl border border-[#E3D6C5] dark:border-[#5B3650] bg-[#FFFFFF] dark:bg-[#220E1C] p-6 space-y-4">
            <h1 className="font-display text-xl font-bold text-[#C81E1E]">
              Suraksh Recovery
            </h1>
            <p className="text-sm text-[#6B5663] dark:text-[#CDB9C4]">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[#3A112F] dark:bg-[#E8C68E] px-4 py-2 text-sm font-semibold text-white dark:text-[#280A20]"
            >
              Reload Suraksh
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
