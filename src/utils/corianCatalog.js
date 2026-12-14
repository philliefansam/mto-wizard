/**
 * DuPont Corian Solid Surface Sheet Color Options Catalog
 * Extracted from K-26836-NA Corian Solid Surface Sheet Color Options PDF (99 colors).
 * Formatted as: "Corian $ColorName"
 */

const RAW_CORIAN_COLORS = [
  // Page 1 — Left Column
  { name: 'Abalone', collection: 'Standard', thicknesses: ['1/2"'] },
  { name: 'Antarctica', collection: 'Standard', thicknesses: ['1/2"'], wideWidths: true },
  { name: 'Arctic Ice', collection: 'Standard', thicknesses: ['1/2"'], notes: '10' },
  { name: 'Arrowroot', collection: 'Standard', thicknesses: ['1/2"'], notes: '9' },
  { name: 'Artista Beige', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '4' },
  { name: 'Artista Canvas', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Artista Drift', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Artista Dust', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '4' },
  { name: 'Artista Gray', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Artista Mist', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '4' },
  { name: 'Artista Mocha', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '4' },
  { name: 'Artista Sage', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Ash Aggregate', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '4' },
  { name: 'Ash Concrete', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '4' },
  { name: 'Aurora', collection: 'Standard', thicknesses: ['1/2"'] },
  { name: 'Bisque', collection: 'Standard', thicknesses: ['1/4"', '1/2"'] },
  { name: 'Bone', collection: 'Standard', thicknesses: ['1/4"', '1/2"'] },
  { name: 'Calacatta Greige', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '14' },
  { name: 'Cameo White', collection: 'Standard', thicknesses: ['1/4"', '1/2"', '3/4"'], wideWidths: true },
  { name: 'Canvas', collection: 'Standard', thicknesses: ['1/2"'], notes: '1' },
  { name: 'Carbon Aggregate', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '4' },
  { name: 'Carbon Concrete', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '4' },
  { name: 'Carrara Crema', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },

  // Page 1 — Right Column
  { name: 'Carrara Lino', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Cirrus White', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'City Roast', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '7' },
  { name: 'Clam Shell', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Concrete', collection: 'Standard', thicknesses: ['1/2"'], notes: '7' },
  { name: 'Cosmos Prima', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '4' },
  { name: 'Deep Anthracite', collection: 'DeepColor', thicknesses: ['1/2"'], notes: '6' },
  { name: 'Deep Black Quartz', collection: 'DeepColor', thicknesses: ['1/2"'] },
  { name: 'Deep Cloud', collection: 'DeepColor', thicknesses: ['1/2"'], notes: '8' },
  { name: 'Deep Espresso', collection: 'DeepColor', thicknesses: ['1/2"'], notes: '8' },
  { name: 'Deep Mink', collection: 'DeepColor', thicknesses: ['1/2"'], notes: '8' },
  { name: 'Deep Night Sky', collection: 'DeepColor', thicknesses: ['1/2"'] },
  { name: 'Deep Nocturne', collection: 'DeepColor', thicknesses: ['1/2"'], notes: '8' },
  { name: 'Deep Sable', collection: 'DeepColor', thicknesses: ['1/2"'], notes: '8' },
  { name: 'Deep Storm', collection: 'DeepColor', thicknesses: ['1/2"'], notes: '8' },
  { name: 'Deep Titanium', collection: 'DeepColor', thicknesses: ['1/2"'], notes: '8' },
  { name: 'Designer White', collection: 'Standard', thicknesses: ['1/4"', '1/2"'] },
  { name: 'Doeskin', collection: 'Standard', thicknesses: ['1/2"'], notes: '8' },
  { name: 'Domino Terrazzo', collection: 'Private Collection', thicknesses: ['1/2"'] },
  { name: 'Dove', collection: 'Standard', thicknesses: ['1/2"'], notes: '1' },
  { name: 'Dune Prima', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Elegant Gray', collection: 'Standard', thicknesses: ['1/2"'] },
  { name: 'Evening Prima', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '5' },
  { name: 'Everest', collection: 'Standard', thicknesses: ['1/2"'] },

  // Page 2 — Left Column
  { name: 'Excavage', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '1' },
  { name: 'Glacier Ice', collection: 'Standard', thicknesses: ['1/4"', '1/2"'], notes: '10' },
  { name: 'Glacier White', collection: 'Standard', thicknesses: ['1/4"', '1/2"', '3/4"'], wideWidths: true },
  { name: 'Gray Onyx', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '9' },
  { name: 'Hot', collection: 'Standard', thicknesses: ['1/2"'], notes: '8' },
  { name: 'Juniper', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Laguna', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '8' },
  { name: 'Laguna Terrazzo', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '1' },
  { name: 'Lava Rock', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Limestone Prima', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Linen', collection: 'Standard', thicknesses: ['1/4"', '1/2"'], wideWidths: true },
  { name: 'Modern White', collection: 'Standard', thicknesses: ['1/2"'], wideWidths: true },
  { name: 'Natural Gray', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '4' },
  { name: 'Neutral Aggregate', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Neutral Concrete', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Nimbus Prima', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Pearl Gray', collection: 'Standard', thicknesses: ['1/2"'] },
  { name: 'Pebble Lane', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '1' },
  { name: 'Peppered Terrazzo', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '1' },
  { name: 'Platinum', collection: 'Standard', thicknesses: ['1/2"'] },
  { name: 'Provence Nuwood', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '13' },
  { name: 'Rain Cloud', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Rice Paper', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '1' },
  { name: 'Rosemary', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Sagebrush', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },

  // Page 2 — Right Column
  { name: 'Sahara', collection: 'Standard', thicknesses: ['1/2"'] },
  { name: 'Sand Storm', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Sandalwood', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Savannah', collection: 'Standard', thicknesses: ['1/2"'] },
  { name: 'Silver Birch', collection: 'Standard', thicknesses: ['1/2"'] },
  { name: 'Silver Gray', collection: 'Standard', thicknesses: ['1/2"'] },
  { name: 'Smoke Drift Prima', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Sorrel', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '4' },
  { name: 'Sparkling Granita', collection: 'Standard', thicknesses: ['1/2"'] },
  { name: 'Sparkling White', collection: 'Standard', thicknesses: ['1/2"'], notes: '3' },
  { name: 'Stonecrest Smoke', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '14' },
  { name: 'Stonique', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '1' },
  { name: 'Travertine Firenze', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '12' },
  { name: 'Travertine Roma', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '12' },
  { name: 'Vasto Greige', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '14' },
  { name: 'Vasto Laguna', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '14a' },
  { name: 'Venaro White', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Verdant', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '8' },
  { name: 'Weathered Aggregate', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '4' },
  { name: 'Weathered Concrete', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '4' },
  { name: 'Whipped Cream', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Whisper', collection: 'Standard', thicknesses: ['1/2"'], notes: '1' },
  { name: 'White Jasmine', collection: 'Standard', thicknesses: ['1/2"'], notes: '1' },
  { name: 'White Onyx', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '9' },
  { name: 'Willow', collection: 'Standard', thicknesses: ['1/2"'] },
  { name: 'Windswept Prima', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
  { name: 'Witch Hazel', collection: 'Private Collection', thicknesses: ['1/2"'], notes: '2' },
];

export const CORIAN_CATALOG = RAW_CORIAN_COLORS.map((item) => ({
  brand: 'Corian',
  name: item.name,
  number: item.thicknesses.join(' · '),
  label: `Corian ${item.name}`,
  collection: item.collection,
  thicknesses: item.thicknesses,
  wideWidths: Boolean(item.wideWidths),
  notes: item.notes || '',
}));

export const CORIAN_COLOR_NAMES = CORIAN_CATALOG.map((item) => item.label);

/**
 * Filter Corian solid surface catalog items matching a search query.
 * Matches against color name, collection, or full "Corian ..." label.
 * @param {string} query
 * @param {number} limit
 * @returns {Array<{brand: string, name: string, number: string, label: string, collection: string, thicknesses: string[], wideWidths: boolean}>}
 */
export function searchCorian(query, limit = 12) {
  if (!query || typeof query !== 'string') return [];
  const q = query.trim().toLowerCase();
  if (q.length === 0) return [];

  if (q === 'corian' || q === 'corian ') {
    return CORIAN_CATALOG.slice(0, limit);
  }

  const strippedQ = q.replace(/^corian\s+/i, '').trim();
  const searchQ = strippedQ.length > 0 ? strippedQ : q;
  const tokens = searchQ.split(/\s+/).filter(Boolean);

  const matches = CORIAN_CATALOG.filter((item) => {
    const hay = `${item.label} ${item.name} ${item.collection} ${item.thicknesses.join(' ')}`.toLowerCase();
    return tokens.every((token) => hay.includes(token));
  });

  const escapedQ = searchQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const wordRegex = new RegExp(`\\b${escapedQ}`, 'i');

  matches.sort((a, b) => {
    const aName = a.name.toLowerCase();
    const bName = b.name.toLowerCase();

    const aExact = aName === searchQ;
    const bExact = bName === searchQ;
    if (aExact && !bExact) return -1;
    if (!aExact && bExact) return 1;

    const aPrefix = aName.startsWith(searchQ);
    const bPrefix = bName.startsWith(searchQ);
    if (aPrefix && !bPrefix) return -1;
    if (!aPrefix && bPrefix) return 1;

    const aWord = wordRegex.test(a.name);
    const bWord = wordRegex.test(b.name);
    if (aWord && !bWord) return -1;
    if (!aWord && bWord) return 1;

    return a.name.localeCompare(b.name);
  });

  return matches.slice(0, limit);
}
