import React, { useState, useEffect, useCallback, useRef } from "react";

/**
 * Contextual Section Labels Map matching exact requirements:
 * - Meta Overview: "Loading Meta Performance"
 * - Meta Campaigns: "Loading Campaigns"
 * - Meta Ad Sets: "Loading Ad Sets"
 * - Meta Creatives: "Loading Creatives"
 * - Meta Winning Creatives: "Loading Winning Creatives"
 * - Meta Poor Performers: "Loading Poor Performers"
 * - Meta Audience: "Loading Audience"
 * - Meta Places: "Loading Places"
 * - Shopify Overview: "Loading Shopify Data"
 * - Shopify Orders: "Loading Orders"
 * - Shopify Products: "Loading Products"
 * - Shopify Customers: "Loading Customers"
 */
const SECTION_LABELS = {
  "meta-overview": "Loading Meta Performance",
  "meta-campaigns": "Loading Campaigns",
  "meta-adsets": "Loading Ad Sets",
  "meta-creatives": "Loading Creatives",
  "meta-winning": "Loading Winning Creatives",
  "meta-poor-performers": "Loading Poor Performers",
  "meta-audience": "Loading Audience",
  "meta-places": "Loading Places",
  "meta-accounts": "Loading Meta Accounts",

  "shopify-overview": "Loading Shopify Data",
  "shopify-orders": "Loading Orders",
  "shopify-products": "Loading Products",
  "shopify-customers": "Loading Customers",
  "shopify-location": "Loading Locations",
  "shopify-accounts": "Loading Connected Stores",

  "business-overview": "Loading Business Overview",

  meta: "Loading Meta Performance",
  campaigns: "Loading Campaigns",
  adsets: "Loading Ad Sets",
  creatives: "Loading Creatives",
  "winning-creatives": "Loading Winning Creatives",
  "poor-performers": "Loading Poor Performers",
  audience: "Loading Audience",
  places: "Loading Places",
  locations: "Loading Locations",
  dashboard: "Loading Business Overview",
  business: "Loading Business Overview",
  overview: "Loading Performance Data",
};

/**
 * Custom hook to bridge real API loading state with smooth 100% completion animation.
 *
 * @param {boolean} isLoading - Real API loading state from page component
 * @returns {{ isDisplayLoading: boolean, handleComplete: () => void }}
 */
export const usePageLoading = (isLoading) => {
  const [displayLoading, setDisplayLoading] = useState(isLoading);

  useEffect(() => {
    if (isLoading) {
      setDisplayLoading(true);
    }
  }, [isLoading]);

  const handleComplete = useCallback(() => {
    setDisplayLoading(false);
  }, []);

  return {
    isDisplayLoading: displayLoading,
    handleComplete,
  };
};

// Progress model (no byte-level progress is available from the API, so nothing here claims network completion):
// - Without `steps`: one phase, 1% -> at most 90%, easing towards the cap (fast at first, then slower, never stalled
//   at a fixed value and never reaching the cap on time alone).
// - With `steps` ({ done, total } = requests settled / started): each settled request moves the floor up by its share
//   of 5..90%, and the bar eases inside the current request's share, so it moves with real completion.
// - Only `isLoading === false` without `failed` takes the bar to 100%. With `failed` the bar stops where it is and
//   hands over to the page's error state immediately.
const START = 1;
const PHASE_MIN = 5;
const PHASE_MAX = 90;
const TICK_MS = 120;
const EASE_PER_TICK = 0.045; // share of the remaining distance to the phase cap covered per tick

const phaseBounds = (steps) => {
  const total = Number(steps?.total) || 0;
  if (total <= 0) return { floor: START, cap: PHASE_MAX };
  const done = Math.max(0, Math.min(Number(steps?.done) || 0, total));
  const share = (PHASE_MAX - PHASE_MIN) / total;
  if (done >= total) return { floor: PHASE_MAX, cap: PHASE_MAX + 4 }; // all settled, waiting for the page to commit
  return { floor: PHASE_MIN + done * share, cap: PHASE_MIN + (done + 1) * share - 1 };
};

/**
 * LoadingProgress Component.
 * Vytalis blue progress bar with a 1-100% readout, driven by the real loading lifecycle.
 *
 * Props:
 * - isLoading  real loading state of the page / section
 * - steps      optional { done, total }: how many of the page's requests have settled
 * - failed     optional: the load ended with an error. The bar stops (never shows 100%) and onComplete runs at once
 * - onComplete called after the bar has shown 100% (success) or immediately (failure)
 */
export const LoadingProgress = ({
  isLoading = true,
  onComplete,
  label,
  section,
  page,
  minHeight = "auto",
  steps,
  failed = false,
}) => {
  const resolvedLabel = label || SECTION_LABELS[section || page] || "Loading Performance Data";
  const [progress, setProgress] = useState(START);
  const valueRef = useRef(START);
  const timerRef = useRef(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const stepsDone = steps?.done;
  const stepsTotal = steps?.total;

  useEffect(() => {
    const clear = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    };
    const commit = (value) => {
      valueRef.current = value;
      setProgress(value);
    };

    clear();

    if (isLoading) {
      const { floor, cap } = phaseBounds({ done: stepsDone, total: stepsTotal });
      // A settled request moves the bar to at least its floor; it never moves backwards.
      if (valueRef.current < floor) commit(floor);
      const tick = () => {
        const current = valueRef.current;
        if (current < cap - 0.05) {
          commit(Math.min(cap, current + Math.max((cap - current) * EASE_PER_TICK, 0.05)));
        }
        timerRef.current = setTimeout(tick, TICK_MS);
      };
      timerRef.current = setTimeout(tick, TICK_MS);
      return clear;
    }

    if (failed) {
      // Error: stop here and let the page show its error / retry state.
      timerRef.current = setTimeout(() => onCompleteRef.current?.(), 0);
      return clear;
    }

    // Loaded successfully: finish quickly to 100%, hold briefly, then hand over.
    const finish = () => {
      const current = valueRef.current;
      if (current < 100) {
        commit(Math.min(100, current + Math.max((100 - current) / 3, 3)));
        timerRef.current = setTimeout(finish, 18);
      } else {
        timerRef.current = setTimeout(() => onCompleteRef.current?.(), 180);
      }
    };
    finish();
    return clear;
  }, [isLoading, failed, stepsDone, stepsTotal]);

  const shown = Math.max(START, Math.min(100, Math.floor(progress)));

  return (
    <div className="vi-loader" style={{ minHeight }} role="status" aria-live="polite">
      <div className="vi-loader__head">
        {resolvedLabel && <span className="vi-loader__label">{resolvedLabel}</span>}
        <span className="vi-loader__pct" aria-hidden="true">{shown}%</span>
      </div>
      <div
        className="vi-loader__track"
        role="progressbar"
        aria-label={resolvedLabel || "Loading"}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
      >
        <div className={`vi-loader__bar${failed && !isLoading ? " is-failed" : ""}`} style={{ width: `${shown}%` }} />
      </div>
    </div>
  );
};

export default LoadingProgress;
