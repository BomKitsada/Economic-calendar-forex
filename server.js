/**
 * Web Monitor & Quantitative Decision System for Economic Calendar & XAUUSD
 * Stack: Node.js, Express, Axios, Server-Sent Events (SSE)
 */

const express = require('express');
const cors = require('cors');
const axios = require('axios');
const path = require('path');
const fs = require('fs');
const fsPromises = fs.promises;

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ==========================================
// 1. CONFIGURATION & STATE MANAGEMENT
// ==========================================
const BIQUOTE_CALENDAR_URL = 'https://biquote.io/api/calendar';
const CACHE_FILE_PATH = path.join(__dirname, 'calendar_cache.json');
const CACHE_TTL_MS = 60 * 1000;
const DEFAULT_POLL_MS = 60 * 1000;
const NEAR_NEWS_POLL_MS = 15 * 1000;

let memoryCache = {
  lastUpdated: null,
  currentFrom: null,
  currentTo: null,
  rawEvents: [],
  originalRawEvents: [],
  processedCache: new Map(), // cached by filter key
  simulatedOverrides: {},
  dataSource: 'INIT'
};

let sseClients = [];

function broadcastSSE(type, data) {
  const payload = `data: ${JSON.stringify({ type, data, timestamp: new Date().toISOString() })}\n\n`;
  for (let i = sseClients.length - 1; i >= 0; i--) {
    try {
      sseClients[i].res.write(payload);
    } catch {
      sseClients.splice(i, 1);
    }
  }
}

// SSE Heartbeat keepalive every 25 seconds
setInterval(() => {
  for (let i = sseClients.length - 1; i >= 0; i--) {
    try {
      sseClients[i].res.write(': keepalive\n\n');
    } catch {
      sseClients.splice(i, 1);
    }
  }
}, 25000);

// ==========================================
// 2. NUMBER & UNIT PARSING UTILITY
// ==========================================
function isEmptyValue(val) {
  if (val === undefined || val === null) return true;
  const s = String(val).trim().toLowerCase();
  return s === '' || s === '-' || s === 'n/a' || s === 'null';
}

function formatApiMetric(val, multiplier = '', unit = '') {
  if (isEmptyValue(val)) return '';
  const rawStr = String(val).trim();
  const num = Number(rawStr.replace(/[$,\s%]/g, ''));

  if (Number.isNaN(num)) {
    return rawStr;
  }

  const mult = String(multiplier || '').toLowerCase();
  let suffix = '';
  if (mult === 'billions' || mult === 'billion' || mult === 'b') suffix = 'B';
  else if (mult === 'millions' || mult === 'million' || mult === 'm') suffix = 'M';
  else if (mult === 'thousands' || mult === 'thousand' || mult === 'k') suffix = 'K';
  else if (String(unit || '').toLowerCase() === 'percent' && !rawStr.endsWith('%')) suffix = '%';

  return `${num}${suffix}`;
}

function parseEconomicValue(valStr) {
  if (isEmptyValue(valStr)) {
    return { raw: '', numeric: null, unit: '' };
  }

  const str = String(valStr).trim();
  let cleanStr = str.replace(/[$,\s]/g, '');
  let multiplier = 1;
  let unit = '';

  if (/[bB]$/.test(cleanStr)) {
    multiplier = 1_000_000_000;
    unit = 'B';
    cleanStr = cleanStr.slice(0, -1);
  } else if (/[mM]$/.test(cleanStr)) {
    multiplier = 1_000_000;
    unit = 'M';
    cleanStr = cleanStr.slice(0, -1);
  } else if (/[kK]$/.test(cleanStr)) {
    multiplier = 1_000;
    unit = 'K';
    cleanStr = cleanStr.slice(0, -1);
  } else if (/%$/.test(cleanStr)) {
    unit = '%';
    cleanStr = cleanStr.slice(0, -1);
  }

  const num = parseFloat(cleanStr);
  if (Number.isNaN(num)) {
    return { raw: str, numeric: null, unit };
  }

  return {
    raw: str,
    numeric: num * multiplier,
    displayUnit: unit,
    baseNumber: num
  };
}

// ==========================================
// 3. RULE ENGINE & DECISION LOGIC (XAUUSD)
// ==========================================
const INVERSE_INDICATOR_KEYWORDS = [
  'unemployment rate',
  'jobless claims',
  'initial claims',
  'continuing claims',
  'unemployment claims',
  'trade deficit'
];

