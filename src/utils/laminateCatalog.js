import { WILSONART_CATALOG, searchWilsonart } from './wilsonartCatalog.js';
import { FORMICA_CATALOG, searchFormica } from './formicaCatalog.js';
import { CORIAN_CATALOG, searchCorian } from './corianCatalog.js';

export { WILSONART_CATALOG, searchWilsonart } from './wilsonartCatalog.js';
export { FORMICA_CATALOG, searchFormica } from './formicaCatalog.js';
export { CORIAN_CATALOG, CORIAN_COLOR_NAMES, searchCorian } from './corianCatalog.js';

/**
 * Unified catalog search across Wilsonart, Formica, and Corian standards.
 * Returns segmented results for each brand and a flattened list for keyboard navigation.
 *
 * @param {string} query
 * @param {number} limitPerBrand
 * @param {{ preferBrand?: 'wilsonart' | 'formica' | 'corian' | null }} options
 */
export function searchLaminates(query, limitPerBrand = 8, options = {}) {
  if (!query || typeof query !== 'string') {
    return { wilsonart: [], formica: [], corian: [], all: [], totalMatches: 0 };
  }

  const q = query.trim().toLowerCase();
  if (q.length === 0) {
    return { wilsonart: [], formica: [], corian: [], all: [], totalMatches: 0 };
  }

  // Brand-targeted queries
  const isWilsonartOnly = q.startsWith('wilsonart') || q.startsWith('wa ');
  const isFormicaOnly = q.startsWith('formica');
  const isCorianOnly = q.startsWith('corian');
  const isAnyBrandTargeted = isWilsonartOnly || isFormicaOnly || isCorianOnly;

  const wilsonartMatches =
    isAnyBrandTargeted && !isWilsonartOnly
      ? []
      : searchWilsonart(query, limitPerBrand).map((item) => ({
          ...item,
          brand: 'Wilsonart',
        }));

  const formicaMatches =
    isAnyBrandTargeted && !isFormicaOnly
      ? []
      : searchFormica(query, limitPerBrand).map((item) => ({
          ...item,
          brand: 'Formica',
        }));

  const corianMatches =
    isAnyBrandTargeted && !isCorianOnly
      ? []
      : searchCorian(query, limitPerBrand).map((item) => ({
          ...item,
          brand: 'Corian',
        }));

  const segments =
    options?.preferBrand === 'corian'
      ? [
          ['corian', corianMatches],
          ['wilsonart', wilsonartMatches],
          ['formica', formicaMatches],
        ]
      : [
          ['wilsonart', wilsonartMatches],
          ['formica', formicaMatches],
          ['corian', corianMatches],
        ];

  // Assign linear globalIndex in display order so keyboard arrows match visual order
  let indexCounter = 0;
  const indexed = { wilsonart: [], formica: [], corian: [] };
  const all = [];

  for (const [key, list] of segments) {
    indexed[key] = list.map((item) => {
      const entry = { ...item, globalIndex: indexCounter++ };
      all.push(entry);
      return entry;
    });
  }

  return {
    wilsonart: indexed.wilsonart,
    formica: indexed.formica,
    corian: indexed.corian,
    all,
    totalMatches: all.length,
  };
}
