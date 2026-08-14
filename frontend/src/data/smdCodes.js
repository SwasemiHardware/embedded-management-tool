// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

// SMD Resistor Code — Complete Reference
// Systems: 3-digit (E24/5%), 4-digit (E96/1%), EIA-96 (1%), E192 (0.1%), R-series, jumper

// ─── FORMAT ──────────────────────────────────────────────────────────────────

function fmt(v) {
  if (v === 0) return '0Ω (Jumper)';
  if (v >= 1e9)  return `${+(v / 1e9).toPrecision(4)} GΩ`;
  if (v >= 1e6)  return `${+(v / 1e6).toPrecision(4)} MΩ`;
  if (v >= 1e3)  return `${+(v / 1e3).toPrecision(4)} kΩ`;
  if (v >= 1)    return `${+v.toPrecision(4)} Ω`;
  if (v >= 0.001) return `${+(v * 1e3).toPrecision(4)} mΩ`;
  return `${+(v * 1e6).toPrecision(4)} µΩ`;
}

// ─── E-SERIES BASE VALUES ────────────────────────────────────────────────────

const E24 = [10,12,15,18,22,27,33,39,47,56,68,82];

const E96 = [
  100,102,105,107,110,113,115,118,121,124,127,130,
  133,137,140,143,147,150,154,158,162,165,169,174,
  178,182,187,191,196,200,205,210,215,221,226,232,
  237,243,249,255,261,267,274,280,287,294,301,309,
  316,324,332,340,348,357,365,374,383,392,402,412,
  422,432,442,453,464,475,487,499,511,523,536,549,
  562,576,590,604,619,634,649,665,681,698,715,732,
  750,768,787,806,825,845,866,887,909,931,953,976,
];

const E192 = [
  100,101,102,104,105,106,107,109,110,111,113,114,
  115,117,118,120,121,123,124,126,127,129,130,132,
  133,135,137,138,140,142,143,145,147,149,150,152,
  154,156,158,160,162,164,165,167,169,172,174,176,
  178,180,182,184,187,189,191,193,196,198,200,203,
  205,208,210,213,215,218,221,223,226,229,232,234,
  237,240,243,246,249,252,255,258,261,264,267,270,
  274,277,280,284,287,291,294,298,301,305,309,312,
  316,320,324,328,332,336,340,344,348,352,357,361,
  365,370,374,379,383,388,392,397,402,407,412,417,
  422,427,432,437,442,448,453,459,464,470,475,481,
  487,493,499,505,511,517,523,530,536,542,549,556,
  562,569,576,583,590,597,604,612,619,626,634,642,
  649,657,665,673,681,690,698,706,715,723,732,741,
  750,759,768,777,787,796,806,816,825,835,845,855,
  866,876,887,898,909,920,931,942,953,965,976,988,
];

// ─── EIA-96 BASE CODE TABLE ─────────────────────────────────────────────────

const EIA96 = {
  '01':100,'02':102,'03':105,'04':107,'05':110,'06':113,'07':115,'08':118,
  '09':121,'10':124,'11':127,'12':130,'13':133,'14':137,'15':140,'16':143,
  '17':147,'18':150,'19':154,'20':158,'21':162,'22':165,'23':169,'24':174,
  '25':178,'26':182,'27':187,'28':191,'29':196,'30':200,'31':205,'32':210,
  '33':215,'34':221,'35':226,'36':232,'37':237,'38':243,'39':249,'40':255,
  '41':261,'42':267,'43':274,'44':280,'45':287,'46':294,'47':301,'48':309,
  '49':316,'50':324,'51':332,'52':340,'53':348,'54':357,'55':365,'56':374,
  '57':383,'58':392,'59':402,'60':412,'61':422,'62':432,'63':442,'64':453,
  '65':464,'66':475,'67':487,'68':499,'69':511,'70':523,'71':536,'72':549,
  '73':562,'74':576,'75':590,'76':604,'77':619,'78':634,'79':649,'80':665,
  '81':681,'82':698,'83':715,'84':732,'85':750,'86':768,'87':787,'88':806,
  '89':825,'90':845,'91':866,'92':887,'93':909,'94':931,'95':953,'96':976,
};

// EIA-96 multiplier letters
const EIA96_MULT = {
  'Z': 0.001, 'Y': 0.01, 'X': 0.1, 'A': 1, 'B': 10, 'C': 100, 'D': 1000, 'E': 10000, 'F': 100000,
};

