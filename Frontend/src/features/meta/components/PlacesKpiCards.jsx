import React from "react";
import MetricCard from "../../../components/ui/MetricCard.jsx";
import { Wallet, MapPin, Eye, MousePointer2, Target } from "lucide-react";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";

/**
 * PlacesKpiCards Component.
 * Displays 5 top summary KPI cards for Meta Geographic Metrics with Lucide icons:
 * 1. Total Spend
 * 2. Total Reach
 * 3. Total Impressions
 * 4. Total Clicks
 * 5. Overall Weighted CTR
 */
export const PlacesKpiCards = ({
  totalSpend = 0,
  totalReach = 0,
  totalImpressions = 0,
  totalClicks = 0,
  currency = "INR",
}) => {
  const overallCtr = totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0;

  const cards = [
    {
      title: "Spend",
      value: formatCurrency(totalSpend, currency),
      subtitle: "All regions",
      accentColor: "#16A34A",
      icon: Wallet,
    },
    {
      title: "Reach",
      value: formatNumber(totalReach),
      subtitle: "Unique people",
      accentColor: "#0A84FF",
      icon: MapPin,
    },
    {
      title: "Impressions",
      value: formatNumber(totalImpressions),
      subtitle: "",
      accentColor: "#8B5CF6",
      icon: Eye,
    },
    {
      title: "Clicks",
      value: formatNumber(totalClicks),
      subtitle: "",
      accentColor: "#EC4899",
      icon: MousePointer2,
    },
    {
      title: "CTR",
      value: formatPercentage(overallCtr),
      subtitle: "Clicks ÷ impressions",
      accentColor: "#0A84FF",
      icon: Target,
    },
  ];

  return (
    <div className="vi-grid vi-grid--kpi vi-grid--kpi-balanced">
      {cards.map((card) => (
        <MetricCard key={card.title} title={card.title} value={card.value} subtitle={card.subtitle} icon={card.icon} />
      ))}
    </div>
  );
};

export default PlacesKpiCards;
