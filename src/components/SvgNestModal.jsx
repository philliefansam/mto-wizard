import React, { useState, useEffect, useRef } from 'react';
import Icon from './Icon';

// Standard Cabinet Vision part identifier resolver
function getPartIdentifier(partName = '', internalName = '') {
  if (internalName && String(internalName).trim().length <= 5) {
    return String(internalName).trim().toUpperCase();
  }
  const clean = String(partName || '').trim().toLowerCase();
  if (clean.includes('finished left') || clean.includes('left end')) return 'LE';
  if (clean.includes('finished right') || clean.includes('right end')) return 'RE';
  if (clean.includes('top stretcher')) return 'TS';
  if (clean.includes('back stretcher')) return 'BS';
  if (clean.includes('front stretcher')) return 'FS';
  if (clean.includes('stretcher')) return 'STR';
  if (clean.includes('bottom') || clean.includes('deck')) return 'DE';
  if (clean.includes('shelf')) return 'SH';
  if (clean.includes('drawer') || clean.includes('sub front') || clean.includes('drawer face')) return 'DW';
  if (clean.includes('door') || clean.includes('slab door')) return 'DR';
  if (clean.includes('back')) return 'BK';
  if (clean.includes('divider') || clean.includes('partition')) return 'DIV';
  if (clean.includes('toe') || clean.includes('kick')) return 'TK';
  if (clean.includes('filler')) return 'FIL';
  if (clean.includes('countertop') || clean.includes('solid surface') || clean.includes('top')) return 'TOP';

  if (internalName) {
    const alnum = String(internalName).replace(/[^a-zA-Z0-9]/g, '');
    if (alnum) return alnum.substring(0, 4).toUpperCase();
  }

  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words.map((w) => w[0]).join('').substring(0, 3).toUpperCase();
  }
  return clean.substring(0, 3).toUpperCase();
}

function renderPartLabel(part, isHovered) {
  const w = part.w; // length along X axis
  const h = part.h; // width along Y axis
  const cx = part.x + w / 2;
  const cy = part.y + h / 2;

  // Follow the direction of whichever is the longer dimension:
  // If h > w and significantly non-square, rotate -90 deg so text runs along the vertical axis.
  // For square or nearly square parts (diff <= 2.5"), keep horizontal.
  const isVertical = h > w && (h - w > 2.5);
  const L = isVertical ? h : w; // length along text reading axis
  const W = isVertical ? w : h; // thickness perpendicular to text axis

  const identifier = getPartIdentifier(part.partName, part.internalName);
  const cabNumStr = part.assemblyNumber ? `#${part.assemblyNumber}` : '';
  const cleanPartName = (part.partName || part.name || 'Part').trim();

  // Primary label: Part Name + Cab # (e.g. "Finished Left End #1")
  const primaryFull = `${cleanPartName}${cabNumStr ? ` ${cabNumStr}` : ''}`;
  // Compact label: Identifier + Cab # (e.g. "LE #1")
  const compactLabel = `${identifier}${cabNumStr ? ` ${cabNumStr}` : ''}`;

  // Font size calculation:
  // In SVG coordinates (sheet is e.g. 96" x 48"):
  // Max font size: 2.3", Min readable floor: 0.85"
  const approxCharW = 0.52;
  const availL = Math.max(0.5, L - 1.2);
  const availW = Math.max(0.5, W - 0.7);

  // Can full name fit without shrinking below 0.95"?
  const fitFullFontSize = Math.min(availL / (primaryFull.length * approxCharW), availW * 0.42, 2.3);

  let displayText = primaryFull;
  let fontSize = fitFullFontSize;
  let showDimensions = false;

  if (fitFullFontSize >= 0.95) {
    displayText = primaryFull;
    fontSize = Math.min(fitFullFontSize, 2.2);
    // If there is generous cross thickness, show dimensions on second line
    if (availW >= 4.5 && availL >= 12 && fontSize >= 1.2) {
      showDimensions = true;
    }
  } else {
    // Squeeze or fallback to compact identifier (e.g. "LE #1")
    const fitCompactFontSize = Math.min(availL / (compactLabel.length * approxCharW), availW * 0.55, 1.8);
    displayText = compactLabel;
    fontSize = Math.max(0.85, fitCompactFontSize);
  }

  // If part is extremely tiny (e.g. L < 2.5 or W < 1.2), don't show text to avoid illegible overflow
  if (L < 2.5 || W < 1.2) {
    return null;
  }

  const transform = isVertical ? `rotate(-90 ${cx} ${cy})` : undefined;

  return (
    <g transform={transform} pointerEvents="none" className="select-none">
      {showDimensions ? (
        <>
          <text
            x={cx}
            y={cy - fontSize * 0.55}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#0f172a"
            fontSize={fontSize}
            fontWeight="700"
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            {displayText}
          </text>
          <text
            x={cx}
            y={cy + fontSize * 0.7}
            textAnchor="middle"
            dominantBaseline="central"
            fill="#475569"
            fontSize={Math.max(0.75, fontSize * 0.72)}
            fontFamily="monospace"
            fontWeight="500"
          >
            {w.toFixed(1)}" × {h.toFixed(1)}" {part.rotated ? '↻' : ''}
          </text>
        </>
      ) : (
        <text
          x={cx}
          y={cy}
          textAnchor="middle"
          dominantBaseline="central"
          fill="#0f172a"
          fontSize={fontSize}
          fontWeight="700"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          {displayText}
        </text>
      )}
    </g>
  );
}