// 4-digit temperature coefficient suffix
const TEMP_CO = {
  '':   { ppm: 100, label: '100 ppm/°C' },
  'B':  { ppm: 50,  label: '50 ppm/°C' },
  'D':  { ppm: 25,  label: '25 ppm/°C' },
  'E':  { ppm: 15,  label: '15 ppm/°C' },
  'F':  { ppm: 10,  label: '10 ppm/°C' },
};

// ─── PACKAGE DATA ────────────────────────────────────────────────────────────

export const PACKAGE_INFO = {
  '01005': { metric:'0402', mm:'0.4×0.2',  power:'0.031W', voltage:'15V' },
  '0201':  { metric:'0603', mm:'0.6×0.3',  power:'0.05W',  voltage:'25V' },
  '0402':  { metric:'1005', mm:'1.0×0.5',  power:'0.0625W',voltage:'50V' },
  '0603':  { metric:'1608', mm:'1.6×0.8',  power:'0.1W',   voltage:'75V' },
  '0805':  { metric:'2012', mm:'2.0×1.25', power:'0.125W', voltage:'150V' },
  '1206':  { metric:'3216', mm:'3.2×1.6',  power:'0.25W',  voltage:'200V' },
  '1210':  { metric:'3225', mm:'3.2×2.5',  power:'0.5W',   voltage:'200V' },
  '1812':  { metric:'4532', mm:'4.5×3.2',  power:'0.75W',  voltage:'200V' },
  '2010':  { metric:'5025', mm:'5.0×2.5',  power:'0.75W',  voltage:'200V' },
  '2512':  { metric:'6332', mm:'6.3×3.2',  power:'1W',     voltage:'200V' },
};

// ─── BUILD DATABASE ──────────────────────────────────────────────────────────

const DB = new Map();

// 1. 3-digit E24 codes (±5%)
for (const base of E24) {
  for (let exp = 0; exp <= 8; exp++) {
    const v = base * Math.pow(10, exp);
    const code = `${base}${exp}`;
    DB.set(code, {
      code, value: v, display: fmt(v),
      system: '3-digit E24', tolerance: '±5%', tolPct: 5,
      min: v * 0.95, max: v * 1.05,
      note: 'Standard E24 series, 5% tolerance',
    });
  }
}

// 2. 4-digit E96 codes (±1%)
for (const base of E96) {
  for (let exp = 0; exp <= 6; exp++) {
    const v = base * Math.pow(10, exp);
    const code = `${base}${exp}`;
    DB.set(code, {
      code, value: v, display: fmt(v),
      system: '4-digit E96', tolerance: '±1%', tolPct: 1,
      min: v * 0.99, max: v * 1.01,
      note: 'Precision E96 series, 1% tolerance',
    });
    // With temp coefficient suffixes
    for (const [suffix, tc] of Object.entries(TEMP_CO)) {
      if (suffix === '') continue;
      DB.set(`${code}${suffix}`, {
        code: `${code}${suffix}`, value: v, display: fmt(v),
        system: '4-digit E96', tolerance: '±1%', tolPct: 1,
        min: v * 0.99, max: v * 1.01,
        tempCoeff: tc.label,
        note: `Precision E96, 1%, ${tc.label}`,
      });
    }
  }
}

// 3. EIA-96 codes (±1%)
for (const [baseCode, baseVal] of Object.entries(EIA96)) {
  for (const [letter, mult] of Object.entries(EIA96_MULT)) {
    const v = baseVal * mult;
    const code = `${baseCode}${letter}`;
    DB.set(code, {
      code, value: v, display: fmt(v),
      system: 'EIA-96', tolerance: '±1%', tolPct: 1,
      min: v * 0.99, max: v * 1.01,
      note: 'EIA-96 code: base + multiplier',
    });
  }
}

// 4. E192 codes (±0.1%)
for (const base of E192) {
  for (let exp = 0; exp <= 6; exp++) {
    const v = base * Math.pow(10, exp);
    const code = `${base}${exp}`;
    DB.set(`E${code}`, {
      code: `E${code}`, value: v, display: fmt(v),
      system: 'E192', tolerance: '±0.1%', tolPct: 0.1,
      min: v * 0.999, max: v * 1.001,
      note: 'Ultra-precision E192 series, 0.1% tolerance',
    });
  }
}

