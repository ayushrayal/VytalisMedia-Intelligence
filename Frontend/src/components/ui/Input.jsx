import React, { useId, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

/** Text input with label, required marker, error text and a show/hide toggle for passwords. */
export const Input = ({ label, type = "text", value, onChange, placeholder = "", error, required = false, className = "", style, id, hint, ...props }) => {
  const autoId = useId();
  const inputId = id || autoId;
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = type === "password";
  const inputType = isPassword ? (showPassword ? "text" : "password") : type;
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;

  const input = (
    <input
      id={inputId}
      type={inputType}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      required={required}
      aria-invalid={error ? true : undefined}
      aria-describedby={describedBy}
      className={`vi-input${error ? " vi-input--error" : ""} ${className}`.trim()}
      style={style}
      {...props}
    />
  );

  return (
    <div className="vi-field">
      {label && (
        <label className="vi-label" htmlFor={inputId}>
          {label}
          {required && <span className="vi-label__req" aria-hidden="true">*</span>}
        </label>
      )}
      {isPassword ? (
        <div className="vi-input-wrap">
          {input}
          <button
            type="button"
            className="vi-input-wrap__icon-btn"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            title={showPassword ? "Hide password" : "Show password"}
          >
            {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        </div>
      ) : (
        input
      )}
      {error && (
        <span className="vi-field__error" id={`${inputId}-error`}>
          {error}
        </span>
      )}
      {!error && hint && (
        <span className="vi-field__hint" id={`${inputId}-hint`}>
          {hint}
        </span>
      )}
    </div>
  );
};

export default Input;
