import React, { useMemo } from "react";
import ViSelect from "./vi-select.jsx";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * Reusable SaaS Pagination Component for Vytalis Intelligence.
 */
export const Pagination = ({
  currentPage = 1,
  totalPages = 1,
  pageSize = 10,
  totalItems = 0,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50],
}) => {
  const safeCurrentPage = Math.max(1, Math.min(currentPage, totalPages || 1));

  // Compute item index bounds for display (1-indexed)
  const startIndex = totalItems === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1;
  const endIndex = Math.min(totalItems, safeCurrentPage * pageSize);

  // Generate intelligent page numbers array with ellipsis
  const pageNumbers = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    const pages = [];
    const showLeftEllipsis = safeCurrentPage > 4;
    const showRightEllipsis = safeCurrentPage < totalPages - 3;

    pages.push(1);

    if (showLeftEllipsis) {
      pages.push("...");
    }

    const start = Math.max(2, safeCurrentPage - 1);
    const end = Math.min(totalPages - 1, safeCurrentPage + 1);

    for (let i = start; i <= end; i++) {
      if (!pages.includes(i)) {
        pages.push(i);
      }
    }

    if (showRightEllipsis) {
      pages.push("...");
    }

    if (!pages.includes(totalPages)) {
      pages.push(totalPages);
    }

    return pages;
  }, [safeCurrentPage, totalPages]);

  if (totalItems === 0) return null;

  const atStart = safeCurrentPage <= 1;
  const atEnd = safeCurrentPage >= totalPages || totalPages === 0;

  return (
    <div className="vi-pagination" style={{ borderTop: "1px solid var(--vi-border)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
        <span className="vi-num">
          {startIndex.toLocaleString()}–{endIndex.toLocaleString()} of {totalItems.toLocaleString()}
        </span>
        {onPageSizeChange && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <span>Rows</span>
            <ViSelect
              value={pageSize}
              onChange={(v) => onPageSizeChange(Number(v))}
              options={pageSizeOptions.map((opt) => ({ value: opt, label: String(opt) }))}
              ariaLabel="Rows per page"
              size="sm"
              menuMinWidth={88}
            />
          </span>
        )}
      </div>
      <nav className="vi-pagination__pages" aria-label="Pagination">
        <button type="button" className="vi-page-btn" onClick={() => onPageChange && onPageChange(safeCurrentPage - 1)} disabled={atStart} aria-label="Previous page">
          <ChevronLeft size={15} />
        </button>
        {pageNumbers.map((page, idx) =>
          page === "..." ? (
            <span key={`ellipsis-${idx}`} style={{ padding: "0 4px", color: "var(--vi-text-3)" }}>
              …
            </span>
          ) : (
            <button
              type="button"
              key={page}
              className="vi-page-btn"
              onClick={() => onPageChange && onPageChange(page)}
              aria-label={`Page ${page}`}
              aria-current={page === safeCurrentPage ? "page" : undefined}
            >
              {page}
            </button>
          )
        )}
        <button type="button" className="vi-page-btn" onClick={() => onPageChange && onPageChange(safeCurrentPage + 1)} disabled={atEnd} aria-label="Next page">
          <ChevronRight size={15} />
        </button>
      </nav>
    </div>
  );
};

export default Pagination;