// 5. R-series (low-ohm)
const rEntries = [
  [0,     '0',    0,   '0Ω Jumper'],
  [0.001, 'R001', 1,   'Current sense, 1%'],
  [0.002, 'R002', 1,   'Current sense, 1%'],
  [0.005, 'R005', 1,   'Current sense, 1%'],
  [0.01,  'R01',  1,   'Current sense, 1%'],
  [0.015, 'R015', 1,   'Current sense, 1%'],
  [0.02,  'R02',  1,   'Current sense, 1%'],
  [0.022, 'R022', 1,   'Current sense, 1%'],
  [0.033, 'R033', 1,   'Current sense, 1%'],
  [0.047, 'R047', 1,   'Current sense, 1%'],
  [0.05,  'R05',  1,   'Current sense, 1%'],
  [0.056, 'R056', 1,   'Current sense, 1%'],
  [0.068, 'R068', 1,   'Current sense, 1%'],
  [0.082, 'R082', 1,   'Current sense, 1%'],
  [0.1,   'R1',   5,   'Low-ohm, 5%'],
  [0.12,  'R12',  5,   'Low-ohm, 5%'],
  [0.15,  'R15',  5,   'Low-ohm, 5%'],
  [0.18,  'R18',  5,   'Low-ohm, 5%'],
  [0.22,  'R22',  5,   'Low-ohm, 5%'],
  [0.27,  'R27',  5,   'Low-ohm, 5%'],
  [0.33,  'R33',  5,   'Low-ohm, 5%'],
  [0.39,  'R39',  5,   'Low-ohm, 5%'],
  [0.47,  'R47',  5,   'Low-ohm, 5%'],
  [0.56,  'R56',  5,   'Low-ohm, 5%'],
  [0.68,  'R68',  5,   'Low-ohm, 5%'],
  [0.82,  'R82',  5,   'Low-ohm, 5%'],
  [1,     '1R0',  5,   'Low-ohm, 5%'],
  [1.2,   '1R2',  5,   'Low-ohm, 5%'],
  [1.5,   '1R5',  5,   'Low-ohm, 5%'],
  [1.8,   '1R8',  5,   'Low-ohm, 5%'],
  [2.0,   '2R0',  5,   'Low-ohm, 5%'],
  [2.2,   '2R2',  5,   'Low-ohm, 5%'],
  [2.7,   '2R7',  5,   'Low-ohm, 5%'],
  [3.0,   '3R0',  5,   'Low-ohm, 5%'],
  [3.3,   '3R3',  5,   'Low-ohm, 5%'],
  [3.9,   '3R9',  5,   'Low-ohm, 5%'],
  [4.0,   '4R0',  5,   'Low-ohm, 5%'],
  [4.7,   '4R7',  5,   'Low-ohm, 5%'],
  [5.0,   '5R0',  5,   'Low-ohm, 5%'],
  [5.6,   '5R6',  5,   'Low-ohm, 5%'],
  [6.0,   '6R0',  5,   'Low-ohm, 5%'],
  [6.8,   '6R8',  5,   'Low-ohm, 5%'],
  [7.5,   '7R5',  5,   'Low-ohm, 5%'],
  [8.0,   '8R0',  5,   'Low-ohm, 5%'],
  [8.2,   '8R2',  5,   'Low-ohm, 5%'],
  [9.1,   '9R1',  5,   'Low-ohm, 5%'],
  [10,    '10R',  5,   'Low-ohm, 5%'],
  [12,    '12R',  5,   'Low-ohm, 5%'],
  [15,    '15R',  5,   'Low-ohm, 5%'],
  [18,    '18R',  5,   'Low-ohm, 5%'],
  [22,    '22R',  5,   'Low-ohm, 5%'],
  [27,    '27R',  5,   'Low-ohm, 5%'],
  [33,    '33R',  5,   'Low-ohm, 5%'],
  [39,    '39R',  5,   'Low-ohm, 5%'],
  [47,    '47R',  5,   'Low-ohm, 5%'],
  [56,    '56R',  5,   'Low-ohm, 5%'],
  [68,    '68R',  5,   'Low-ohm, 5%'],
  [82,    '82R',  5,   'Low-ohm, 5%'],
];
for (const [v, code, tol, note] of rEntries) {
  DB.set(code, {
    code, value: v, display: fmt(v),
    system: 'R-series', tolerance: `±${tol}%`, tolPct: tol,
    min: v * (1 - tol / 100), max: v * (1 + tol / 100),
    note,
  });
}

// ─── LOOKUP: CODE → VALUE ───────────────────────────────────────────────────

