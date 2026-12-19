import React from "react";

/** Loading placeholder with a soft shimmer (disabled under reduced motion). */
export const Skeleton = ({ width = "100%", height = "20px", borderRadius, style = {} }) => (
  <div className="vi-skeleton" aria-hidden="true" style={{ width, height, ...(borderRadius ? { borderRadius } : null), ...style }} />
);

export default Skeleton;