export default function SvgNestModal({
  nestResult,
  materialName,
  wasteBufferPercent = 10,
  onToggleGrain,
  onUnlockGrain,
  onRenest,
  isRenesting = false,
  hasPendingRenest = false,
  experimentalShapedRender = false,
  onToggleExperimentalShapedRender,
  onClose,
}) {
  const [activeSheetIndex, setActiveSheetIndex] = useState(0);
  const [hoveredPart, setHoveredPart] = useState(null);
  const [selectedPart, setSelectedPart] = useState(null);
  const [localGrainLocks, setLocalGrainLocks] = useState({});
  const [hasChanges, setHasChanges] = useState(hasPendingRenest);
  const [inlineStatus, setInlineStatus] = useState(null);
  const statusTimerRef = useRef(null);
  const dialogRef = useRef(null);

  const showInlineStatus = (text) => {
    setInlineStatus(text);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    statusTimerRef.current = setTimeout(() => setInlineStatus(null), 3000);
  };

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (nestResult && !dialog.open) {
      dialog.showModal();
    } else if (!nestResult && dialog.open) {
      dialog.close();
    }
  }, [nestResult]);

  // Sync external pending renest flag
  useEffect(() => {
    if (hasPendingRenest) {
      setHasChanges(true);
    }
  }, [hasPendingRenest]);

  const unplacedParts = nestResult?.unplacedParts || [];
  const rawSheets = nestResult?.sheets || [];
  const hasNoPlacedSheets = rawSheets.length === 0;

  // Stock Sheet Dimensions in inches
  const fallbackWidth = nestResult?.stockSheet?.width || 48;
  const fallbackLength = nestResult?.stockSheet?.length || 96;
  const sheetWidth = rawSheets[0]?.width || fallbackWidth;
  const sheetLength = rawSheets[0]?.length || fallbackLength;

  const sheets = hasNoPlacedSheets
    ? [
        {
          sheetIndex: 1,
          width: sheetWidth,
          length: sheetLength,
          edgeTrim: 0.5,
          freeRects: [],
          placedParts: [],
        },
      ]
    : rawSheets;

  const totalSheets = sheets.length;
  const safeSheetIndex = Math.min(activeSheetIndex, Math.max(0, totalSheets - 1));
  const currentSheet = sheets[safeSheetIndex] || sheets[0];

  useEffect(() => {
    if (activeSheetIndex >= totalSheets) {
      setActiveSheetIndex(Math.max(0, totalSheets - 1));
    }
  }, [totalSheets, activeSheetIndex]);

  // Clear stale selection when material changes or sheet changes
  useEffect(() => {
    setSelectedPart(null);
    setHoveredPart(null);
  }, [materialName, safeSheetIndex]);

  // Compute usable sheet bounds and classify unplaced parts (grain-blocked vs oversized)
  const edgeTrimVal = currentSheet.edgeTrim ?? 0.5;
  const usableW = Math.max(0, sheetWidth - edgeTrimVal * 2);
  const usableL = Math.max(0, sheetLength - edgeTrimVal * 2);
  const grainBlockedParts = unplacedParts.filter(
    (up) => up.grainLocked && up.width <= usableL + 0.001 && up.length <= usableW + 0.001
  );
  const oversizedParts = unplacedParts.filter(
    (up) => !(up.grainLocked && up.width <= usableL + 0.001 && up.length <= usableW + 0.001)
  );

  // SVG viewBox aspect ratio
  // X axis = Length (e.g. 96" or 120"), Y axis = Width (e.g. 48" or 60")
  const viewBoxW = sheetLength;
  const viewBoxH = sheetWidth;

  const toggleFn = onToggleGrain || onUnlockGrain;

  const handlePartContextMenu = (e, part) => {
    if (e && e.preventDefault) e.preventDefault();
    if (e && e.stopPropagation) e.stopPropagation();
    const currentLocked = localGrainLocks[part.id] !== undefined ? localGrainLocks[part.id] : Boolean(part.grainLocked);
    const newLocked = !currentLocked;

    setLocalGrainLocks((prev) => ({
      ...prev,
      [part.id]: newLocked,
      ...(part.originalPartId ? { [part.originalPartId]: newLocked } : {}),
    }));

    if (hoveredPart && (hoveredPart.id === part.id || hoveredPart.partName === part.partName)) {
      setHoveredPart((prev) => (prev ? { ...prev, grainLocked: newLocked } : null));
    }
    if (selectedPart && (selectedPart.id === part.id || selectedPart.originalPartId === part.originalPartId)) {
      setSelectedPart((prev) => (prev ? { ...prev, grainLocked: newLocked } : null));
    }

    if (toggleFn) {
      toggleFn({ ...part, grainLocked: newLocked }, materialName);
      setHasChanges(false);
    } else {
      setHasChanges(true);
    }

    showInlineStatus(
      `${part.partName || part.name}: grain ${newLocked ? 'locked' : 'unlocked'} — nest updated`
    );
  };

  const handleExecuteRenest = () => {
    if (onRenest) {
      onRenest();
    }
    setLocalGrainLocks({});
    setHasChanges(false);
    showInlineStatus('Recalculated 2D sheet layout.');
  };

  const handleUnlockAllUnplacedAndRenest = () => {
    grainBlockedParts.forEach((up) => {
      if (toggleFn) {
        toggleFn({ ...up, grainLocked: false }, materialName);
      }
    });
    setLocalGrainLocks((prev) => {
      const updated = { ...prev };
      grainBlockedParts.forEach((up) => {
        updated[up.id] = false;
        if (up.originalPartId) updated[up.originalPartId] = false;
      });
      return updated;
    });
    if (onRenest) {
      onRenest();
    }
    setHasChanges(false);
    showInlineStatus(
      `Unlocked grain on ${grainBlockedParts.length} part${grainBlockedParts.length === 1 ? '' : 's'} & recalculated.`
    );
  };

  const inspectedPart = hoveredPart || selectedPart;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="svg-nest-modal-title"
      onCancel={(e) => {
        if (e.target !== dialogRef.current) return;
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto p-0 bg-transparent border-0 max-w-5xl w-[calc(100%-2rem)] backdrop:bg-[#202124]/75 backdrop:backdrop-blur-sm no-print"
    >
      <div className="bg-[#e0e5ec] dark:bg-[#202124] rounded-2xl p-5 max-w-5xl w-full neu-flat border border-slate-300/60 dark:border-[#3c4043] shadow-2xl flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-300 dark:border-[#3c4043]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
              <Icon name="layers" className="text-xl text-white" />
            </div>
            <div>
              <h3 id="svg-nest-modal-title" className="text-base font-bold text-slate-800 dark:text-slate-100 font-geometric">
                SVG Nest Preview: {materialName}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5 flex-wrap">
                <span>
                  Sheet {hasNoPlacedSheets ? 0 : safeSheetIndex + 1} of {hasNoPlacedSheets ? 0 : totalSheets} | Size: {sheetWidth}" × {sheetLength}" | Utilization: {nestResult?.utilizationPercent || 0}%
                </span>
                {unplacedParts.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 font-bold text-[10px]">
                    {unplacedParts.length} unplaced
                  </span>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {hasChanges && (
              <button
                type="button"
                onClick={handleExecuteRenest}
                disabled={isRenesting}
                className="neu-btn px-3 py-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 border border-blue-500/50 bg-blue-500/10 hover:bg-blue-500/20 flex items-center gap-1.5 animate-pulse shadow-sm transition-all"
                title="Part grain changes pending. Click to recalculate layout."
              >
                <Icon name="autorenew" className={`text-base ${isRenesting ? 'animate-spin' : ''}`} />
                <span>{isRenesting ? 'Re-Nesting...' : 'Re-Nest'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="neu-icon-btn w-9 h-9 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
              title="Close Preview"
              aria-label="Close nest preview"
            >
              <Icon name="close" className="text-xl" />
            </button>
          </div>
        </div>

        {/* Sheet Navigation Strip */}
        <div className="py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveSheetIndex((prev) => Math.max(0, prev - 1));
                setHoveredPart(null);
                setSelectedPart(null);
              }}
              disabled={safeSheetIndex === 0 || hasNoPlacedSheets}
              className="neu-btn px-2.5 py-1 text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
            >
              <Icon name="chevron_left" className="text-base" />
              <span>Prev Sheet</span>
            </button>
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 font-mono">
              Sheet {hasNoPlacedSheets ? 0 : safeSheetIndex + 1} / {hasNoPlacedSheets ? 0 : totalSheets}
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveSheetIndex((prev) => Math.min(totalSheets - 1, prev + 1));
                setHoveredPart(null);
                setSelectedPart(null);
              }}
              disabled={safeSheetIndex >= totalSheets - 1 || hasNoPlacedSheets}
              className="neu-btn px-2.5 py-1 text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
            >
              <span>Next Sheet</span>
              <Icon name="chevron_right" className="text-base" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {onToggleExperimentalShapedRender && (
              <label
                htmlFor="modal-exp-shaped-render-toggle"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300/70 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800/50 cursor-pointer select-none hover:border-indigo-400 transition-colors"
                title="Experimental: Render true .PNC shaped perimeters and interior CNC cutouts"
              >
                <input
                  id="modal-exp-shaped-render-toggle"
                  type="checkbox"
                  checked={experimentalShapedRender}
                  onChange={onToggleExperimentalShapedRender}
                  className="w-3.5 h-3.5 rounded text-indigo-600 border-slate-300 focus:ring-0 cursor-pointer"
                />
                <Icon name="science" className="text-sm text-indigo-600 dark:text-indigo-400" />
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                  Shaped Parts
                </span>
                <span className="text-[9px] font-bold uppercase tracking-wider px-1 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-200">
                  Exp
                </span>
              </label>
            )}

            <div className="text-xs text-slate-600 dark:text-slate-300 font-semibold">
              Parts placed on this sheet:{' '}
              <span className="font-mono text-blue-700 dark:text-blue-400">
                {currentSheet.placedParts.length}
              </span>
              {unplacedParts.length > 0 && (
                <span className="ml-2 font-mono text-amber-600 dark:text-amber-400">
                  ({unplacedParts.length} unplaced)
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Unplaced Parts Warning Banner */}
        {unplacedParts.length > 0 && (
          <div className="mb-2.5 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2.5 text-xs">
            <div className="flex items-start gap-2">
              <Icon name="warning" className="text-amber-500 text-lg flex-shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-amber-800 dark:text-amber-300">
                  {unplacedParts.length} Part{unplacedParts.length === 1 ? '' : 's'}{' '}
                  {grainBlockedParts.length > 0 && oversizedParts.length === 0
                    ? 'Cannot Fit on Sheet (Grain Locked):'
                    : oversizedParts.length > 0 && grainBlockedParts.length === 0
                    ? `Exceed${oversizedParts.length === 1 ? 's' : ''} Sheet Bounds (${usableW.toFixed(1)}" × ${usableL.toFixed(1)}" usable):`
                    : 'Cannot Fit on Sheet:'}
                </span>
                <span className="ml-1.5 text-slate-700 dark:text-slate-300">
                  {unplacedParts
                    .map((up) => `${up.partName || up.name} (${up.width}" × ${up.length}")`)
                    .join(', ')}
                </span>
                {oversizedParts.length > 0 && (
                  <div className="text-[11px] text-amber-700 dark:text-amber-300/90 mt-0.5">
                    Select a larger stock sheet size (e.g. 5x10 or 5x12) for oversized parts.
                  </div>
                )}
              </div>
            </div>
            {grainBlockedParts.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleUnlockAllUnplacedAndRenest}
                  disabled={isRenesting}
                  className="neu-btn px-3 py-1 font-bold text-xs text-blue-600 dark:text-blue-400 bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/40 flex items-center gap-1.5 transition-all"
                  title="Unlock grain direction on grain-blocked parts and recalculate nest"
                >
                  <Icon name="lock_open" className="text-xs" />
                  <span>Unlock Grain &amp; Re-Nest</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Inline Modal Status Pill (visible inside top-layer dialog) */}
        {inlineStatus && (
          <div
            role="status"
            aria-live="polite"
            className="mb-2 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2"
          >
            <Icon name="check_circle" className="text-sm text-emerald-600 dark:text-emerald-400" />
            <span>{inlineStatus}</span>
          </div>
        )}

        {/* Interactive Part Inspector HUD Banner */}
        <div className="mb-2.5 p-2.5 rounded-xl bg-slate-100/90 dark:bg-[#1a1b1e] border border-slate-300/60 dark:border-[#3c4043] flex flex-wrap items-center justify-between gap-3 text-xs min-h-[46px] transition-all">
          {inspectedPart ? (
            <>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-ping" />
                <span className="font-bold text-slate-900 dark:text-slate-100 font-geometric text-sm">
                  {inspectedPart.partName || inspectedPart.name}
                </span>
                <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300 font-mono">
                  {getPartIdentifier(inspectedPart.partName, inspectedPart.internalName)}
                </span>
                {inspectedPart.assemblyNumber && (
                  <span className="px-1.5 py-0.5 rounded text-[11px] font-bold bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 font-mono">
                    Cab #{inspectedPart.assemblyNumber}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 text-slate-600 dark:text-slate-300 text-[11px]">
                {inspectedPart.assemblyName && (
                  <span>
                    <strong>Cabinet:</strong> {inspectedPart.assemblyName}
                  </span>
                )}
                <span>
                  <strong>Cut Size:</strong> {inspectedPart.w.toFixed(1)}" × {inspectedPart.h.toFixed(1)}"
                </span>
                <span className="font-mono">
                  ({((inspectedPart.w * inspectedPart.h) / 144).toFixed(2)} sq ft)
                </span>
                {inspectedPart.rotated && (
                  <span className="px-1.5 py-0.5 rounded bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 text-[10px] font-semibold">
                    Rotated 90°
                  </span>
                )}
                {(inspectedPart.shaped || inspectedPart.cutoutPaths?.length > 0 || inspectedPart.pocketPaths?.length > 0) && (
                  <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 text-[10px] font-semibold">
                    Shaped{(inspectedPart.cutoutPaths?.length || inspectedPart.pocketPaths?.length)
                      ? ` (${(inspectedPart.cutoutPaths?.length || 0) + (inspectedPart.pocketPaths?.length || 0)} op${((inspectedPart.cutoutPaths?.length || 0) + (inspectedPart.pocketPaths?.length || 0)) === 1 ? '' : 's'})`
                      : ''}
                  </span>
                )}
                {(() => {
                  const isHoveredLocked = localGrainLocks[inspectedPart.id] !== undefined
                    ? localGrainLocks[inspectedPart.id]
                    : Boolean(inspectedPart.grainLocked);
                  return isHoveredLocked ? (
                    <button
                      type="button"
                      onClick={(e) => handlePartContextMenu(e, inspectedPart)}
                      className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 text-[10px] font-bold cursor-pointer hover:bg-amber-200 dark:hover:bg-amber-900/60 transition-colors flex items-center gap-1 shadow-xs"
                      title="Click here or right-click part on sheet to unlock grain direction"
                    >
                      <Icon name="lock" className="text-xs" />
                      <span>Grain Locked (Click to Unlock)</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => handlePartContextMenu(e, inspectedPart)}
                      className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold cursor-pointer hover:bg-emerald-200 dark:hover:bg-emerald-900/60 transition-colors flex items-center gap-1 shadow-xs"
                      title="Click here or right-click part on sheet to re-lock grain direction"
                    >
                      <Icon name="lock_open" className="text-xs" />
                      <span>Grain Unlocked (Click to Lock)</span>
                    </button>
                  );
                })()}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-xs">
              <Icon name="info" className="text-base text-blue-600 dark:text-blue-400" />
              <span>
                Hover over parts to inspect specs. <strong>Right-click any part to toggle grain lock (unlock / re-lock).</strong>
              </span>
            </div>
          )}
        </div>

        {/* Canvas / SVG Render Area */}
        <div className="relative flex-1 min-h-[300px] overflow-hidden rounded-xl neu-pressed p-4 flex items-center justify-center bg-[#d8dee8] dark:bg-[#18191b]">
          <svg
            viewBox={`-2 -2 ${viewBoxW + 4} ${viewBoxH + 4}`}
            className="w-full h-full max-h-[55vh] select-none"
            style={{ filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.1))' }}
            onContextMenu={(e) => e.preventDefault()}
          >
            {/* Stock Sheet Base */}
            <rect
              x="0"
              y="0"
              width={sheetLength}
              height={sheetWidth}
              fill="#f1f5f9"
              stroke="#64748b"
              strokeWidth="0.5"
              rx="0.5"
              onClick={() => setSelectedPart(null)}
            />

            {/* Edge Trim Border (Dashed) */}
            {currentSheet.edgeTrim > 0 && (
              <rect
                x={currentSheet.edgeTrim}
                y={currentSheet.edgeTrim}
                width={sheetLength - currentSheet.edgeTrim * 2}
                height={sheetWidth - currentSheet.edgeTrim * 2}
                fill="none"
                stroke="#cbd5e1"
                strokeWidth="0.25"
                strokeDasharray="1,1"
              />
            )}

            {/* Placed Parts */}
            {currentSheet.placedParts.map((part, pIdx) => {
              const isHovered = hoveredPart?.id === part.id;
              const isSelected = selectedPart?.id === part.id;
              const isActive = isHovered || isSelected;
              const hue = (pIdx * 47) % 360;
              const identifier = getPartIdentifier(part.partName, part.internalName);
              const cabNumStr = part.assemblyNumber ? `#${part.assemblyNumber}` : '';
              const isPartLocked = localGrainLocks[part.id] !== undefined
                ? localGrainLocks[part.id]
                : Boolean(part.grainLocked);
              const hasCutouts = Array.isArray(part.cutoutPaths) && part.cutoutPaths.length > 0;
              const hasPockets = Array.isArray(part.pocketPaths) && part.pocketPaths.length > 0;
              const useTrueShape = experimentalShapedRender && (Boolean(part.outlinePath) || hasCutouts || hasPockets);
              const baseOutline =
                part.outlinePath ||
                `M 0 0 L ${part.width} 0 L ${part.width} ${part.length} L 0 ${part.length} Z`;
              const combinedPath = hasCutouts
                ? `${baseOutline} ${part.cutoutPaths.join(' ')}`
                : baseOutline;
              const shapeTransform = part.rotated
                ? `translate(${part.x}, ${part.y})`
                : `translate(${part.x}, ${part.y + part.h}) rotate(-90)`;
              const fillColor = isActive ? `hsl(${hue}, 85%, 85%)` : `hsl(${hue}, 60%, 92%)`;
              const strokeColor = isActive ? '#2563eb' : (isPartLocked ? `hsl(${hue}, 70%, 40%)` : '#10b981');
              const strokeW = isActive ? '0.75' : '0.35';
              const strokeDash = !isPartLocked ? '1.5,1' : undefined;
              const hoverStyle = {
                filter: isActive ? 'drop-shadow(0 0 3px rgba(37,99,235,0.6))' : undefined,
              };

              return (
                <g
                  key={part.id || pIdx}
                  className="cursor-pointer transition-all duration-150"
                  onMouseEnter={() => setHoveredPart({ ...part, grainLocked: isPartLocked })}
                  onMouseLeave={() => setHoveredPart(null)}
                  onClick={() => setSelectedPart({ ...part, grainLocked: isPartLocked })}
                  onContextMenu={(e) => handlePartContextMenu(e, { ...part, grainLocked: isPartLocked })}
                >
                  <title>
                    {`Part: ${part.partName || part.name} (${identifier})\n` +
                      `Cabinet: ${part.assemblyName || '—'} ${cabNumStr}\n` +
                      `Cut Size: ${part.w.toFixed(1)}" × ${part.h.toFixed(1)}" (${((part.w * part.h) / 144).toFixed(2)} sq ft)\n` +
                      `${part.rotated ? 'Rotated 90° · ' : ''}${isPartLocked ? 'Grain Locked (Right-Click to Unlock)' : 'Grain Unlocked (Right-Click to Re-lock)'}`}
                  </title>
                  {useTrueShape ? (
                    <>
                      <rect
                        x={part.x}
                        y={part.y}
                        width={part.w}
                        height={part.h}
                        fill="none"
                        stroke="#94a3b8"
                        strokeWidth="0.18"
                        strokeDasharray="0.8,0.8"
                        strokeOpacity="0.55"
                        pointerEvents="none"
                      />
                      <g transform={shapeTransform}>
                        <path
                          d={combinedPath}
                          fillRule="evenodd"
                          fill={fillColor}
                          stroke={strokeColor}
                          strokeWidth={strokeW}
                          strokeDasharray={strokeDash}
                          strokeLinejoin="round"
                          style={hoverStyle}
                        />
                        {hasPockets &&
                          part.pocketPaths.map((pPath, pkIdx) => (
                            <path
                              key={`pk-${pkIdx}`}
                              d={pPath}
                              fill="rgba(15, 23, 42, 0.08)"
                              stroke="#64748b"
                              strokeWidth="0.22"
                              strokeDasharray="0.7,0.5"
                              pointerEvents="none"
                            />
                          ))}
                        {hasCutouts &&
                          part.cutoutPaths.map((cPath, cIdx) => (
                            <path
                              key={cIdx}
                              d={cPath}
                              fill="none"
                              stroke="#64748b"
                              strokeWidth="0.22"
                              strokeDasharray="0.7,0.5"
                              pointerEvents="none"
                            />
                          ))}
                      </g>
                    </>
                  ) : (
                    <rect
                      x={part.x}
                      y={part.y}
                      width={part.w}
                      height={part.h}
                      fill={fillColor}
                      stroke={strokeColor}
                      strokeWidth={strokeW}
                      strokeDasharray={strokeDash}
                      rx="0.25"
                      style={hoverStyle}
                    />
                  )}
                  {renderPartLabel(part, isHovered)}
                </g>
              );
            })}
          </svg>

          {/* Empty Sheet State Overlay */}
          {currentSheet.placedParts.length === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center pointer-events-none">
              <div className="neu-flat p-6 rounded-2xl max-w-md border border-amber-500/30 bg-white/95 dark:bg-slate-900/95 shadow-2xl pointer-events-auto">
                <div className="w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto mb-3 shadow-inner">
                  <Icon name="crop_rotate" className="text-2xl" />
                </div>
                <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm mb-1 font-geometric">
                  No Parts Placed on Sheet
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mb-4 leading-relaxed">
                  {grainBlockedParts.length > 0 && oversizedParts.length === 0
                    ? `${grainBlockedParts.length} part${grainBlockedParts.length === 1 ? '' : 's'} cannot fit on this ${sheetWidth}" × ${sheetLength}" sheet because rotation is locked by grain direction.`
                    : oversizedParts.length > 0
                    ? `${oversizedParts.length} part${oversizedParts.length === 1 ? '' : 's'} exceed${oversizedParts.length === 1 ? 's' : ''} the usable ${usableW.toFixed(1)}" × ${usableL.toFixed(1)}" sheet bounds. Try choosing a larger sheet size.`
                    : 'No parts are placed on this sheet.'}
                </p>
                {grainBlockedParts.length > 0 && (
                  <button
                    type="button"
                    onClick={handleUnlockAllUnplacedAndRenest}
                    disabled={isRenesting}
                    className="neu-btn px-4 py-2 text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-500/10 hover:bg-blue-500/20 border border-blue-500/40 shadow-sm inline-flex items-center gap-2 transition-all"
                  >
                    <Icon name="lock_open" className="text-sm" />
                    <span>Unlock Grain &amp; Re-Nest Sheet</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Summary */}
        <div className="pt-3 mt-3 border-t border-slate-300 dark:border-[#3c4043] flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-4">
            <span>
              Total Job Sheets: <strong className="text-slate-800 dark:text-slate-100 font-mono">{nestResult?.totalSheets || (hasNoPlacedSheets ? 0 : 1)}</strong>
            </span>
            <span>
              With Buffer (+{wasteBufferPercent}%): <strong className="text-blue-700 dark:text-blue-400 font-mono">{nestResult?.bufferedSheets ?? (hasNoPlacedSheets ? 0 : 1)}</strong>
            </span>
            <span>
              Total Placed Parts: <strong className="text-slate-800 dark:text-slate-100 font-mono">{nestResult?.placedPartsCount || 0}</strong>
            </span>
            {unplacedParts.length > 0 && (
              <span className="text-amber-600 dark:text-amber-400 font-bold">
                Unplaced: <strong className="font-mono">{unplacedParts.length}</strong>
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {hasChanges && (
              <button
                type="button"
                onClick={handleExecuteRenest}
                disabled={isRenesting}
                className="neu-btn px-4 py-1.5 font-bold text-blue-600 dark:text-blue-400 border border-blue-500/50 bg-blue-500/10 hover:bg-blue-500/20 flex items-center gap-1.5 animate-pulse transition-all"
              >
                <Icon name="autorenew" className={`text-base ${isRenesting ? 'animate-spin' : ''}`} />
                <span>{isRenesting ? 'Re-Nesting...' : 'Re-Nest'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="neu-btn px-4 py-1.5 font-bold text-slate-700 dark:text-slate-200"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
