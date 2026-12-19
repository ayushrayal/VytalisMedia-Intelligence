import React from "react";
import MetricCard from "../../../components/ui/MetricCard.jsx";
import { UserCheck, UserPlus, TrendingUp, DollarSign, Trophy } from "lucide-react";
import { formatCurrency } from "../../../utils/formatCurrency.js";

/**
 * AudienceKpiCards Component.
 * Dedicated Audience Insight Cards:
 * 1. Total Spend on Male
 * 2. Total Spend on Female
 * 3. Revenue Generated from Male
 * 4. Revenue Generated from Female
 * 5. Best ROAS From Audience
 * 
 * Note: These 5 specialized insight cards are permanent Audience domain metrics
 * and remain independent from generic Customize Fields metric toggles.
 */
export const AudienceKpiCards = ({
  maleSpend = 0,
  femaleSpend = 0,
  maleRevenue = 0,
  femaleRevenue = 0,
  bestRoasSegment = null,
  currency = "INR",
}) => {
  const cards = [
    {
      title: "Spend on men",
      value: formatCurrency(maleSpend, currency),
      subtitle: "Male audience",
      accentColor: "#0A84FF",
      icon: UserCheck,
    },
    {
      title: "Spend on women",
      value: formatCurrency(femaleSpend, currency),
      subtitle: "Female audience",
      accentColor: "#EC4899",
      icon: UserPlus,
    },
    {
      title: "Revenue from men",
      value: formatCurrency(maleRevenue, currency),
      subtitle: "Purchase value",
      accentColor: "#10B981",
      icon: DollarSign,
    },
    {
      title: "Revenue from women",
      value: formatCurrency(femaleRevenue, currency),
      subtitle: "Purchase value",
      accentColor: "#8B5CF6",
      icon: TrendingUp,
    },
    {
      title: "Best ROAS segment",
      value: bestRoasSegment ? `${bestRoasSegment.roas.toFixed(2)}x` : "—",
      subtitle: bestRoasSegment ? `${bestRoasSegment.age} · ${bestRoasSegment.gender}` : "No valid ROAS segment",
      accentColor: "#F59E0B",
      icon: Trophy,
    },
  ];

  return (
    <div className="vi-grid vi-grid--kpi">
      {cards.map((card) => (
        <MetricCard key={card.title} title={card.title} value={card.value} subtitle={card.subtitle} icon={card.icon} />
      ))}
    </div>
  );
};

export default AudienceKpiCards;