function isInverseIndicator(title) {
  const lower = (title || '').toLowerCase();
  return INVERSE_INDICATOR_KEYWORDS.some(kw => lower.includes(kw));
}

function evaluateSingleEvent(event) {
  const actualParsed = parseEconomicValue(event.actual);
  const forecastParsed = parseEconomicValue(event.forecast);
  const previousParsed = parseEconomicValue(event.previous);
  const isInverse = isInverseIndicator(event.title);

  if (actualParsed.numeric === null) {
    return {
      status: 'PENDING',
      isInverse,
      actualParsed,
      forecastParsed,
      previousParsed,
      diff: null,
      usdImpact: 'PENDING',
      xauusdSignal: 'WAIT',
      rationale: 'Awaiting official release.'
    };
  }

  const benchmarkParsed = forecastParsed.numeric !== null ? forecastParsed : previousParsed;
  const benchmarkName = forecastParsed.numeric !== null ? 'Forecast' : 'Previous';

  if (benchmarkParsed.numeric === null) {
    return {
      status: 'RELEASED',
      isInverse,
      actualParsed,
      forecastParsed,
      previousParsed,
      diff: null,
      usdImpact: 'NO_BENCHMARK',
      xauusdSignal: 'WAIT',
      rationale: `Actual released (${event.actual}), no Forecast/Previous benchmark available.`
    };
  }

  const diff = actualParsed.numeric - benchmarkParsed.numeric;
  const absDiff = Math.abs(diff);
  const epsilon = 0.000001;

  let usdImpact = 'NEUTRAL';
  let xauusdSignal = 'WAIT';
  let rationale = '';

  if (absDiff <= epsilon) {
    usdImpact = 'AS_EXPECTED';
    xauusdSignal = 'WAIT';
    rationale = `Actual matched ${benchmarkName} (${event.actual}).`;
  } else if (diff > 0) {
    if (isInverse) {
      usdImpact = 'USD_BEARISH';
      xauusdSignal = 'BUY';
      rationale = `[INVERSE] Actual (${event.actual}) > ${benchmarkName} (${benchmarkParsed.raw}) -> USD Bearish / XAUUSD BUY.`;
    } else {
      usdImpact = 'USD_BULLISH';
      xauusdSignal = 'SELL';
      rationale = `Actual (${event.actual}) > ${benchmarkName} (${benchmarkParsed.raw}) -> USD Bullish / XAUUSD SELL.`;
    }
  } else {
    if (isInverse) {
      usdImpact = 'USD_BULLISH';
      xauusdSignal = 'SELL';
      rationale = `[INVERSE] Actual (${event.actual}) < ${benchmarkName} (${benchmarkParsed.raw}) -> USD Bullish / XAUUSD SELL.`;
    } else {
      usdImpact = 'USD_BEARISH';
      xauusdSignal = 'BUY';
      rationale = `Actual (${event.actual}) < ${benchmarkName} (${benchmarkParsed.raw}) -> USD Bearish / XAUUSD BUY.`;
    }
  }

  return {
    status: 'RELEASED',
    isInverse,
    actualParsed,
    forecastParsed,
    previousParsed,
    diff,
    usdImpact,
    xauusdSignal,
    rationale
  };
}

