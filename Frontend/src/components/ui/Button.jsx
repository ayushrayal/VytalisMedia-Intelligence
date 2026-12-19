import React from "react";

const VARIANTS = {
  primary: "vi-btn--primary",
  secondary: "vi-btn--secondary",
  outline: "vi-btn--secondary",
  ghost: "vi-btn--ghost",
  dark: "vi-btn--dark",
  danger: "vi-btn--danger",
};

/**
 * Button. Variants: primary, secondary (alias outline), ghost, dark, danger. Sizes: sm, md, lg.
 * `style` and `className` are still accepted for page-specific layout.
 */
export const Button = ({
  children,
  type = "button",
  variant = "primary",
  size = "md",
  disabled = false,
  isLoading = false,
  onClick,
  className = "",
  style,
  block = false,
  ...props
}) => {
  const classes = [
    "vi-btn",
    VARIANTS[variant] || VARIANTS.primary,
    size === "sm" ? "vi-btn--sm" : size === "lg" ? "vi-btn--lg" : "",
    block ? "vi-btn--block" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button type={type} disabled={disabled || isLoading} onClick={onClick} className={classes} style={style} aria-busy={isLoading || undefined} {...props}>
      {isLoading ? (
        <>
          <span className="vi-spinner" aria-hidden="true" />
          <span>{typeof children === "string" ? children : "Loading…"}</span>
        </>
      ) : (
        children
      )}
    </button>
  );
};

export default Button;
