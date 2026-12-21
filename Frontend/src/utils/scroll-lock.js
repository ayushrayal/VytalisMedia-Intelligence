/**
 * Shared, reference-counted page scroll lock for overlays (drawers, the mobile "More" sheet).
 *
 * Why: each overlay used to save `document.body.style.overflow`, set "hidden" and restore its saved value on close.
 * With two overlays open at once (e.g. a campaign drawer and the creative drawer opened from it), closing them in
 * any order other than last-in-first-out, or in the same render (Escape closes both), restored the first overlay's
 * saved "hidden" last and left the page permanently unscrollable. The lock is now counted: the page is locked while
 * at least one overlay holds it, and the value from before the first lock is restored when the last one releases.
 *
 * @returns {() => void} release function (safe to call more than once)
 */
let lockCount = 0;
let savedOverflow = null;

export const lockPageScroll = () => {
  if (typeof document === "undefined") return () => {};
  const { body } = document;
  if (lockCount === 0) {
    savedOverflow = body.style.overflow;
    body.style.overflow = "hidden";
  }
  lockCount += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount === 0) {
      body.style.overflow = savedOverflow || "";
      savedOverflow = null;
    }
  };
};

/** Test helper. */
export const __pageScrollLockState = () => ({ lockCount, savedOverflow });

export default lockPageScroll;