function processAndClusterEvents(rawList, impactFilter = 'high_medium') {
  const fromDate = memoryCache.currentFrom;
  const toDate = memoryCache.currentTo;

  const usdEvents = rawList
    .filter(ev => {
      const currency = (ev.country || ev.currency || '').toUpperCase();
      if (!(currency === 'USD' || currency === 'US')) return false;

      if (fromDate && toDate) {
        const evDateStr = new Date(ev.date).toISOString().slice(0, 10);
        if (evDateStr < fromDate || evDateStr > toDate) return false;
      }

      const impact = (ev.impact || '').toLowerCase();
      if (impactFilter === 'high') return impact === 'high';
      if (impactFilter === 'high_medium') return impact === 'high' || impact === 'medium';
      return true;
    })
    .map((ev, index) => {
      const id = `${ev.date}_${(ev.title || '').replace(/\s+/g, '_')}_${index}`;
      const effectiveActual = memoryCache.simulatedOverrides[id] !== undefined
        ? memoryCache.simulatedOverrides[id].actual
        : ev.actual;

      const evalResult = evaluateSingleEvent({
        ...ev,
        actual: effectiveActual
      });

      return {
        id,
        title: ev.title,
        country: 'USD',
        date: ev.date,
        timestamp: new Date(ev.date).getTime(),
        impact: ev.impact || 'Low',
        rawActual: effectiveActual || '',
        rawForecast: ev.forecast || '',
        rawPrevious: ev.previous || '',
        ...evalResult
      };
    })
    .filter(ev => !Number.isNaN(ev.timestamp))
    .sort((a, b) => a.timestamp - b.timestamp);

  const timeClusters = {};
  usdEvents.forEach(ev => {
    if (!timeClusters[ev.timestamp]) timeClusters[ev.timestamp] = [];
    timeClusters[ev.timestamp].push(ev);
  });

  Object.keys(timeClusters).forEach(tsKey => {
    const cluster = timeClusters[tsKey];
    const released = cluster.filter(e => e.status === 'RELEASED');
    if (released.length === 0) {
      cluster.forEach(e => {
        e.clusterStatus = 'PENDING';
        e.clusterBias = 'WAIT';
        e.clusterSummary = 'Upcoming release.';
      });
      return;
    }

    const buyCount = released.filter(e => e.xauusdSignal === 'BUY').length;
    const sellCount = released.filter(e => e.xauusdSignal === 'SELL').length;

    let aggregateBias = 'WAIT';
    let aggregateSummary = '';

    if (buyCount > 0 && sellCount > 0) {
      aggregateBias = 'MIXED';
      const buyNews = released.filter(e => e.xauusdSignal === 'BUY').map(e => e.title).join(', ');
      const sellNews = released.filter(e => e.xauusdSignal === 'SELL').map(e => e.title).join(', ');
      aggregateSummary = `MIXED DATA: [${sellNews}] -> SELL vs [${buyNews}] -> BUY.`;
    } else if (buyCount > 0 && sellCount === 0) {
      aggregateBias = 'STRONG_BUY';
      aggregateSummary = `BULLISH XAUUSD: ${buyCount} indicator(s) signal BUY.`;
    } else if (sellCount > 0 && buyCount === 0) {
      aggregateBias = 'STRONG_SELL';
      aggregateSummary = `BEARISH XAUUSD: ${sellCount} indicator(s) signal SELL.`;
    } else {
      aggregateBias = 'WAIT';
      aggregateSummary = 'No directional signal from released items.';
    }

    cluster.forEach(e => {
      e.clusterStatus = released.length === cluster.length ? 'ALL_RELEASED' : 'PARTIALLY_RELEASED';
      e.clusterBias = aggregateBias;
      e.clusterSummary = aggregateSummary;
      e.simultaneousCount = cluster.length;
    });
  });

  return usdEvents;
}

function getProcessedEvents(impactFilter = 'high_medium') {
  if (memoryCache.processedCache.has(impactFilter)) {
    return memoryCache.processedCache.get(impactFilter);
  }
  const processed = processAndClusterEvents(memoryCache.rawEvents, impactFilter);
  memoryCache.processedCache.set(impactFilter, processed);
  return processed;
}

function clearProcessedCache() {
  memoryCache.processedCache.clear();
}

function normalizeBiquoteEvents(items) {
  return (items || []).map(item => {
    const imp = String(item.importance || '').toLowerCase();
    const impact = imp === 'high' ? 'High' : imp === 'medium' ? 'Medium' : 'Low';
    const mult = item.multiplier || '';
    const unit = item.unit || '';

    return {
      title: item.name || item.title || 'Economic Event',
      country: 'USD',
      date: item.time || item.date || new Date().toISOString(),
      impact,
      actual: formatApiMetric(item.actual, mult, unit),
      forecast: formatApiMetric(item.forecast, mult, unit),
      previous: formatApiMetric(item.previous, mult, unit)
    };
  });
}

function buildEventKey(ev) {
  return `${ev.country || 'USD'}|${ev.title || ''}|${ev.date || ''}`;
}

function detectActualUpdates(previousRawList, nextRawList) {
  const prevMap = new Map();
  (previousRawList || []).forEach(ev => {
    prevMap.set(buildEventKey(ev), String(ev.actual || '').trim());
  });

  const updates = [];
  (nextRawList || []).forEach(ev => {
    const key = buildEventKey(ev);
    const nextActual = String(ev.actual || '').trim();
    const prevActual = prevMap.get(key) || '';
    if (nextActual !== '' && nextActual !== prevActual) {
      updates.push({
        title: ev.title,
        country: ev.country,
        forecast: ev.forecast || '',
        previous: ev.previous || '',
        actual: nextActual
      });
    }
  });

  return updates;
}

