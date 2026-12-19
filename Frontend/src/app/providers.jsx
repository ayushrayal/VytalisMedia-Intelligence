import React from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import ErrorBoundary from "../components/shared/ErrorBoundary.jsx";
import { queryClient } from "../lib/query-client.js";

/**
 * App-level Provider container.
 * Wraps top-level error boundaries and application providers without business logic.
 */
export const Providers = ({ children }) => {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ErrorBoundary>
  );
};

export default Providers;
