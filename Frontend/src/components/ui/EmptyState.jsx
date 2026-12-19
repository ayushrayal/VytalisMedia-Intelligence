import React from "react";
import { Inbox } from "lucide-react";

/** Empty state: icon, title, short explanation and an optional action. */
export const EmptyState = ({
  title = "No data available",
  description = "No records found for the selected date range.",
  icon: CustomIcon,
  action = null,
}) => {
  const Icon = CustomIcon || Inbox;
  return (
    <div className="vi-state" role="status">
      <div className="vi-state__icon">
        <Icon size={22} strokeWidth={1.8} />
      </div>
      <h4 className="vi-state__title">{title}</h4>
      {description && <p className="vi-state__text">{description}</p>}
      {action && <div>{action}</div>}
    </div>
  );
};

export default EmptyState;