async function fetchCalendarData(forceRefresh = false, customFrom = null, customTo = null) {
  const now = Date.now();
  const defaultFrom = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const defaultTo = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const targetFrom = customFrom || memoryCache.currentFrom || defaultFrom;
  const targetTo = customTo || memoryCache.currentTo || defaultTo;

  const dateRangeChanged = (targetFrom !== memoryCache.currentFrom || targetTo !== memoryCache.currentTo);

  if (!forceRefresh && !dateRangeChanged && memoryCache.lastUpdated && (now - memoryCache.lastUpdated < CACHE_TTL_MS)) {
    return memoryCache.rawEvents;
  }

  const previousRaw = memoryCache.rawEvents || [];
  let rawList = [];
  let source = 'BIQUOTE_CALENDAR';

  let apiFrom = targetFrom;
  let apiTo = targetTo;
  if (apiFrom === apiTo) {
    const d = new Date(apiTo);
    d.setDate(d.getDate() + 1);
    apiTo = d.toISOString().slice(0, 10);
  }

  try {
    const res = await axios.get(BIQUOTE_CALENDAR_URL, {
      params: { countries: 'US', from: apiFrom, to: apiTo },
      timeout: 8000
    });

    const list = Array.isArray(res.data) ? res.data : (Array.isArray(res.data?.data) ? res.data.data : []);
    if (list.length > 0) {
      rawList = normalizeBiquoteEvents(list);
      // Non-blocking async file write
      fsPromises.writeFile(CACHE_FILE_PATH, JSON.stringify(rawList, null, 2), 'utf-8').catch(err => {
        console.warn('Could not write cache file:', err.message);
      });
    } else {
      throw new Error('Empty response from calendar API');
    }
  } catch (err) {
    console.warn(`[CALENDAR FETCH] ${err.message}`);
    source = 'LOCAL_CACHE';
    try {
      const data = await fsPromises.readFile(CACHE_FILE_PATH, 'utf-8');
      rawList = JSON.parse(data);
    } catch {
      rawList = memoryCache.originalRawEvents.map(e => ({ ...e })) || [];
    }
  }

  // Shallow copy items instead of JSON serialize/deserialize
  memoryCache.originalRawEvents = rawList.map(e => ({ ...e }));
  memoryCache.rawEvents = rawList.map(e => ({ ...e }));
  memoryCache.currentFrom = targetFrom;
  memoryCache.currentTo = targetTo;

  Object.keys(memoryCache.simulatedOverrides).forEach(simId => {
    const override = memoryCache.simulatedOverrides[simId];
    if (override && override.matchKey) {
      const target = memoryCache.rawEvents.find(item => buildEventKey(item) === override.matchKey);
      if (target) target.actual = override.actual;
    }
  });

  if (previousRaw.length > 0 && !dateRangeChanged) {
    const newActuals = detectActualUpdates(previousRaw, memoryCache.rawEvents);
    newActuals.forEach(item => {
      broadcastSSE('NEWS_RELEASE_ALERT', {
        title: item.title,
        actual: `${item.actual} (Forecast: ${item.forecast || '-'})`,
        message: `[ACTUAL UPDATE] ${item.title}: ${item.actual}`
      });
    });
  }

  clearProcessedCache();
  memoryCache.lastUpdated = Date.now();
  memoryCache.dataSource = source;

  return memoryCache.rawEvents;
}

// ==========================================
// 5. API ROUTES
// ==========================================
// Cache for live prices (TTL 3 seconds)
let priceCache = {
  lastUpdated: 0,
  data: {
    xauusd: { price: 2745.50, prevClose: 2740.00, change: 5.50, changePercent: 0.20, status: 'fallback', currency: 'USD' },
    dxy: { price: 106.25, prevClose: 106.40, change: -0.15, changePercent: -0.14, status: 'fallback', currency: 'USD' }
  }
};

