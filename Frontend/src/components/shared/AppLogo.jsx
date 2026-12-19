import React from "react";
import viLogo from "../../assets/vilogo.png";

/**
 * Vytalis logo: the V mark in a dark rounded tile, with an optional word mark.
 * @param {"sm"|"md"|"lg"} size
 * @param {boolean} markOnly  show the tile only (collapsed sidebar, mobile header)
 * @param {"dark"|"light"} tone  "light" for use on coloured backgrounds
 */
export const AppLogo = ({ size = "md", markOnly = false, tone = "dark" }) => {
  const classes = ["vi-logo", size === "lg" ? "vi-logo--lg" : "", tone === "light" ? "vi-logo--light" : ""].filter(Boolean).join(" ");
  return (
    <span className={classes}>
      <span className="vi-logo__mark">
        <img src={viLogo} alt={markOnly ? "Vytalis Intelligence" : ""} />
      </span>
      {!markOnly && (
        <span className="vi-logo__text">
          <span className="vi-logo__name">Vytalis</span>
          <span className="vi-logo__tag">Intelligence</span>
        </span>
      )}
    </span>
  );
};

export default AppLogo;
