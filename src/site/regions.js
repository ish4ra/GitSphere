// Continental regions (UN M49 geoscheme) for browsing countries by region.
// Kosovo (XK), which has no M49 code, is placed in Europe.
const REGION_CODES = {
  Africa: `DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU YT MA MZ
    NA NE NG RE RW SH ST SN SC SL SO ZA SS SD TZ TG TN UG EH ZM ZW IO TF`,
  Americas: `AI AG AR AW BS BB BZ BM BO BQ BV BR VG CA KY CL CO CR CU CW DM DO EC SV FK GF GL GD GP GT GY HT HN JM MQ MX
    MS NI PA PY PE PR BL KN LC MF PM VC SX GS SR TT TC US VI UY VE`,
  Asia: `AF AM AZ BH BD BT BN KH CN CY GE HK IN ID IR IQ IL JP JO KZ KW KG LA LB MO MY MV MN MM NP KP OM PK PS PH QA
    SA SG KR LK SY TW TJ TH TL TR TM AE UZ VN YE`,
  Europe: `AX AL AD AT BY BE BA BG HR CZ DK EE FO FI FR DE GI GR GG VA HU IS IE IM IT JE XK LV LI LT LU MT MD MC ME NL
    MK NO PL PT RO RU SM RS SK SI ES SJ SE CH UA GB`,
  Oceania: `AS AU CX CC CK FJ PF GU HM KI MH FM NR NC NZ NU NF MP PW PG PN WS SB TK TO TV UM VU WF`,
  Antarctica: 'AQ',
};

export const REGIONS = Object.keys(REGION_CODES);

const BY_CODE = new Map();
for (const [region, codes] of Object.entries(REGION_CODES)) {
  for (const code of codes.trim().split(/\s+/)) BY_CODE.set(code, region);
}

export function regionOf(code) {
  return BY_CODE.get(String(code || '').toUpperCase()) || null;
}

export const REGION_CODE_COUNT = BY_CODE.size;
