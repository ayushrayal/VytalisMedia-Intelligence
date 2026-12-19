import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { getUserFriendlyErrorMessage } from "../../utils/error.js";

/** Error state with a plain-language message and a retry action. */
export const ErrorState = ({ title = "Couldn't load this data", message = "Unable to load data. Please try again.", onRetry }) => {
  const safeMessage = getUserFriendlyErrorMessage(message);
  return (
    <div className="vi-state vi-state--error" role="alert">
      <div className="vi-state__icon">
        <AlertTriangle size={21} strokeWidth={2} />
      </div>
      <h4 className="vi-state__title">{title}</h4>
      <p className="vi-state__text">{safeMessage}</p>
      {onRetry && (
        <button type="button" className="vi-btn vi-btn--secondary vi-btn--sm" onClick={onRetry}>
          <RotateCcw size={14} /> Try again
        </button>
      )}
    </div>
  );
};

export default ErrorState;
