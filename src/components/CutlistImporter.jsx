import React, { useState, useEffect, useMemo, useRef } from 'react';
import Icon from './Icon';
import ConfirmDialog from './ConfirmDialog';
import {
  parseCabinetVisionExport,
  nestPartsLocal,
  nestPartsSmartcut,
  SAMPLE_CV_CUTLIST,
} from '../utils/nestingEngine';
import { parsePncBinary } from '../utils/pncParser';
import { getFutrusPncUint8Array } from '../utils/pncDemoData';
import {
  generateId,
  detectSubstrateFromName,
  parseThicknessFromName,
  formatThicknessFraction,
} from '../utils/mtoFormatter';
import SvgNestModal from './SvgNestModal';
import LaminateSelectorModal from './LaminateSelectorModal';
import { useToast } from './Toast';

export default function CutlistImporter({ onAddItems, detectedFiles, jobData, setJobData }) {
  const { showToast } = useToast();
  const [rawText, setRawText] = useState('');
  const [parseResult, setParseResult] = useState(null);
  const [loadedPnc, setLoadedPnc] = useState(null);
  const [expandedGroup, setExpandedGroup] = useState(null);
  const [laminateModalGroup, setLaminateModalGroup] = useState(null);

  // Global Nesting Options
  const [stockSheetSize, setStockSheetSize] = useState('4x8');
  const [kerf, setKerf] = useState(0.25);
  const [edgeTrim, setEdgeTrim] = useState(0.5);
  const [wastePercent, setWastePercent] = useState(10);
  const [bufferMode, setBufferMode] = useState('area'); // 'area' | 'flat' | 'net'
  const [isRenesting, setIsRenesting] = useState(false);
  const [nestTrigger, setNestTrigger] = useState(0);
  const [hasPendingRenest, setHasPendingRenest] = useState(false);
  const [experimentalShapedRender, setExperimentalShapedRender] = useState(false);

  // Smartcut.dev API state
  const [showSmartcutConfig, setShowSmartcutConfig] = useState(false);
  const [useSmartcut, setUseSmartcut] = useState(false);
  const [smartcutApiKey, setSmartcutApiKey] = useState(() => {
    try {
      return localStorage.getItem('mto_smartcut_api_key') || '';
    } catch {
      return '';
    }
  });
  const lastNonZeroWasteRef = useRef(10);
  const [pendingPush, setPendingPush] = useState(null);
  const [grainRenestPrompt, setGrainRenestPrompt] = useState(null);

  useEffect(() => {
    if (wastePercent > 0) {
      lastNonZeroWasteRef.current = wastePercent;
    }
  }, [wastePercent]);

  // Material Group Configuration States:
  // Keyed by material group name: { selected, sheetSize, category, substrate, thickness, nestResult }
  const [groupConfigs, setGroupConfigs] = useState({});

  // Active Nest Preview Modal State
  const [previewNest, setPreviewNest] = useState(null);

  // Apply material-level No Grain overrides to parseResult parts and clear dirty flags
  const applyGrainOverridesToParseResult = (overridesMap) => {
    const mats = Object.keys(overridesMap || {});
    if (mats.length === 0) return;

    setParseResult((prev) => {
      if (!prev) return prev;
      const updatedParts = (prev.parts || []).map((p) =>
        p.material in overridesMap ? { ...p, grainLocked: !overridesMap[p.material] } : p
      );
      const updatedGroups = (prev.materialGroups || []).map((grp) => {
        if (!(grp.material in overridesMap)) return grp;
        const locked = !overridesMap[grp.material];
        return {
          ...grp,
          parts: grp.parts.map((p) => ({ ...p, grainLocked: locked })),
        };
      });
      return {
        ...prev,
        parts: updatedParts,
        materialGroups: updatedGroups,
      };
    });

    setGroupConfigs((prev) => {
      const next = { ...prev };
      mats.forEach((mat) => {
        if (next[mat]) {
          next[mat] = { ...next[mat], grainDirty: false };
        }
      });
      return next;
    });

    const anyStillDirty = Object.entries(groupConfigs).some(
      ([mat, cfg]) => !(mat in overridesMap) && cfg?.grainDirty
    );
    setHasPendingRenest(anyStillDirty);
  };

  // Trigger explicit re-nest calculation with visual feedback
  const handleRenest = (overrideMode = null, overrideWaste = null) => {
    const activeMode = overrideMode || bufferMode;
    const activeWaste = overrideWaste !== null ? overrideWaste : wastePercent;

    const dirtyOverrides = {};
    Object.entries(groupConfigs).forEach(([mat, cfg]) => {
      if (cfg?.grainDirty) {
        dirtyOverrides[mat] = Boolean(cfg.noGrain);
      }
    });
    if (Object.keys(dirtyOverrides).length > 0) {
      applyGrainOverridesToParseResult(dirtyOverrides);
    }

    setIsRenesting(true);
    setTimeout(() => {
      setNestTrigger((c) => c + 1);
      setHasPendingRenest(false);
      setIsRenesting(false);
      const grpCount = parseResult?.materialGroups?.length || 0;
      const strategyLabel =
        activeWaste === 0 || activeMode === 'net'
          ? 'Net Sheets'
          : activeMode === 'area'
          ? 'Smart Area Buffer'
          : 'Flat Buffer';
      showToast({
        type: 'success',
        title: 'Re-Nesting Complete',
        message: `Recalculated nests across ${grpCount} material group${grpCount === 1 ? '' : 's'} (${strategyLabel}).`,
      });
    }, 280);
  };

  // Change default sheet size and dynamically update groups
  const handleStockSheetSizeChange = (newSize) => {
    setStockSheetSize(newSize);
    setIsRenesting(true);
    setGroupConfigs((prev) => {
      const updated = { ...prev };
      Object.keys(updated).forEach((mat) => {
        if (updated[mat].category !== 'solid_surface' || newSize === '30x144' || newSize === '36x144') {
          const newSubstrate = (newSize === '61x109' && (!updated[mat].substrate || updated[mat].substrate === 'PB'))
            ? 'MCP'
            : updated[mat].substrate;
          updated[mat] = { ...updated[mat], sheetSize: newSize, substrate: newSubstrate };
        }
      });
      return updated;
    });
    setTimeout(() => {
      setNestTrigger((c) => c + 1);
      setIsRenesting(false);
    }, 250);
  };

  // Apply default sheet size to all groups with confirmation
  const handleApplySheetSizeToAll = () => {
    handleStockSheetSizeChange(stockSheetSize);
    showToast({
      type: 'info',
      title: 'Sheet Size Applied',
      message: `Applied ${stockSheetSize} to all applicable material groups.`,
    });
  };

  // Setup group configs from parsed result, preserving any existing customizations
  const applyParsedResult = (res, pncMeta = null) => {
    setExpandedGroup(null);
    setHasPendingRenest(false);
    setGrainRenestPrompt(null);
    setNestTrigger((c) => c + 1);

    if (res.success && res.materialGroups) {
      const grainOverridesToApply = {};
      const nextConfigs = {};

      res.materialGroups.forEach((grp) => {
        const mat = grp.material;
        const prev = groupConfigs[mat];
        const detectedSub = detectSubstrateFromName(mat);
        const parsedThickDec = parseThicknessFromName(mat) || grp.thickness;
        const thickStr = formatThicknessFraction(parsedThickDec);

        let initialCategory = prev?.category || 'laid_up_2s';
        if (!prev?.category) {
          const lowerMat = mat.toLowerCase();
          if (
            detectedSub === 'SS' ||
            lowerMat.includes('solid surface') ||
            lowerMat.includes('corian') ||
            lowerMat.includes('hi-macs') ||
            lowerMat.includes('staron')
          ) {
            initialCategory = 'solid_surface';
          } else if (lowerMat.includes('loose')) {
            initialCategory = 'loose';
          } else if (
            !lowerMat.includes('2s') &&
            (lowerMat.includes('1s') ||
              lowerMat.includes('bkr') ||
              lowerMat.includes('backer') ||
              lowerMat.includes('mcp') ||
              lowerMat.includes('wmcp') ||
              lowerMat.includes('bmcp'))
          ) {
            initialCategory = 'laid_up_1s';
          }
        }

        const autoSheetSize = prev?.sheetSize || grp.defaultSheetSize || stockSheetSize;
        const defaultNoGrain = grp.parts.every((p) => !p.grainLocked);
        const resolvedNoGrain = prev?.noGrain !== undefined ? prev.noGrain : defaultNoGrain;

        if (resolvedNoGrain !== defaultNoGrain) {
          grainOverridesToApply[mat] = resolvedNoGrain;
        }

        nextConfigs[mat] = {
          selected: prev !== undefined ? prev.selected : true,
          sheetSize: autoSheetSize,
          category: initialCategory,
          substrate: prev?.substrate || (initialCategory === 'solid_surface' ? 'SS' : detectedSub),
          thickness: prev?.thickness || thickStr,
          faceLaminate: prev?.faceLaminate || '',
          backLaminate: prev?.backLaminate || '',
          sameOnBothSides: prev?.sameOnBothSides !== undefined ? prev.sameOnBothSides : true,
          backerType: prev?.backerType || (detectedSub === 'WMCP' || mat.toUpperCase().includes('MCP') ? 'WMCP' : 'Standard Backer'),
          customOverrideText: prev?.customOverrideText || null,
          noGrain: resolvedNoGrain,
          defaultNoGrain,
          grainDirty: false,
        };
      });

      const overrideKeys = Object.keys(grainOverridesToApply);
      if (overrideKeys.length > 0) {
        const syncedParts = (res.parts || []).map((p) =>
          p.material in grainOverridesToApply
            ? { ...p, grainLocked: !grainOverridesToApply[p.material] }
            : p
        );
        const syncedGroups = res.materialGroups.map((grp) =>
          grp.material in grainOverridesToApply
            ? {
                ...grp,
                parts: grp.parts.map((p) => ({
                  ...p,
                  grainLocked: !grainOverridesToApply[grp.material],
                })),
              }
            : grp
        );
        setParseResult({ ...res, parts: syncedParts, materialGroups: syncedGroups });
      } else {
        setParseResult(res);
      }

      setLoadedPnc(pncMeta);
      setGroupConfigs(nextConfigs);
    } else {
      setParseResult(res);
      setLoadedPnc(pncMeta);
    }
  };

  // Parse cutlist text whenever rawText changes
  useEffect(() => {
    if (!rawText.trim()) {
      if (!loadedPnc) {
        setParseResult(null);
        setGroupConfigs({});
      }
      return;
    }

    const res = parseCabinetVisionExport(rawText);
    applyParsedResult(res, null);
  }, [rawText]);

  // Dimensions lookup for stock sheet sizes
  const getSheetDimensions = (sizeStr) => {
    const s = String(sizeStr || '').toLowerCase().replace(/\s+/g, '');
    if (s.includes('61x109') || (s.includes('61') && s.includes('109'))) {
      return { width: 61, length: 109 };
    }
    if (s.includes('5x12')) {
      return { width: 60, length: 144 };
    }
    if (s.includes('5x10')) {
      return { width: 60, length: 120 };
    }
    if (s.includes('30x144') || s.includes('solidsurface')) {
      return { width: 30, length: 144 };
    }
    if (s.includes('36x144')) {
      return { width: 36, length: 144 };
    }
    return { width: 48, length: 96 };
  };

  // Serialize only the sheet sizes per material so UI-only config changes (selection, category, laminates)
  // do not trigger expensive 2D bin-packing nesting recalculations.
  const groupSheetSizesKey = useMemo(() => {
    if (!groupConfigs) return '';
    return Object.entries(groupConfigs)
      .map(([mat, cfg]) => `${mat}:${cfg?.sheetSize || ''}`)
      .join('|');
  }, [groupConfigs]);

  // Re-calculate nest results for each material group whenever sheet sizes, cutlist parts, or nesting params change
  const groupNestCalculations = useMemo(() => {
    if (!parseResult || !parseResult.materialGroups) return {};

    const calculations = {};
    parseResult.materialGroups.forEach((grp) => {
      const cfg = groupConfigs[grp.material] || {};
      const targetSize = cfg.sheetSize || grp.defaultSheetSize || stockSheetSize;
      const stockSheet = getSheetDimensions(targetSize);

      const nestRes = nestPartsLocal(grp.parts, stockSheet, {
        kerf,
        edgeTrim,
        wastePercent,
        bufferMode,
      });
      calculations[grp.material] = nestRes;
    });

    return calculations;
  }, [nestTrigger, parseResult, groupSheetSizesKey, stockSheetSize, kerf, edgeTrim, wastePercent, bufferMode]);

  // Load sample cutlist (CSV)
  const handleLoadSample = () => {
    setLoadedPnc(null);
    setRawText(SAMPLE_CV_CUTLIST);
  };

  // Load Futrus - Two Kings (.PNC) Demo
  const handleLoadFutrusPnc = () => {
    try {
      const bytes = getFutrusPncUint8Array();
      const res = parsePncBinary(bytes);
      if (res.success) {
        setRawText('');
        applyParsedResult(res, {
          fileName: 'Futrus - Two Kings.pnc',
          jobInfo: res.jobInfo,
          assemblies: res.assemblies || [],
          materials: res.materials || [],
        });
        showToast({
          type: 'info',
          title: 'PNC Database Loaded',
          message: 'Futrus - Two Kings.pnc loaded (30 parts across 3 assemblies).',
        });
      } else {
        showToast({
          type: 'error',
          title: 'PNC Parse Error',
          message: res.error || 'Failed to parse Futrus - Two Kings.pnc',
        });
      }
    } catch (err) {
      console.error('Error loading Futrus PNC demo:', err);
      showToast({
        type: 'error',
        title: 'PNC Demo Error',
        message: 'Error loading Futrus PNC demo: ' + err.message,
      });
    }
  };

  // Process any uploaded or selected file (.pnc or text)
  const handleProcessFile = async (file) => {
    if (!file) return;
    const lowerName = file.name.toLowerCase();

    if (lowerName.endsWith('.pnc')) {
      try {
        const ab = await file.arrayBuffer();
        const res = parsePncBinary(ab);
        if (res.success) {
          setRawText('');
          applyParsedResult(res, {
            fileName: file.name,
            jobInfo: res.jobInfo,
            assemblies: res.assemblies || [],
            materials: res.materials || [],
          });
          showToast({
            type: 'info',
            title: 'PNC File Loaded',
            message: `${file.name}: ${res.parts.length} parts across ${res.materialGroups.length} material groups.`,
          });
        } else {
          showToast({
            type: 'error',
            title: 'PNC Parse Error',
            message: res.error || 'Invalid .PNC database file.',
          });
        }
      } catch (err) {
        showToast({
          type: 'error',
          title: 'File Read Error',
          message: `Failed to read .PNC binary file: ${err.message}`,
        });
      }
    } else {
      // Text formats (.csv, .txt, .tsv, .xml)
      const text = await file.text();
      setLoadedPnc(null);
      setRawText(text);
      showToast({
        type: 'info',
        title: 'Cutlist Loaded',
        message: `Loaded text cutlist from ${file.name}.`,
      });
    }
  };

  // Paste clipboard data
  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setLoadedPnc(null);
        setRawText(text);
        showToast({
          type: 'info',
          title: 'Clipboard Pasted',
          message: 'Pasted cutlist data from clipboard.',
        });
      }
    } catch (err) {
      showToast({
        type: 'warning',
        title: 'Clipboard Access',
        message: 'Unable to read from clipboard. Please paste into the text box directly.',
      });
    }
  };

  // Drag & drop file handler
  const handleDrop = async (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      await handleProcessFile(file);
    }
  };

  // Load file from linked folder
  const handleLoadDetectedFile = async (cvFile) => {
    try {
      let file;
      if (cvFile.handle && typeof cvFile.handle.getFile === 'function') {
        file = await cvFile.handle.getFile();
      } else {
        file = cvFile;
      }
      await handleProcessFile(file);
    } catch (err) {
      console.error('Error reading detected CV file:', err);
    }
  };

  // Sync Job Metadata from PNC to Project Header
  const handleSyncJobMeta = () => {
    if (!loadedPnc?.jobInfo || !setJobData) return;
    const { jobName, jobNumber, client } = loadedPnc.jobInfo;
    setJobData((prev) => ({
      ...prev,
      jobName: jobName || prev.jobName,
      jobNumber: jobNumber || prev.jobNumber,
      client: client || prev.client || '',
    }));
    showToast({
      type: 'success',
      title: 'Project Header Synced',
      message: `Job: ${jobName || '—'}  |  Job #: ${jobNumber || '—'}\nClient: ${client || '—'}`,
    });
  };

  // Toggle selection for group
  const handleToggleSelectGroup = (mat) => {
    setGroupConfigs((prev) => ({
      ...prev,
      [mat]: {
        ...prev[mat],
        selected: !prev[mat]?.selected,
      },
    }));
  };

  // Update specific group config
  const handleUpdateGroupConfig = (mat, field, value) => {
    setGroupConfigs((prev) => {
      const prevGroup = prev[mat] || {};
      const updated = {
        ...prevGroup,
        [field]: value,
      };
      if (field === 'sheetSize' && value === '61x109' && (!prevGroup.substrate || prevGroup.substrate === 'PB')) {
        updated.substrate = 'MCP';
      }
      return {
        ...prev,
        [mat]: updated,
      };
    });
  };

  // Open Laminate Selector Modal for a material group
  const handleOpenLaminateModal = (mat) => {
    setLaminateModalGroup(mat);
  };

  // Toggle per-material No Grain flag and prompt user to re-nest
  const handleToggleMaterialNoGrain = (mat, nextNoGrain) => {
    setGroupConfigs((prev) => ({
      ...prev,
      [mat]: {
        ...prev[mat],
        noGrain: nextNoGrain,
        grainDirty: true,
      },
    }));
    setHasPendingRenest(true);
    setGrainRenestPrompt({ material: mat, noGrain: nextNoGrain });
  };

  // Save Laminate Configuration from Modal
  const handleSaveLaminateModal = (updatedData) => {
    if (!laminateModalGroup) return;
    const targetMat = laminateModalGroup;
    const prevNoGrain = Boolean(groupConfigs[targetMat]?.noGrain);
    const hasGrainChange =
      typeof updatedData.noGrain === 'boolean' && updatedData.noGrain !== prevNoGrain;

    setGroupConfigs((prev) => {
      const prevGroup = prev[targetMat] || {};
      return {
        ...prev,
        [targetMat]: {
          ...prevGroup,
          ...updatedData,
          ...(hasGrainChange ? { grainDirty: true } : {}),
        },
      };
    });

    if (hasGrainChange) {
      setHasPendingRenest(true);
      setTimeout(() => {
        setGrainRenestPrompt({ material: targetMat, noGrain: updatedData.noGrain });
      }, 0);
    }

    showToast({
      type: 'success',
      title: 'Laminate Assigned',
      message: `Assigned laminate for ${targetMat}.`,
    });
  };

  // Delete an imported material group from the cutlist, nest, and synced MTO items
  const handleDeleteMaterialGroup = (material) => {
    if (!parseResult) return;

    const currentSourceFile = loadedPnc?.fileName || 'cv-text';
    const nextGroups = (parseResult.materialGroups || []).filter((grp) => grp.material !== material);
    const nextParts = (parseResult.parts || []).filter((p) => p.material !== material);

    if (nextGroups.length === 0) {
      setParseResult(null);
      setLoadedPnc(null);
      setGroupConfigs({});
      setHasPendingRenest(false);
    } else {
      setParseResult({
        ...parseResult,
        parts: nextParts,
        materialGroups: nextGroups,
        totalParsed: nextParts.length,
      });
      setGroupConfigs((prev) => {
        const next = { ...prev };
        delete next[material];
        const anyDirty = Object.values(next).some((c) => c?.grainDirty);
        setHasPendingRenest(anyDirty);
        return next;
      });
    }

    if (expandedGroup === material) setExpandedGroup(null);
    if (laminateModalGroup === material) setLaminateModalGroup(null);
    if (previewNest?.material === material) setPreviewNest(null);
    if (grainRenestPrompt?.material === material) setGrainRenestPrompt(null);

    if (setJobData) {
      setJobData((prev) => {
        if (!prev?.items?.length) return prev;
        const filtered = prev.items.filter(
          (it) =>
            !(
              (it.source === 'cv-pnc' || it.source === 'cv-import') &&
              (!it.sourceFile || it.sourceFile === currentSourceFile) &&
              it.originalMaterialTag === material
            )
        );
        if (filtered.length === prev.items.length) return prev;
        return { ...prev, items: filtered };
      });
    }

    showToast({
      type: 'info',
      title: 'Material Removed',
      message: `Removed "${material}" from cutlist & nest.`,
    });
  };

  // Toggle Grain (Lock <-> Unlock) for a part in a material group
  const handleToggleGrain = (part, materialName) => {
    if (!parseResult) return;
    const targetMat = materialName || previewNest?.material || part?.material;
    const targetPartId = part?.originalPartId || part?.id;

    const existingPart = (parseResult.parts || []).find(
      (p) =>
        p.id === targetPartId ||
        (part?.originalPartId && (p.id === part.originalPartId || p.originalPartId === part.originalPartId))
    );
    const partDisplayName = existingPart?.partName || existingPart?.name || part?.partName || part?.name || 'Part';
    const isNowLocked =
      typeof part?.grainLocked === 'boolean'
        ? part.grainLocked
        : !(typeof existingPart?.grainLocked === 'boolean' ? existingPart.grainLocked : true);

    // Update parseResult parts (which immediately triggers groupNestCalculations useMemo)
    setParseResult((prev) => {
      if (!prev) return prev;
      const matchesTarget = (p) =>
        p.id === targetPartId ||
        (part?.originalPartId && (p.id === part.originalPartId || p.originalPartId === part.originalPartId));

      const updatedParts = prev.parts.map((p) => (matchesTarget(p) ? { ...p, grainLocked: isNowLocked } : p));
      const updatedGroups = (prev.materialGroups || []).map((grp) => {
        if (grp.material !== targetMat) return grp;
        return {
          ...grp,
          parts: grp.parts.map((p) => (matchesTarget(p) ? { ...p, grainLocked: isNowLocked } : p)),
        };
      });

      return {
        ...prev,
        parts: updatedParts,
        materialGroups: updatedGroups,
      };
    });

    setHasPendingRenest(false);

    // Keep table No Grain checkbox synced with live part grain states
    const targetGrp = (parseResult.materialGroups || []).find((g) => g.material === targetMat);
    if (targetGrp) {
      const allUnlocked = targetGrp.parts.every((p) => {
        const isMatch =
          p.id === targetPartId ||
          (part?.originalPartId && (p.id === part.originalPartId || p.originalPartId === part.originalPartId));
        const effectiveLocked = isMatch ? isNowLocked : Boolean(p.grainLocked);
        return !effectiveLocked;
      });
      setGroupConfigs((prev) =>
        prev[targetMat]
          ? {
              ...prev,
              [targetMat]: {
                ...prev[targetMat],
                noGrain: allUnlocked,
                grainDirty: false,
              },
            }
          : prev
      );
    }

    if (!previewNest) {
      showToast({
        type: 'info',
        title: isNowLocked ? 'Grain Locked' : 'Grain Unlocked',
        message: isNowLocked
          ? `${partDisplayName} grain direction locked and nest recalculated.`
          : `${partDisplayName} grain direction unlocked for rotation and nest recalculated.`,
      });
    }
  };

  const handleUnlockGrainAndRenest = handleToggleGrain;

  const commitPushToMto = (itemsToAdd, currentSourceFile) => {
    const existingCutlistForFile =
      jobData?.items?.filter(
        (it) =>
          (it.source === 'cv-pnc' || it.source === 'cv-import') &&
          (!it.sourceFile || it.sourceFile === currentSourceFile)
      ) || [];
    const existingOtherFiles =
      jobData?.items?.filter(
        (it) =>
          (it.source === 'cv-pnc' || it.source === 'cv-import') &&
          it.sourceFile &&
          it.sourceFile !== currentSourceFile
      ) || [];
    const isUpdatingSameFile = existingCutlistForFile.length > 0;

    if (setJobData) {
      setJobData((prev) => {
        const retained = prev.items.filter(
          (it) =>
            (it.source !== 'cv-pnc' && it.source !== 'cv-import') ||
            (it.sourceFile && it.sourceFile !== currentSourceFile)
        );
        return {
          ...prev,
          items: [...retained, ...itemsToAdd],
        };
      });
    } else {
      onAddItems(itemsToAdd);
    }

    showToast({
      type: 'success',
      title: isUpdatingSameFile
        ? 'Takeoff Synchronized'
        : existingOtherFiles.length > 0
        ? 'Cutlist Appended to MTO'
        : 'Takeoff Updated',
      message: `${isUpdatingSameFile ? 'Updated' : 'Added'} ${itemsToAdd.length} material line${
        itemsToAdd.length === 1 ? '' : 's'
      } in MTO document${existingOtherFiles.length > 0 ? ` (kept ${existingOtherFiles.length} from earlier imports)` : ''}.`,
    });
  };

  // Push Selected Groups to Right Panel MTO
  const handlePushSelectedToMto = () => {
    if (!parseResult || !parseResult.materialGroups) return;

    const currentSourceFile = loadedPnc?.fileName || 'cv-text';
    const itemsToAdd = [];
    const skippedUnplaced = [];
    const groupsWithUnplaced = [];
    const groupsWithPendingGrain = [];

    parseResult.materialGroups.forEach((grp) => {
      const cfg = groupConfigs[grp.material];
      if (!cfg || !cfg.selected) return;

      if (cfg.grainDirty) {
        groupsWithPendingGrain.push(grp.material);
      }

      const nestRes = groupNestCalculations[grp.material];
      const sheetQty = nestRes?.bufferedSheets ?? 0;
      const unplacedCount = nestRes?.unplacedParts?.length || 0;
      if (sheetQty <= 0) {
        skippedUnplaced.push(grp.material);
        return;
      }
      if (unplacedCount > 0) {
        groupsWithUnplaced.push(`${grp.material} (${unplacedCount} unplaced)`);
      }
      const targetSize = cfg.sheetSize || grp.defaultSheetSize || stockSheetSize;

      let category = 'laid_up';
      let sides = '2S';
      let substrate = cfg.substrate || 'PB';

      if (cfg.category === 'laid_up_2s') {
        category = 'laid_up';
        sides = '2S';
      } else if (cfg.category === 'laid_up_1s') {
        category = 'laid_up';
        sides = '1S';
      } else if (cfg.category === 'loose') {
        category = 'loose';
        sides = 'LOOSE SHEET';
        substrate = '';
      } else if (cfg.category === 'solid_surface') {
        category = 'solid_surface';
        sides = '';
        substrate = 'SS';
      }

      itemsToAdd.push({
        id: generateId(),
        source: loadedPnc ? 'cv-pnc' : 'cv-import',
        sourceFile: currentSourceFile,
        category,
        qty: sheetQty,
        thickness: category === 'loose' ? '' : (cfg.thickness || '3/4"'),
        materialName: cfg.faceLaminate || grp.material,
        originalMaterialTag: grp.material,
        substrate,
        sheetSize: targetSize,
        sides,
        faceLaminate: cfg.faceLaminate || null,
        backLaminate: cfg.backLaminate || null,
        sameOnBothSides: cfg.sameOnBothSides !== false,
        backerType: cfg.category === 'laid_up_1s' ? (cfg.backerType || null) : null,
        customOverrideText: cfg.customOverrideText || null,
      });
    });

    if (itemsToAdd.length === 0) {
      showToast({
        type: 'warning',
        title: skippedUnplaced.length > 0 ? 'No Placeable Sheets' : 'No Groups Selected',
        message:
          skippedUnplaced.length > 0
            ? `Selected groups (${skippedUnplaced.join(', ')}) have 0 placed sheets—check sheet size or unlock grain before syncing.`
            : 'Please check at least one material group to push to the MTO document.',
      });
      return;
    }

    if (groupsWithUnplaced.length > 0 || groupsWithPendingGrain.length > 0) {
      setPendingPush({
        itemsToAdd,
        currentSourceFile,
        groupsWithUnplaced,
        groupsWithPendingGrain,
      });
      return;
    }

    commitPushToMto(itemsToAdd, currentSourceFile);
  };

  return (
    <div className="space-y-5">
      {/* 1. Import Actions Bar */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDrop}
        className="neu-pressed p-4 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl flex flex-col items-center justify-center text-center gap-2"
      >
        <div className="w-10 h-10 rounded-full bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-400 flex items-center justify-center">
          <Icon name="cloud_upload" className="text-2xl text-blue-700 dark:text-blue-400" />
        </div>
        <div>
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200 block">
            Drag &amp; Drop Cabinet Vision Cutlist (.pnc, .csv, .txt, .xml)
          </span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Native support for Cabinet Vision .PNC Package databases &amp; text cutlists
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
          {/* Browse File */}
          <label
            htmlFor="cv-file-upload-input"
            className="neu-btn px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer flex items-center gap-1.5"
          >
            <Icon name="folder_open" className="text-base text-slate-500 dark:text-slate-400" />
            <span>Browse File</span>
            <input
              id="cv-file-upload-input"
              name="cvFileUpload"
              type="file"
              accept=".pnc,.csv,.txt,.tsv,.xml"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) await handleProcessFile(f);
                e.target.value = '';
              }}
            />
          </label>

          {/* Paste Clipboard */}
          <button
            type="button"
            onClick={handlePasteClipboard}
            className="neu-btn px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
          >
            <Icon name="content_paste" className="text-base text-slate-500 dark:text-slate-400" />
            <span>Paste Clipboard</span>
          </button>

          {/* Load Sample CV Cutlist */}
          <button
            type="button"
            onClick={handleLoadSample}
            className="neu-btn px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
            title="Load sample Cabinet Vision CSV cutlist with 9 parts"
          >
            <Icon name="table_chart" className="text-base text-slate-500 dark:text-slate-400" />
            <span>Load Sample CSV</span>
          </button>

          {/* Load Futrus - Two Kings (.PNC) */}
          <button
            type="button"
            onClick={handleLoadFutrusPnc}
            className="neu-btn px-3 py-1.5 text-xs font-bold text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 flex items-center gap-1.5 border border-blue-300/60 dark:border-blue-800/60"
            title="Load Futrus - Two Kings.pnc Cabinet Vision database (30 parts across 3 assemblies)"
          >
            <Icon name="storage" className="text-base text-blue-600 dark:text-blue-400" />
            <span>Load Futrus - Two Kings (.PNC)</span>
          </button>
        </div>

        {/* If folder linked has CV exports, display quick-select chips */}
        {detectedFiles?.cvExports && detectedFiles.cvExports.length > 0 && (
          <div className="mt-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/80 w-full flex items-center justify-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Found in linked folder:
            </span>
            {detectedFiles.cvExports.map((f, i) => {
              const isPnc = f.name.toLowerCase().endsWith('.pnc') || f.isPnc;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleLoadDetectedFile(f)}
                  className={`neu-btn px-2 py-0.5 text-[11px] font-semibold flex items-center gap-1 ${
                    isPnc
                      ? 'text-blue-700 dark:text-blue-400 font-bold border border-blue-400/40'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  <Icon name={isPnc ? 'storage' : 'description'} className="text-xs" />
                  <span>{f.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* PNC Active Project Banner */}
      {loadedPnc && (
        <div className="neu-flat p-3.5 bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/50 rounded-xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600 dark:bg-blue-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Icon name="storage" className="text-xl text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-blue-900 dark:text-blue-200 font-geometric">
                  .PNC ACTIVE:
                </span>
                <span className="text-xs font-mono font-bold text-blue-700 dark:text-blue-400">
                  {loadedPnc.fileName}
                </span>
              </div>
              {loadedPnc.assemblies?.length > 0 && (
                <div className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
                  <span>
                    <strong>Cabinets:</strong> {loadedPnc.assemblies.length} assemblies
                  </span>
                </div>
              )}
            </div>
          </div>

          {setJobData && loadedPnc.jobInfo && (
            <button
              type="button"
              onClick={handleSyncJobMeta}
              className="neu-btn px-3 py-1.5 text-xs font-bold text-blue-700 dark:text-blue-300 hover:text-blue-800 dark:hover:text-white flex items-center gap-1.5"
              title="Sync Job Name, Job #, and Client into the Project Header"
            >
              <Icon name="sync" className="text-base text-blue-600 dark:text-blue-400" />
              <span>Apply Metadata to Job</span>
            </button>
          )}
        </div>
      )}

      {/* 2. Global Nesting Parameters Bar */}
      <div className="neu-card-sm p-3.5 bg-neu-base/60 border border-slate-300/40 dark:border-slate-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Icon name="tune" className="text-base text-blue-600 dark:text-blue-400" />
            <span className="text-xs font-bold text-slate-700 dark:text-slate-200 font-geometric">
              NESTING CONTROLS
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-mono">
              {wastePercent === 0 || bufferMode === 'net'
                ? 'Net Nest (0% Buffer)'
                : bufferMode === 'area'
                ? `Smart Offcut Buffer (${wastePercent}%)`
                : `Flat Sheet Buffer (${wastePercent}%)`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Dynamic Re-Nest Action Button */}
            <button
              type="button"
              onClick={() => handleRenest()}
              disabled={isRenesting}
              className={`neu-btn px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-all ${
                isRenesting
                  ? 'text-blue-500 cursor-wait bg-blue-50/50 dark:bg-blue-950/40'
                  : hasPendingRenest
                    ? 'text-blue-600 dark:text-blue-400 border border-blue-500/50 bg-blue-500/10 animate-pulse shadow-sm'
                    : 'text-blue-700 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300'
              }`}
              title="Recalculate 2D guillotine nest layouts across all material groups"
            >
              <Icon name="autorenew" className={`text-base ${isRenesting ? 'animate-spin' : ''}`} />
              <span>{isRenesting ? 'Re-Nesting...' : hasPendingRenest ? 'Re-Nest (Pending)' : 'Re-Nest'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSmartcutConfig(!showSmartcutConfig)}
              className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 flex items-center gap-1"
            >
              <span>Smartcut.dev API</span>
              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                Coming Soon
              </span>
              {showSmartcutConfig ? <Icon name="expand_less" className="text-base" /> : <Icon name="expand_more" className="text-base" />}
            </button>
          </div>
        </div>

        {/* Global Controls Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Default Stock Sheet */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="nest-stock-sheet-size" className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider cursor-pointer">
                Sheet Size
              </label>
              <button
                type="button"
                onClick={handleApplySheetSizeToAll}
                className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                title="Apply this sheet size to all non-solid-surface groups"
              >
                Apply to All
              </button>
            </div>
            <select
              id="nest-stock-sheet-size"
              name="stockSheetSize"
              value={stockSheetSize}
              onChange={(e) => handleStockSheetSizeChange(e.target.value)}
              className="neu-pressed px-2.5 py-1 text-xs font-semibold w-full text-slate-700 dark:text-slate-200 focus:outline-none"
            >
              <option value="4x8">4x8 (48" × 96")</option>
              <option value="5x10">5x10 (60" × 120")</option>
              <option value="5x12">5x12 (60" × 144")</option>
              <option value="61x109">61x109 (61" × 109" MCP)</option>
              <option value="30x144">30x144 (Solid Surface)</option>
              <option value="36x144">36x144 (Solid Surface)</option>
            </select>
          </div>

          {/* Saw Blade Kerf */}
          <div>
            <div className="mb-1">
              <label htmlFor="nest-saw-kerf" className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider cursor-pointer">
                Blade Kerf (in)
              </label>
            </div>
            <input
              id="nest-saw-kerf"
              name="sawKerf"
              type="number"
              step="0.0625"
              min="0"
              max="1"
              value={kerf}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setKerf(isNaN(val) ? 0 : val);
              }}
              className="neu-pressed px-2.5 py-1 text-xs font-semibold w-full text-slate-700 dark:text-slate-200 focus:outline-none"
            />
          </div>

          {/* Perimeter Edge Trim */}
          <div>
            <div className="mb-1">
              <label htmlFor="nest-edge-trim" className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider cursor-pointer">
                Edge Trim (in)
              </label>
            </div>
            <input
              id="nest-edge-trim"
              name="edgeTrim"
              type="number"
              step="0.125"
              min="0"
              max="2"
              value={edgeTrim}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setEdgeTrim(isNaN(val) ? 0 : val);
              }}
              className="neu-pressed px-2.5 py-1 text-xs font-semibold w-full text-slate-700 dark:text-slate-200 focus:outline-none"
            />
          </div>

          {/* Waste / Buffer Factor */}
          <div>
            <div className="mb-1">
              <label htmlFor="nest-waste-percent" className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider cursor-pointer">
                Waste Buffer (%)
              </label>
            </div>
            <input
              id="nest-waste-percent"
              name="wastePercent"
              type="number"
              step="1"
              min="0"
              max="50"
              value={wastePercent}
              onChange={(e) => {
                const raw = parseInt(e.target.value, 10);
                const val = isNaN(raw) ? 0 : Math.max(0, Math.min(50, raw));
                setWastePercent(val);
                if (val === 0) {
                  setBufferMode('net');
                } else {
                  lastNonZeroWasteRef.current = val;
                  if (bufferMode === 'net') setBufferMode('area');
                }
              }}
              className="neu-pressed px-2.5 py-1 text-xs font-semibold w-full text-slate-700 dark:text-slate-200 focus:outline-none"
            />
          </div>
        </div>

        {/* Buffer Calculation Strategy Selector */}
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
            <span className="text-[11px] font-semibold">Buffer Strategy:</span>
            <div className="neu-well inline-flex p-0.5 gap-0.5">
              <button
                type="button"
                onClick={() => {
                  const nextWaste = wastePercent === 0 ? (lastNonZeroWasteRef.current || 10) : wastePercent;
                  setBufferMode('area');
                  if (wastePercent === 0) setWastePercent(nextWaste);
                  handleRenest('area', nextWaste);
                }}
                className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all ${
                  bufferMode === 'area'
                    ? 'neu-btn-active text-blue-700 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Unused sheet offcut covers waste first. Only adds an extra sheet if waste exceeds available offcut."
              >
                Smart Area (Recommended)
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextWaste = wastePercent === 0 ? (lastNonZeroWasteRef.current || 10) : wastePercent;
                  setBufferMode('flat');
                  if (wastePercent === 0) setWastePercent(nextWaste);
                  handleRenest('flat', nextWaste);
                }}
                className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all ${
                  bufferMode === 'flat'
                    ? 'neu-btn-active text-blue-700 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Applies flat sheet count multiplier"
              >
                Flat Sheet %
              </button>
              <button
                type="button"
                onClick={() => {
                  setBufferMode('net');
                  setWastePercent(0);
                  handleRenest('net', 0);
                }}
                className={`px-2.5 py-1 rounded text-[11px] font-bold transition-all ${
                  bufferMode === 'net'
                    ? 'neu-btn-active text-blue-700 dark:text-blue-400'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
                title="Exact net sheets with zero waste buffer"
              >
                Net Exact (0%)
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label
              htmlFor="exp-shaped-render-toggle"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300/70 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800/50 cursor-pointer select-none hover:border-indigo-400 transition-colors"
              title="Experimental: Render full shaped part perimeters and interior CNC cutouts from .PNC geometry"
            >
              <input
                id="exp-shaped-render-toggle"
                type="checkbox"
                checked={experimentalShapedRender}
                onChange={(e) => setExperimentalShapedRender(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-indigo-600 border-slate-300 focus:ring-0 cursor-pointer"
              />
              <Icon name="science" className="text-sm text-indigo-600 dark:text-indigo-400" />
              <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                Shaped Part Render
              </span>
              <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-200">
                Experimental
              </span>
            </label>

            <div className="text-[11px] text-slate-500 dark:text-slate-400 italic">
              {bufferMode === 'area'
                ? 'Offcut on nested sheets absorbs waste buffer before adding sheets.'
                : bufferMode === 'net'
                ? 'Order strictly the net sheets nested by the engine.'
                : 'Direct sheet multiplier threshold.'}
            </div>
          </div>
        </div>

        {/* Smartcut API Configuration Accordion */}
        {showSmartcutConfig && (
          <div className="mt-2 pt-2 border-t border-slate-300 dark:border-slate-700 space-y-2 opacity-75">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label htmlFor="smartcut-api-key-input" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Smartcut.dev API Key <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">(Coming Soon — currently uses local 2D guillotine nesting)</span>
              </label>
              <label htmlFor="smartcut-use-toggle" className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 cursor-not-allowed">
                <input
                  id="smartcut-use-toggle"
                  name="useSmartcut"
                  type="checkbox"
                  checked={false}
                  disabled
                  className="rounded text-blue-600"
                />
                <span>Cloud Optimization (Coming Soon)</span>
              </label>
            </div>
            <div className="flex gap-2">
              <input
                id="smartcut-api-key-input"
                name="smartcutApiKey"
                type="password"
                disabled
                placeholder="Smartcut.dev cloud integration coming soon..."
                value={smartcutApiKey}
                onChange={() => {}}
                className="neu-pressed px-3 py-1.5 text-xs flex-1 text-slate-500 dark:text-slate-400 focus:outline-none cursor-not-allowed"
              />
            </div>
          </div>
        )}
      </div>

      {/* Dynamic Re-Nesting Visual Loading Banner */}
      {isRenesting && (
        <div className="flex items-center justify-center gap-2.5 p-3 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-700 dark:text-blue-300 text-xs font-semibold animate-pulse shadow-inner">
          <Icon name="autorenew" className="text-base animate-spin text-blue-600 dark:text-blue-400" />
          <span>Recalculating 2D guillotine cut nests, blade kerfs &amp; offcut utilization...</span>
        </div>
      )}

      {/* 3. Raw Cutlist / Text Editor (Collapsible if PNC is active) */}
      {!loadedPnc && (
        <div className="neu-card-sm p-3.5 bg-neu-base/60 border border-slate-300/40 dark:border-slate-800">
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="raw-cv-cutlist-textarea" className="text-xs font-bold text-slate-700 dark:text-slate-200 font-geometric cursor-pointer">
              RAW CUTLIST DATA (CSV / TSV / S2M TEXT)
            </label>
            {rawText && (
              <button
                type="button"
                onClick={() => setRawText('')}
                className="text-[11px] text-rose-500 hover:text-rose-600 font-semibold"
              >
                Clear
              </button>
            )}
          </div>
          <textarea
            id="raw-cv-cutlist-textarea"
            name="rawCutlistData"
            rows={4}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Paste Cabinet Vision cutlist CSV rows here..."
            className="neu-pressed p-2.5 text-xs font-mono w-full text-slate-800 dark:text-slate-200 focus:outline-none resize-y"
          />
        </div>
      )}

      {/* 4. Detected Material Groups & Yield Calculations Table */}
      {parseResult && parseResult.materialGroups && parseResult.materialGroups.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 font-geometric">
                DETECTED MATERIAL GROUPS ({parseResult.materialGroups.length})
              </span>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              Total Parts: <strong>{parseResult.totalParsed}</strong>
            </span>
          </div>

          <div className="neu-card-sm overflow-hidden border border-slate-300/40 dark:border-slate-800">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-200/50 dark:bg-slate-800/60 border-b border-slate-300 dark:border-slate-700 text-[11px] font-bold text-slate-600 dark:text-slate-300 font-geometric uppercase tracking-wider">
                    <th className="py-2.5 px-3 w-8">
                      <input
                        id="select-all-material-groups"
                        name="selectAllGroups"
                        aria-label="Select all material groups"
                        type="checkbox"
                        checked={Object.values(groupConfigs).every((c) => c.selected)}
                        onChange={(e) => {
                          const allChecked = e.target.checked;
                          const updated = {};
                          Object.keys(groupConfigs).forEach((k) => {
                            updated[k] = { ...groupConfigs[k], selected: allChecked };
                          });
                          setGroupConfigs(updated);
                        }}
                        className="rounded text-blue-600"
                        title="Select All"
                      />
                    </th>
                    <th scope="col" className="py-2.5 px-3">Material Tag</th>
                    <th scope="col" className="py-2.5 px-2 text-center">Parts</th>
                    <th scope="col" className="py-2.5 px-2">Sheet Size</th>
                    <th scope="col" className="py-2.5 px-2">Category</th>
                    <th scope="col" className="py-2.5 px-2 text-center">Nested Sheets</th>
                    <th scope="col" className="py-2.5 px-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                  {parseResult.materialGroups.map((grp) => {
                    const cfg = groupConfigs[grp.material] || {};
                    const nestRes = groupNestCalculations[grp.material];
                    const safeKey = grp.material.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
                    const isExpanded = expandedGroup === grp.material;

                    return (
                      <React.Fragment key={grp.material}>
                        <tr className="hover:bg-slate-100/40 dark:hover:bg-slate-800/40 transition-colors">
                          {/* Checkbox */}
                          <td className="py-3 px-3">
                            <input
                              id={`select-group-${safeKey}`}
                              name={`select_group_${safeKey}`}
                              aria-label={`Select ${grp.material}`}
                              type="checkbox"
                              checked={Boolean(cfg.selected)}
                              onChange={() => handleToggleSelectGroup(grp.material)}
                              className="rounded text-blue-600 cursor-pointer"
                            />
                          </td>

                          {/* Material Tag */}
                          <td className="py-3 px-3">
                            <div className="flex items-start gap-2">
                              <button
                                type="button"
                                onClick={() => setExpandedGroup(isExpanded ? null : grp.material)}
                                className="p-1 -ml-1 mt-0.5 rounded text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/50 dark:hover:bg-slate-700/50 transition-colors"
                                title={isExpanded ? 'Collapse parts' : 'View all parts'}
                                aria-label={isExpanded ? 'Collapse parts' : 'View all parts'}
                              >
                                <Icon name={isExpanded ? 'expand_less' : 'expand_more'} className="text-base" />
                              </button>
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => handleOpenLaminateModal(grp.material)}
                                  className="text-left font-bold text-slate-800 dark:text-slate-100 hover:text-blue-600 dark:hover:text-blue-400 transition-colors flex items-center gap-1.5 group/mat cursor-pointer"
                                  title="Click to search laminate catalog & assign"
                                >
                                  <span className="group-hover/mat:underline">{grp.material}</span>
                                  <Icon name="palette" className="text-xs text-blue-500 opacity-60 group-hover/mat:opacity-100 transition-opacity" />
                                </button>

                                {/* Assigned Laminate Badge / Quick Assign + Per-Material No Grain Toggle */}
                                <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                  {cfg.faceLaminate ? (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenLaminateModal(grp.material)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950/70 border border-blue-300 dark:border-blue-800 text-blue-800 dark:text-blue-300 text-[11px] font-bold hover:bg-blue-200 dark:hover:bg-blue-900 transition-colors shadow-sm"
                                      title="Click to change laminate"
                                    >
                                      <Icon name="palette" className="text-xs text-blue-600 dark:text-blue-400" />
                                      <span className="truncate max-w-[260px]">
                                        {cfg.faceLaminate}
                                        {cfg.category === 'laid_up_2s' && !cfg.sameOnBothSides && cfg.backLaminate && cfg.backLaminate !== cfg.faceLaminate
                                          ? ` / ${cfg.backLaminate}`
                                          : (cfg.category === 'laid_up_2s'
                                              ? ' (2S Same)'
                                              : (cfg.category === 'laid_up_1s' && cfg.backerType ? ` - ${cfg.backerType}` : ''))}
                                      </span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenLaminateModal(grp.material)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800/80 hover:bg-blue-100 dark:hover:bg-blue-950/60 border border-slate-300 dark:border-slate-700 hover:border-blue-400 text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 text-[10px] font-semibold transition-all"
                                      title="Click to search catalog & assign laminate"
                                    >
                                      <Icon name="palette" className="text-[12px] text-blue-500" />
                                      <span>Assign Laminate</span>
                                    </button>
                                  )}

                                  <label
                                    htmlFor={`no-grain-${safeKey}`}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold cursor-pointer select-none transition-colors ${
                                      cfg.noGrain
                                        ? 'bg-emerald-100 dark:bg-emerald-950/70 border-emerald-400/70 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200'
                                        : 'bg-slate-100 dark:bg-slate-800/70 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-blue-400'
                                    }`}
                                    title="Solid or non-directional pattern — allow 90° part rotation when nesting"
                                  >
                                    <input
                                      id={`no-grain-${safeKey}`}
                                      name={`no_grain_${safeKey}`}
                                      type="checkbox"
                                      checked={Boolean(cfg.noGrain)}
                                      onChange={(e) => handleToggleMaterialNoGrain(grp.material, e.target.checked)}
                                      className="w-3 h-3 rounded text-emerald-600 border-slate-400 focus:ring-0 cursor-pointer"
                                    />
                                    <span>No Grain</span>
                                  </label>

                                  {cfg.grainDirty && (
                                    <button
                                      type="button"
                                      onClick={() => handleRenest()}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/80 border border-amber-400/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold hover:bg-amber-200 dark:hover:bg-amber-900/70 transition-colors"
                                      title="Grain setting changed — click to re-nest now"
                                    >
                                      <Icon name="autorenew" className="text-[11px]" />
                                      <span>Re-nest needed</span>
                                    </button>
                                  )}
                                </div>

                                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                                  Thick: {cfg.thickness || '3/4"'} | {cfg.category === 'solid_surface' ? 'Solid Surface' : `Core: ${cfg.substrate || 'PB'}`}
                                  {grp.defaultSheetSize ? ` | PNC Sheet: ${grp.defaultSheetSize}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Parts */}
                          <td className="py-3 px-2 text-center">
                            <div className="inline-flex flex-col items-center">
                              <span className="font-bold font-mono text-slate-800 dark:text-slate-200">
                                {grp.totalParts} parts
                              </span>
                              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                {grp.totalSqFt.toFixed(2)} sq ft
                              </span>
                            </div>
                          </td>

                          {/* Sheet Size Selector */}
                          <td className="py-3 px-2">
                            <select
                              id={`group-sheet-size-${safeKey}`}
                              name={`group_sheet_size_${safeKey}`}
                              aria-label={`${grp.material} Sheet Size`}
                              value={cfg.sheetSize || grp.defaultSheetSize || stockSheetSize}
                              onChange={(e) => handleUpdateGroupConfig(grp.material, 'sheetSize', e.target.value)}
                              className="neu-pressed px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none"
                            >
                              <option value="4x8">4x8 (48" × 96")</option>
                              <option value="5x10">5x10 (60" × 120")</option>
                              <option value="5x12">5x12 (60" × 144")</option>
                              <option value="61x109">61x109 (61" × 109" MCP)</option>
                              <option value="30x144">30x144 (Solid Surface)</option>
                              <option value="36x144">36x144 (Solid Surface)</option>
                            </select>
                          </td>

                          {/* Category Selector */}
                          <td className="py-3 px-2">
                            <select
                              id={`group-category-${safeKey}`}
                              name={`group_category_${safeKey}`}
                              aria-label={`${grp.material} Category`}
                              value={cfg.category || 'laid_up_2s'}
                              onChange={(e) => handleUpdateGroupConfig(grp.material, 'category', e.target.value)}
                              className="neu-pressed px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none"
                            >
                              <option value="laid_up_2s">Laid Up 2S</option>
                              <option value="laid_up_1s">Laid Up 1S</option>
                              <option value="loose">Loose Laminate</option>
                              <option value="solid_surface">Solid Surface</option>
                            </select>
                          </td>

                          {/* Nested Sheets Calculation */}
                          <td className={`py-3 px-2 text-center transition-all duration-200 ${isRenesting ? 'opacity-40 scale-95' : ''}`}>
                            {(() => {
                              const bufferedSheets = nestRes?.bufferedSheets ?? 0;
                              const totalSheets = nestRes?.totalSheets ?? 0;
                              const unplacedCount = nestRes?.unplacedParts?.length || 0;
                              return (
                                <div className="inline-flex flex-col items-center">
                                  <span className="font-bold font-mono text-blue-700 dark:text-blue-400 text-sm">
                                    {bufferedSheets}{' '}
                                    <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                                      ({totalSheets} net)
                                    </span>
                                  </span>
                                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                                    {nestRes?.utilizationPercent || 0}% yield
                                  </span>

                                  {/* Unplaced Parts Warning Badge */}
                                  {unplacedCount > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => setPreviewNest({ nest: nestRes, material: grp.material })}
                                      className="mt-1 inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 font-bold border border-amber-400/50 hover:bg-amber-200 dark:hover:bg-amber-900/70 transition-colors"
                                      title="Some parts could not be placed on this sheet. Click to inspect and unlock grain or change sheet size."
                                    >
                                      <Icon name="warning" className="text-xs" />
                                      <span>{unplacedCount} unplaced</span>
                                    </button>
                                  )}

                                  {/* Offcut Covers Badge */}
                                  {unplacedCount === 0 && totalSheets > 0 && bufferedSheets === totalSheets && wastePercent > 0 && bufferMode === 'area' && (
                                    <div className="mt-1">
                                      <span
                                        className="inline-block text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 font-medium border border-emerald-300/40 dark:border-emerald-800/50"
                                        title="Unutilized sheet offcut fully covers requested waste buffer without needing an extra sheet"
                                      >
                                        offcut covers
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}
                          </td>

                          {/* View SVG Nest & Remove Material Actions */}
                          <td className="py-3 px-3 text-center">
                            <div className="inline-flex items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPreviewNest({ nest: nestRes, material: grp.material })}
                                className="neu-btn px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 inline-flex items-center gap-1.5"
                                title="Inspect SVG nesting sheet layout"
                              >
                                <Icon name="visibility" className="text-base text-blue-600 dark:text-blue-400" />
                                <span>View Nest</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteMaterialGroup(grp.material)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors inline-flex items-center justify-center"
                                title={`Remove ${grp.material} from nest & MTO`}
                                aria-label={`Remove ${grp.material}`}
                              >
                                <Icon name="delete" className="text-base" />
                              </button>
                            </div>
                          </td>
                        </tr>

                        {/* Expandable Part Manifest Drawer */}
                        {isExpanded && (
                          <tr className="bg-slate-50/90 dark:bg-slate-900/50">
                            <td colSpan={7} className="p-3 border-y border-slate-200 dark:border-slate-800">
                              <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                                  Parts Manifest: {grp.material} ({grp.parts.length} line items, {grp.totalParts} total pieces)
                                </span>
                                <span className="text-[11px] text-slate-500 font-mono">
                                  Total Area: {grp.totalSqFt.toFixed(2)} sq ft
                                </span>
                              </div>
                              <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1f2023]">
                                <table className="w-full text-left text-[11px]">
                                  <thead className="bg-slate-100 dark:bg-slate-800/80 sticky top-0 text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">
                                    <tr>
                                      <th className="py-1.5 px-2.5">Part Name</th>
                                      <th className="py-1.5 px-2">Cabinet Assembly</th>
                                      <th className="py-1.5 px-2 text-center">Qty</th>
                                      <th className="py-1.5 px-2 text-right">Dimensions (W × L)</th>
                                      <th className="py-1.5 px-2 text-center">Grain</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-sans">
                                    {grp.parts.map((p, pIdx) => (
                                      <tr key={p.id || pIdx} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                                        <td className="py-1.5 px-2.5 font-medium text-slate-800 dark:text-slate-200">
                                          {p.partName || p.name}{' '}
                                          {p.internalName ? (
                                            <span className="text-slate-400 font-mono">({p.internalName})</span>
                                          ) : null}
                                        </td>
                                        <td className="py-1.5 px-2 text-slate-600 dark:text-slate-400 truncate max-w-[200px]">
                                          {p.assemblyName ? (
                                            <span>
                                              {p.assemblyName} {p.assemblyNumber ? `#${p.assemblyNumber}` : ''}
                                            </span>
                                          ) : (
                                            '—'
                                          )}
                                        </td>
                                        <td className="py-1.5 px-2 text-center font-mono font-bold text-blue-600 dark:text-blue-400">
                                          {p.qty}
                                        </td>
                                        <td className="py-1.5 px-2 text-right font-mono text-slate-700 dark:text-slate-300">
                                          {p.width}" × {p.length}"
                                        </td>
                                        <td className="py-1.5 px-2 text-center">
                                          <span
                                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                              p.grainLocked
                                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400'
                                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                                            }`}
                                          >
                                            {p.grainLocked ? 'Locked' : 'Free'}
                                          </span>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 5. Push Action Strip */}
          {(() => {
            const currentSourceFile = loadedPnc?.fileName || 'cv-text';
            const hasSameSource = jobData?.items?.some(
              (it) =>
                (it.source === 'cv-pnc' || it.source === 'cv-import') &&
                (!it.sourceFile || it.sourceFile === currentSourceFile)
            );
            const hasOtherSource = jobData?.items?.some(
              (it) =>
                (it.source === 'cv-pnc' || it.source === 'cv-import') &&
                it.sourceFile &&
                it.sourceFile !== currentSourceFile
            );
            return (
              <div className="flex items-center justify-between pt-2">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  Selected: <strong>{Object.values(groupConfigs).filter((c) => c.selected).length}</strong> of{' '}
                  {parseResult.materialGroups.length} material groups
                </div>
                <button
                  type="button"
                  onClick={handlePushSelectedToMto}
                  className="neu-btn-primary px-5 py-2 text-xs font-bold flex items-center gap-2 shadow-md"
                >
                  <Icon
                    name={hasSameSource ? 'sync' : hasOtherSource ? 'playlist_add' : 'arrow_forward'}
                    className="text-base text-white"
                  />
                  <span>
                    {hasSameSource
                      ? 'Update Takeoff in MTO Document'
                      : hasOtherSource
                      ? 'Append Cutlist to MTO Document'
                      : 'Push to MTO Document'}
                  </span>
                </button>
              </div>
            );
          })()}
        </div>
      )}

      {/* Material No Grain Re-Nest Prompt */}
      <ConfirmDialog
        isOpen={Boolean(grainRenestPrompt)}
        title={
          grainRenestPrompt?.noGrain
            ? 'Re-Nest Without Grain Lock?'
            : 'Re-Nest With Grain Lock?'
        }
        message={
          grainRenestPrompt
            ? grainRenestPrompt.noGrain
              ? `"No Grain" checked for ${grainRenestPrompt.material}. All parts in this material can rotate 90° for tighter yield. Re-nest now to recalculate sheet counts?`
              : `"No Grain" unchecked for ${grainRenestPrompt.material}. Parts in this material will be locked to grain direction. Re-nest now to recalculate sheet counts?`
            : ''
        }
        confirmLabel="Re-Nest Now"
        cancelLabel="Not Now"
        variant="primary"
        onConfirm={() => {
          if (grainRenestPrompt) {
            applyGrainOverridesToParseResult({
              [grainRenestPrompt.material]: grainRenestPrompt.noGrain,
            });
            setGrainRenestPrompt(null);
            handleRenest();
          }
        }}
        onCancel={() => setGrainRenestPrompt(null)}
      />

      {/* Unplaced Parts / Pending Grain Push Confirmation */}
      <ConfirmDialog
        isOpen={Boolean(pendingPush)}
        title={
          pendingPush?.groupsWithUnplaced?.length > 0
            ? 'Push Takeoff With Unplaced Parts?'
            : 'Push With Un-Applied Grain Changes?'
        }
        message={
          pendingPush
            ? [
                pendingPush.groupsWithPendingGrain?.length > 0
                  ? `Grain setting changed for ${pendingPush.groupsWithPendingGrain.join(', ')} without re-nesting yet.`
                  : '',
                pendingPush.groupsWithUnplaced?.length > 0
                  ? `These material groups have parts that did not fit on their stock sheets and are NOT included in sheet counts: ${pendingPush.groupsWithUnplaced.join(', ')}.`
                  : '',
                'Re-nest or inspect View Nest first, or proceed anyway.',
              ]
                .filter(Boolean)
                .join(' ')
            : ''
        }
        confirmLabel="Push Anyway"
        cancelLabel="Cancel & Inspect"
        variant="danger"
        onConfirm={() => {
          if (pendingPush) {
            commitPushToMto(pendingPush.itemsToAdd, pendingPush.currentSourceFile);
          }
          setPendingPush(null);
        }}
        onCancel={() => setPendingPush(null)}
      />

      {/* SVG Nest Preview Modal */}
      {previewNest && (
        <SvgNestModal
          nestResult={groupNestCalculations[previewNest.material] || previewNest.nest}
          materialName={previewNest.material}
          wasteBufferPercent={wastePercent}
          onToggleGrain={handleToggleGrain}
          onUnlockGrain={handleToggleGrain}
          onRenest={() => handleRenest()}
          isRenesting={isRenesting}
          hasPendingRenest={hasPendingRenest}
          experimentalShapedRender={experimentalShapedRender}
          onToggleExperimentalShapedRender={() => setExperimentalShapedRender((prev) => !prev)}
          onClose={() => {
            setPreviewNest(null);
            if (hasPendingRenest) {
              handleRenest();
            }
          }}
        />
      )}

      {/* Laminate Selector Modal */}
      {laminateModalGroup && (
        <LaminateSelectorModal
          isOpen={Boolean(laminateModalGroup)}
          onClose={() => setLaminateModalGroup(null)}
          initialData={{
            materialTag: laminateModalGroup,
            category: groupConfigs[laminateModalGroup]?.category,
            thickness: groupConfigs[laminateModalGroup]?.thickness,
            substrate: groupConfigs[laminateModalGroup]?.substrate,
            sheetSize: groupConfigs[laminateModalGroup]?.sheetSize || stockSheetSize,
            faceLaminate: groupConfigs[laminateModalGroup]?.faceLaminate,
            backLaminate: groupConfigs[laminateModalGroup]?.backLaminate,
            sameOnBothSides: groupConfigs[laminateModalGroup]?.sameOnBothSides,
            backerType: groupConfigs[laminateModalGroup]?.backerType,
            customOverrideText: groupConfigs[laminateModalGroup]?.customOverrideText,
            showNoGrainOption: true,
            noGrain: Boolean(groupConfigs[laminateModalGroup]?.noGrain),
            defaultNoGrain: Boolean(groupConfigs[laminateModalGroup]?.defaultNoGrain),
          }}
          onSave={handleSaveLaminateModal}
        />
      )}
    </div>
  );
}