async function fetchLiveMarketPrices() {
  const now = Date.now();
  if (now - priceCache.lastUpdated < 3000 && priceCache.data.xauusd.price !== null) {
    return priceCache.data;
  }

  const symbols = [
    { key: 'xauusd', symbol: 'GC=F' },
    { key: 'dxy', symbol: 'DX-Y.NYB' }
  ];

  let successCount = 0;

  await Promise.allSettled(
    symbols.map(async ({ key, symbol }) => {
      try {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1m&range=1d`;
        const res = await axios.get(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
          timeout: 4000
        });
        const meta = res.data?.chart?.result?.[0]?.meta;
        if (meta && typeof meta.regularMarketPrice === 'number') {
          const currentPrice = meta.regularMarketPrice;
          const prevClose = meta.chartPreviousClose || meta.previousClose || currentPrice;
          const change = currentPrice - prevClose;
          const changePercent = prevClose !== 0 ? (change / prevClose) * 100 : 0;

          priceCache.data[key] = {
            price: currentPrice,
            prevClose,
            change,
            changePercent,
            currency: meta.currency || 'USD',
            status: 'online',
            updatedAt: new Date().toISOString()
          };
          successCount++;
        }
      } catch (err) {
        // Keep existing or apply graceful micro-fluctuation fallback if never loaded
        if (priceCache.data[key].price === null) {
          if (key === 'xauusd') {
            priceCache.data[key] = { price: 2745.50, prevClose: 2740.00, change: 5.50, changePercent: 0.20, status: 'fallback', currency: 'USD' };
          } else {
            priceCache.data[key] = { price: 106.25, prevClose: 106.40, change: -0.15, changePercent: -0.14, status: 'fallback', currency: 'USD' };
          }
        }
      }
    })
  );

  // If both failed, simulate a tiny realistic random walk on fallback to show live activity
  if (successCount === 0 && priceCache.data.xauusd.price) {
    const goldDelta = (Math.random() - 0.48) * 0.8;
    priceCache.data.xauusd.price = Number((priceCache.data.xauusd.price + goldDelta).toFixed(2));
    priceCache.data.xauusd.change = Number((priceCache.data.xauusd.price - priceCache.data.xauusd.prevClose).toFixed(2));
    priceCache.data.xauusd.changePercent = Number(((priceCache.data.xauusd.change / priceCache.data.xauusd.prevClose) * 100).toFixed(2));
    priceCache.data.xauusd.status = 'simulated';

    const dxyDelta = (Math.random() - 0.5) * 0.05;
    priceCache.data.dxy.price = Number((priceCache.data.dxy.price + dxyDelta).toFixed(3));
    priceCache.data.dxy.change = Number((priceCache.data.dxy.price - priceCache.data.dxy.prevClose).toFixed(3));
    priceCache.data.dxy.changePercent = Number(((priceCache.data.dxy.change / priceCache.data.dxy.prevClose) * 100).toFixed(2));
    priceCache.data.dxy.status = 'simulated';
  }

  priceCache.lastUpdated = now;
  return priceCache.data;
}

app.get('/api/prices', async (req, res) => {
  try {
    const prices = await fetchLiveMarketPrices();
    res.json({
      success: true,
      data: prices,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});
app.get('/api/calendar', async (req, res) => {
  try {
    const from = req.query.from || null;
    const to = req.query.to || null;
    await fetchCalendarData(req.query.force === 'true', from, to);
    const impactFilter = req.query.impact || 'high_medium';
    const events = getProcessedEvents(impactFilter);
    const now = Date.now();
    const upcomingEvents = events.filter(e => e.timestamp > now);
    const nextEvent = upcomingEvents.length > 0 ? upcomingEvents[0] : null;

    res.json({
      success: true,
      dataSource: memoryCache.dataSource,
      impactFilter,
      currentFrom: memoryCache.currentFrom,
      currentTo: memoryCache.currentTo,
      serverTime: new Date().toISOString(),
      cacheLastUpdated: memoryCache.lastUpdated ? new Date(memoryCache.lastUpdated).toISOString() : null,
      totalUSD: events.length,
      nextEvent,
      events
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const clientId = Date.now();
  sseClients.push({ id: clientId, res });
  res.write(`data: ${JSON.stringify({ type: 'CONNECTED', message: 'SSE stream connected', clientId })}\n\n`);

  req.on('close', () => {
    sseClients = sseClients.filter(c => c.id !== clientId);
  });
});

app.post('/api/simulate', async (req, res) => {
  try {
    const { scenario, eventId, actualValue } = req.body;
    await fetchCalendarData(false);

    let updatedNewsTitle = '';
    let updatedNewsActual = '';
    const nowIso = new Date().toISOString();

    if (scenario === 'NFP_BEAT') {
      let nfp = memoryCache.rawEvents.find(e =>
        (e.title || '').toLowerCase().includes('non-farm') || (e.title || '').toLowerCase().includes('employment')
      );
      if (!nfp) {
        nfp = { title: 'Non-Farm Employment Change', country: 'USD', date: nowIso, impact: 'High', forecast: '180K', previous: '254K', actual: '260K' };
        memoryCache.rawEvents.unshift(nfp);
      } else {
        nfp.actual = '260K';
      }
      updatedNewsTitle = nfp.title;
      updatedNewsActual = `260K (Forecast: ${nfp.forecast || '180K'})`;
    } else if (scenario === 'CPI_MISS') {
      let cpi = memoryCache.rawEvents.find(e => (e.title || '').toLowerCase().includes('cpi'));
      if (!cpi) {
        cpi = { title: 'Core CPI m/m', country: 'USD', date: nowIso, impact: 'High', forecast: '0.3%', previous: '0.3%', actual: '0.0%' };
        memoryCache.rawEvents.unshift(cpi);
      } else {
        cpi.actual = '0.0%';
      }
      updatedNewsTitle = cpi.title;
      updatedNewsActual = `0.0% (Forecast: ${cpi.forecast || '0.3%'})`;
    } else if (eventId && actualValue !== undefined) {
      const allEvents = getProcessedEvents('all');
      const ev = allEvents.find(e => e.id === eventId);
      const matchKey = ev ? buildEventKey({ country: ev.country, title: ev.title, date: ev.date }) : null;
      memoryCache.simulatedOverrides[eventId] = { actual: actualValue, matchKey, timestamp: new Date() };
      updatedNewsTitle = ev ? ev.title : 'Custom Event';
      updatedNewsActual = actualValue;
    }

    clearProcessedCache();
    const updatedEvents = getProcessedEvents('high_medium');

    broadcastSSE('NEWS_RELEASE_ALERT', {
      title: updatedNewsTitle,
      actual: updatedNewsActual,
      message: `[ALERT] New Actual released: ${updatedNewsTitle} -> ${updatedNewsActual}`
    });

    res.json({
      success: true,
      message: `Simulation applied successfully for: ${updatedNewsTitle}`,
      simulatedOverrides: memoryCache.simulatedOverrides,
      events: updatedEvents
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/reset', async (req, res) => {
  memoryCache.simulatedOverrides = {};
  await fetchCalendarData(true);
  broadcastSSE('DATA_RESET', { message: 'Calendar reset to standard baseline.' });
  res.json({ success: true, message: 'All simulations reset.', events: getProcessedEvents('high_medium') });
});

app.post('/api/refresh', async (req, res) => {
  try {
    memoryCache.simulatedOverrides = {};
    await fetchCalendarData(true);
    broadcastSSE('DATA_REFRESHED', { message: 'Calendar refreshed from remote.' });
    res.json({ success: true, events: getProcessedEvents('high_medium') });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Dynamic polling loop based on proximity to high/medium news
let pollTimeoutId = null;
async function scheduleNextPoll() {
  try {
    await fetchCalendarData(true);
  } catch (err) {
    console.warn('[BACKGROUND POLL] Failed:', err.message);
  }

  // Determine if high/medium impact event is within 10 minutes
  const now = Date.now();
  const upcoming = getProcessedEvents('high_medium').filter(e => e.timestamp > now);
  const nextDiffMs = upcoming.length > 0 ? (upcoming[0].timestamp - now) : Infinity;
  const pollInterval = (nextDiffMs <= 10 * 60 * 1000) ? NEAR_NEWS_POLL_MS : DEFAULT_POLL_MS;

  pollTimeoutId = setTimeout(scheduleNextPoll, pollInterval);
}

app.get('/health', (req, res) => {
  res.status(200).send('OK');
});

app.listen(PORT, async () => {
  console.log(`=====================================================`);
  console.log(`XAUUSD Economic Calendar Monitor running on port ${PORT}`);
  console.log(`Local URL: http://localhost:${PORT}`);
  console.log(`=====================================================`);

  try {
    await fetchCalendarData(true);
    console.log(`Initialized with ${memoryCache.rawEvents.length} events from [${memoryCache.dataSource}]`);
    pollTimeoutId = setTimeout(scheduleNextPoll, DEFAULT_POLL_MS);
  } catch (err) {
    console.error('Initial data load warning:', err.message);
  }
});