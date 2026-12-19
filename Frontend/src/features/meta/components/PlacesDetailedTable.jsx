import React, { useState, useEffect, useMemo } from "react";
import Pagination from "../../../components/ui/Pagination.jsx";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";

/**
 * PlacesDetailedTable Component.
 * Full detailed geographic table with frontend sorting, rows-per-page selector (10, 25, 50),
 * proper pagination, and responsive horizontal scrolling.
 */
export const PlacesDetailedTable = ({ data = [], currency = "INR" }) => {
  const [sortField, setSortField] = useState("spend");
  const [sortOrder, setSortOrder] = useState("desc");

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Reset pagination to page 1 whenever underlying dataset or sorting changes
  useEffect(() => {
    setCurrentPage(1);
  }, [data, sortField, sortOrder]);

  const handleSort = (field) => {
    if (sortField === field) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortOrder("desc");
    }
  };

  // 1. Sort complete dataset FIRST before pagination
  const sortedData = useMemo(() => {
    return [...data].sort((a, b) => {
      let valA = a[sortField];
      let valB = b[sortField];

      if (["spend", "impressions", "reach", "clicks", "ctr", "cpc"].includes(sortField)) {
        valA = Number(valA || 0);
        valB = Number(valB || 0);
      } else {
        valA = String(valA || "").toLowerCase();
        valB = String(valB || "").toLowerCase();
      }

      if (valA < valB) return sortOrder === "asc" ? -1 : 1;
      if (valA > valB) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
  }, [data, sortField, sortOrder]);

  // 2. Slice paginated subset for rendering
  const paginatedData = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    return sortedData.slice(startIndex, startIndex + pageSize);
  }, [sortedData, currentPage, pageSize]);

  const totalPages = Math.ceil(sortedData.length / pageSize) || 1;

  const renderSortIndicator = (field) => {
    if (sortField !== field) return <span style={{ opacity: 0.3, marginLeft: "4px" }}>↕</span>;
    return <span style={{ marginLeft: "4px", color: "var(--vi-blue)" }}>{sortOrder === "asc" ? "▲" : "▼"}</span>;
  };

  return (
    <div
      style={{
        backgroundColor: "var(--vi-surface)",
        borderRadius: "var(--vi-r-lg)",
        border: "1px solid var(--color-border, var(--vi-border))",
        overflow: "hidden",
        boxShadow: "var(--vi-shadow-card)",
      }}
    >
      {/* Table Card Header */}
      <div style={{ padding: "16px 20px", borderBottom: "1px solid var(--color-border, var(--vi-border))", backgroundColor: "var(--color-surface-subtle, var(--vi-surface-muted))", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
        <div>
          <h4 style={{ margin: 0, fontSize: "0.95rem", fontWeight: "700", color: "var(--color-text-primary, var(--vi-text))" }}>
            Detailed Geographic Data
          </h4>
          <span style={{ fontSize: "0.78rem", color: "var(--color-text-secondary, var(--vi-text-2))" }}>
            Location metrics breakdown ({data.length.toLocaleString()} total records) · Click column header to sort
          </span>
        </div>
      </div>

      {/* Table Body */}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", color: "var(--color-text-primary, var(--vi-text))", fontSize: "0.85rem" }}>
          <thead>
            <tr style={{ borderBottom: "1px solid var(--color-border, var(--vi-border))", textAlign: "left", backgroundColor: "var(--vi-surface)", color: "var(--color-text-secondary, var(--vi-text-2))" }}>
              {[
                { field: "country", label: "Country", align: "left" },
                { field: "region", label: "Region", align: "left" },
                { field: "spend", label: "Spend", align: "right" },
                { field: "impressions", label: "Impressions", align: "right" },
                { field: "reach", label: "Reach", align: "right" },
                { field: "clicks", label: "Clicks", align: "right" },
                { field: "ctr", label: "CTR", align: "right" },
                { field: "cpc", label: "CPC", align: "right" },
              ].map((col) => (
                <th
                  key={col.field}
                  onClick={() => handleSort(col.field)}
                  style={{
                    padding: "12px 18px",
                    textAlign: col.align,
                    cursor: "pointer",
                    userSelect: "none",
                    fontWeight: sortField === col.field ? "700" : "600",
                    color: sortField === col.field ? "#0A84FF" : "var(--vi-text-2)",
                  }}
                >
                  {col.label}
                  {renderSortIndicator(col.field)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paginatedData.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ padding: "24px", textAlign: "center", color: "var(--color-text-muted, var(--vi-text-3))" }}>
                  No geographic records found.
                </td>
              </tr>
            ) : (
              paginatedData.map((row, idx) => (
                <tr
                  key={idx}
                  style={{
                    borderBottom: "1px solid var(--color-border, var(--vi-border))",
                    transition: "background-color 0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = "var(--color-surface-subtle, #F1F5F9)";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = "transparent";
                  }}
                >
                  <td style={{ padding: "12px 18px", fontWeight: "650" }}>
                    {row.country ? (
                      <span
                        style={{
                          display: "inline-flex",
                          padding: "2px 8px",
                          borderRadius: "999px",
                          fontSize: "0.75rem",
                          fontWeight: "600",
                          backgroundColor: "var(--color-surface-subtle, var(--vi-surface-muted))",
                          color: "var(--color-text-secondary, var(--vi-text-2))",
                          border: "1px solid var(--color-border, var(--vi-border))",
                        }}
                      >
                        {row.country}
                      </span>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td style={{ padding: "12px 18px", fontWeight: "600", color: "var(--color-text-primary, var(--vi-text))" }}>
                    {row.region || "Unknown Region"}
                  </td>
                  <td style={{ padding: "12px 18px", fontWeight: "600", textAlign: "right" }}>{formatCurrency(row.spend, row.currency || currency)}</td>
                  <td style={{ padding: "12px 18px", textAlign: "right" }}>{formatNumber(row.impressions)}</td>
                  <td style={{ padding: "12px 18px", textAlign: "right" }}>{formatNumber(row.reach)}</td>
                  <td style={{ padding: "12px 18px", textAlign: "right" }}>{formatNumber(row.clicks)}</td>
                  <td style={{ padding: "12px 18px", fontWeight: "600", textAlign: "right" }}>{formatPercentage(row.ctr)}</td>
                  <td style={{ padding: "12px 18px", fontWeight: "600", textAlign: "right" }}>{formatCurrency(row.cpc, row.currency || currency)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Controls */}
      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        pageSize={pageSize}
        totalItems={sortedData.length}
        onPageChange={setCurrentPage}
        onPageSizeChange={(newSize) => {
          setPageSize(newSize);
          setCurrentPage(1);
        }}
        pageSizeOptions={[10, 25, 50]}
      />
    </div>
  );
};

export default PlacesDetailedTable;
