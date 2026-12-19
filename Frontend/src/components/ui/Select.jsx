import React, { useId } from "react";
import ViSelect from "./vi-select.jsx";

/**
 * Labelled select for forms, rendered with the themed listbox.
 * onChange still receives an event-like object ({ target: { value } }) so existing callers keep working.
 */
export const Select = ({ label, value, onChange, options = [], placeholder = "Select an option", error, className = "", id, disabled, name }) => {
  const autoId = useId();
  const selectId = id || autoId;
  const handle = (v) => {
    const evt = { target: { value: v, name }, currentTarget: { value: v, name } };
    onChange?.(evt);
  };
  return (
    <div className={`vi-field ${className}`.trim()}>
      {label && (
        <label className="vi-label" htmlFor={selectId}>
          {label}
        </label>
      )}
      <ViSelect
        id={selectId}
        variant="field"
        value={value ?? ""}
        onChange={handle}
        options={options}
        placeholder={placeholder}
        invalid={Boolean(error)}
        disabled={disabled}
        ariaLabel={typeof label === "string" ? label : undefined}
      />
      {error && <span className="vi-field__error">{error}</span>}
    </div>
  );
};

export default Select;
