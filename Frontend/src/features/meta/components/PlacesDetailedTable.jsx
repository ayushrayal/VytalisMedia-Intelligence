import React, { useState, useEffect, useMemo } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import Pagination from "../../../components/ui/Pagination.jsx";
import { formatCurrency } from "../../../utils/formatCurrency.js";
import { formatNumber } from "../../../utils/formatNumber.js";
import { formatPercentage } from "../../../utils/formatPercentage.js";

const NUMERIC_FIELDS = ["spend", "impressions", "reach", "clicks", "ctr", "cpc"];
const COLUMNS = [
  { field: "region", label: "Region", numeric: false, sticky: true },
  { field: "country", label: "Country", numeric: false, className: "vi-hide-sm" },
  { field: "spend", label: "Spend", numeric: true },
  { field: "impressions", label: "Impressions", numeric: true },
  { field: "reach", label: "Reach", numeric: true },
  { field: "clicks", label: "Clicks", numeric: true },
  { field: "ctr", label: "CTR", numeric: true },
  { field: "cpc", label: "CPC", numeric: true },
];

/**
 * PlacesDetailedTable Component.
 * Every region with sortable columns (any column header), rows-per-page (10 / 25 / 50) and pagination.
 * Sorting and pagination behaviour are unchanged. On phones the region column stays pinned while the
 * metrics scroll, and the country moves under the region name.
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

  const sortedData = useMemo(() => {
    return [...data].sort((a, b) => {
      let valA = a[sortField];
      let valB = b[sortField];
      if (NUMERIC_FIELDS.includes(sortField)) {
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

  const paginatedData = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    return sortedData.slice(startIndex, startIndex + pageSize);
  }, [sortedData, currentPage, pageSize]);

  const totalPages = Math.ceil(sortedData.length / pageSize) || 1;

  const sortIcon = (field) => {
    if (sortField !== field) return <ArrowUpDown size={12} className="vi-sort__icon" aria-hidden="true" />;
    return sortOrder === "asc" ? <ArrowUp size={12} className="vi-sort__icon is-on" aria-hidden="true" /> : <ArrowDown size={12} className="vi-sort__icon is-on" aria-hidden="true" />;
  };

  return (
    <section className="vi-card vi-card--flush">
      <div className="vi-card__head vi-geo-card__head">
        <div>
          <h2 className="vi-card__title">Detailed geographic data</h2>
          <p className="vi-card__subtitle">{data.length.toLocaleString()} regions · select a column to sort</p>
        </div>
      </div>
      <div className="vi-table-wrap vi-table-wrap--flat">
        <table className="vi-table vi-geo-table">
          <thead>
            <tr>
              {COLUMNS.map((col) => {
                const active = sortField === col.field;
                return (
                  <th
                    key={col.field}
                    className={[col.numeric ? "is-num" : "", col.sticky ? "is-sticky" : "", col.className || ""].filter(Boolean).join(" ")}
                    aria-sort={active ? (sortOrder === "asc" ? "ascending" : "descending") : "none"}
                  >
                    <button type="button" className={`vi-sort${active ? " is-active" : ""}`} onClick={() => handleSort(col.field)}>
                      {col.label}
                      {sortIcon(col.field)}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {paginatedData.length === 0 ? (
              <tr>
                <td colSpan={COLUMNS.length} className="vi-empty-inline">
                  No geographic records found.
                </td>
              </tr>
            ) : (
              paginatedData.map((row, idx) => (
                <tr key={`${row.country || ""}-${row.region || ""}-${idx}`}>
                  <td className="is-sticky">
                    <div className="vi-table__primary">{row.region || "Unknown region"}</div>
                    {row.country && <div className="vi-geo-table__country">{row.country}</div>}
                  </td>
                  <td className="vi-hide-sm vi-muted">{row.country || "—"}</td>
                  <td className="is-num vi-table__primary">{formatCurrency(row.spend, row.currency || currency)}</td>
                  <td className="is-num">{formatNumber(row.impressions)}</td>
                  <td className="is-num">{formatNumber(row.reach)}</td>
                  <td className="is-num">{formatNumber(row.clicks)}</td>
                  <td className="is-num">{formatPercentage(row.ctr)}</td>
                  <td className="is-num">{formatCurrency(row.cpc, row.currency || currency)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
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
    </section>
  );
};

export default PlacesDetailedTable;
