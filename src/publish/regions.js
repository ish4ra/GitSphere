// Geographic grouping used only for presentation: browsing countries by
// region on GitHub instead of scrolling one long A–Z list. Based on the UN
// M49 geoscheme, grouped into seven familiar continents. Attribution and
// rankings never depend on this table.

import { COUNTRIES } from '../countries.js';

export const REGIONS = Object.freeze([
  {
    id: 'africa',
    name: 'Africa',
    emoji: '🌍',
    subregions: [
      ['Northern Africa', 'DZ EG EH LY MA SD TN'],
      ['Western Africa', 'BF BJ CI CV GH GM GN GW LR ML MR NE NG SH SL SN TG'],
      ['Middle Africa', 'AO CD CF CG CM GA GQ ST TD'],
      ['Eastern Africa', 'BI DJ ER ET IO KE KM MG MU MW MZ RE RW SC SO SS TZ UG YT ZM ZW'],
      ['Southern Africa', 'BW LS NA SZ ZA'],
    ],
  },
  {
    id: 'asia',
    name: 'Asia',
    emoji: '🌏',
    subregions: [
      ['Eastern Asia', 'CN HK JP KP KR MN MO TW'],
      ['South-eastern Asia', 'BN ID KH LA MM MY PH SG TH TL VN'],
      ['Southern Asia', 'AF BD BT IN IR LK MV NP PK'],
      ['Central Asia', 'KG KZ TJ TM UZ'],
      ['Western Asia', 'AE AM AZ BH CY GE IL IQ JO KW LB OM PS QA SA SY TR YE'],
    ],
  },
  {
    id: 'europe',
    name: 'Europe',
    emoji: '🌍',
    subregions: [
      ['Northern Europe', 'AX DK EE FI FO GB GG IE IM IS JE LT LV NO SE SJ'],
      ['Western Europe', 'AT BE CH DE FR LI LU MC NL'],
      ['Southern Europe', 'AD AL BA ES GI GR HR IT ME MK MT PT RS SI SM VA XK'],
      ['Eastern Europe', 'BG BY CZ HU MD PL RO RU SK UA'],
    ],
  },
  {
    id: 'north-america',
    name: 'North America',
    emoji: '🌎',
    subregions: [
      ['Northern America', 'BM CA GL PM US'],
      ['Central America', 'BZ CR GT HN MX NI PA SV'],
      ['Caribbean', 'AG AI AW BB BL BQ BS CU CW DM DO GD GP HT JM KN KY LC MF MQ MS PR SX TC TT VC VG VI'],
    ],
  },
  {
    id: 'south-america',
    name: 'South America',
    emoji: '🌎',
    subregions: [
      ['South America', 'AR BO BR CL CO EC FK GF GY PE PY SR UY VE'],
    ],
  },
  {
    id: 'oceania',
    name: 'Oceania',
    emoji: '🌏',
    subregions: [
      ['Australia and New Zealand', 'AU CC CX NF NZ'],
      ['Melanesia', 'FJ NC PG SB VU'],
      ['Micronesia', 'FM GU KI MH MP NR PW UM'],
      ['Polynesia', 'AS CK NU PF PN TK TO TV WF WS'],
    ],
  },
  {
    id: 'antarctica',
    name: 'Antarctica',
    emoji: '🧊',
    subregions: [
      ['Antarctica and sub-Antarctic islands', 'AQ BV GS HM TF'],
    ],
  },
].map((region) => Object.freeze({
  ...region,
  page: `rankings/regions/${region.id}.md`,
  subregions: Object.freeze(region.subregions.map(([name, codes]) => {
    const set = new Set(codes.split(' '));
    return Object.freeze({ name, countries: Object.freeze(COUNTRIES.filter((country) => set.has(country.code))) });
  })),
})).map((region) => Object.freeze({ ...region, countries: Object.freeze(region.subregions.flatMap((sub) => sub.countries)) })));

const BY_CODE = new Map();
for (const region of REGIONS) {
  for (const subregion of region.subregions) {
    for (const country of subregion.countries) BY_CODE.set(country.code, { region, subregion });
  }
}

/** The region and subregion a country is browsed under. */
export function regionOf(code) {
  return BY_CODE.get(code) || null;
}

export const REGION_INDEX = 'rankings/regions/README.md';