export function lookupResistor(code) {
  const c = code.trim().toUpperCase();
  const results = [];

  // Exact
  const exact = DB.get(c);
  if (exact) { results.push(exact); return results; }

  // Case-insensitive
  for (const [k, v] of DB) {
    if (k.toUpperCase() === c) results.push(v);
  }
  if (results.length) return results;

  // Prefix / contains
  for (const [k, v] of DB) {
    const ku = k.toUpperCase();
    if (ku.startsWith(c) || c.startsWith(ku)) results.push(v);
  }

  return results.slice(0, 50);
}

// ─── DETECT SYSTEM ───────────────────────────────────────────────────────────

export function detectSystem(code) {
  const c = code.trim().toUpperCase();

  if (/^0$/.test(c))                          return { system: 'Jumper', desc: 'Zero-ohm jumper / short' };
  if (/^0R\d/.test(c))                       return { system: 'R-series', desc: 'Ultra-low ohm current sense (1%)' };
  if (/^R\d/.test(c))                        return { system: 'R-series', desc: 'Low-ohm resistor (R = decimal point)' };
  if (/^\d+R\d*$/i.test(c) && c.length <= 5) return { system: 'R-series', desc: 'Low-ohm resistor (R = decimal point)' };
  if (/^E\d{3,}$/.test(c))                   return { system: 'E192 (0.1%)', desc: 'Ultra-precision E192, 0.1% tolerance' };
  if (/^\d{2}[A-Z]$/.test(c)) {
    const letter = c.slice(-1);
    const base = c.slice(0, 2);
    if (EIA96_MULT[letter] !== undefined && EIA96[base] !== undefined) {
      return { system: 'EIA-96 (1%)', desc: 'Compact 2-char + letter, 1% tolerance' };
    }
  }
  if (/^\d{4}[A-Z]?$/.test(c))              return { system: '4-digit E96 (1%)', desc: 'Precision 4-digit code, 1%' };
  if (/^\d{3}$/.test(c))                     return { system: '3-digit E24 (5%)', desc: 'Standard 3-digit code, 5%' };

  return { system: 'Unknown', desc: 'Unrecognized format' };
}

// ─── LOOKUP: VALUE → CODES ──────────────────────────────────────────────────

export function findCodesForValue(input) {
  let mult = 1;
  let clean = input.trim().toUpperCase()
    .replace(/OHM|Ω/gi, '')
    .replace(/\s/g, '');

  if (clean.endsWith('G')) { mult = 1e9;  clean = clean.slice(0, -1); }
  else if (clean.endsWith('M')) { mult = 1e6;  clean = clean.slice(0, -1); }
  else if (clean.endsWith('K')) { mult = 1e3;  clean = clean.slice(0, -1); }
  else if (clean.endsWith('R')) { mult = 1;    clean = clean.slice(0, -1); }

  const val = parseFloat(clean);
  if (isNaN(val) || val === 0) {
    // Special: 0Ω = jumper
    const j = DB.get('0');
    return j ? [j] : [];
  }

  const target = val * mult;
  const results = [];
  const tolerance = 0.03;

  for (const [, entry] of DB) {
    if (entry.value === 0) continue;
    const ratio = entry.value / target;
    if (ratio >= (1 - tolerance) && ratio <= (1 + tolerance)) {
      results.push(entry);
    }
  }

  // Sort: closest match first
  results.sort((a, b) => Math.abs(a.value - target) - Math.abs(b.value - target));
  return results.slice(0, 30);
}

// ─── EXPORTS ─────────────────────────────────────────────────────────────────

export const SYSTEMS = {
  '3-digit E24':  { label: '3-digit E24',  tol: '±5%', color: '#f59e0b', desc: 'Standard values, 2 per decade, 5% tolerance' },
  '4-digit E96':  { label: '4-digit E96',  tol: '±1%', color: '#3b82f6', desc: 'Precision values, 4-digit + optional temp coeff suffix' },
  'EIA-96':       { label: 'EIA-96',       tol: '±1%', color: '#8b5cf6', desc: 'Compact 2-digit base + letter multiplier, 1% tolerance' },
  'E192':         { label: 'E192 (0.1%)',   tol: '±0.1%', color: '#ec4899', desc: 'Ultra-precision, 0.1% tolerance, prefixed with E' },
  'R-series':     { label: 'R-series',      tol: '±1-5%', color: '#10b981', desc: 'Low-ohm values using R as decimal point' },
};
