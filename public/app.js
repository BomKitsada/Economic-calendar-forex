/**
 * Frontend Application Logic for XAUUSD Economic Calendar Monitor
 * Features:
 *  - Asia/Bangkok & UTC Live Clocks
 *  - Next High-Impact News Countdown Timer
 *  - Web Audio API Sound Synthesizer (Zero-file dependency, 100% reliable)
 *  - Server-Sent Events (SSE) Real-Time Data & Alert Stream
 *  - Quantitative Bias Render & Mixed Data Resolution Viewer
 *  - Interactive News Simulation Engine
 */

// Application State
const state = {
  events: [],
  nextEvent: null,
  activeFilter: 'all',
  selectedImpact: 'high_medium', // 'high_medium', 'high', 'all'
  fromDate: null,
  toDate: null,
  soundEnabled: true,
  audioContext: null,
  knownActuals: new Map() // track previously seen actuals to trigger alerts only on new data
};

// ==========================================
// 1. SOUND ALERT SYNTHESIZER (Web Audio API)
// ==========================================
class SoundSynthesizer {
  constructor() {
    this.ctx = null;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  playBuyChime() {
    if (!state.soundEnabled) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(880, now); // A5
    osc1.frequency.exponentialRampToValueAtTime(1318.5, now + 0.15); // E6

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(1760, now + 0.1);

    gain.gain.setValueAtTime(0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(this.ctx.destination);

    osc1.start(now);
    osc2.start(now + 0.1);
    osc1.stop(now + 0.6);
    osc2.stop(now + 0.6);
  }

  playSellChime() {
    if (!state.soundEnabled) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc1 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(650, now);
    osc1.frequency.exponentialRampToValueAtTime(320, now + 0.35);

    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

    osc1.connect(gain);
    gain.connect(this.ctx.destination);

    osc1.start(now);
    osc1.stop(now + 0.5);
  }

  playMixedChime() {
    if (!state.soundEnabled) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    [440, 554.37, 659.25, 440].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const start = now + idx * 0.12;

      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.15, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(start);
      osc.stop(start + 0.2);
    });
  }

  playGenericAlert() {
    this.playBuyChime();
  }
}

const audioPlayer = new SoundSynthesizer();

// ==========================================
// 2. TIME & COUNTDOWN ENGINE
// ==========================================

function updateClocks() {
  const now = new Date();

  // 1. Asia/Bangkok Clock (UTC+7)
  const bkkOptions = { timeZone: 'Asia/Bangkok', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' };
  const bkkDateOptions = { timeZone: 'Asia/Bangkok', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' };

  document.getElementById('clockBangkok').textContent = new Intl.DateTimeFormat('en-GB', bkkOptions).format(now);
  document.getElementById('dateBangkok').textContent = new Intl.DateTimeFormat('th-TH', bkkDateOptions).format(now);

  // 2. UTC Clock
  const utcOptions = { timeZone: 'UTC', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' };
  const utcDateOptions = { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' };

  document.getElementById('clockUTC').textContent = new Intl.DateTimeFormat('en-GB', utcOptions).format(now);
  document.getElementById('dateUTC').textContent = new Intl.DateTimeFormat('en-GB', utcDateOptions).format(now);
}

function updateCountdown() {
  if (!state.nextEvent) {
    document.getElementById('cdDays').textContent = '00';
    document.getElementById('cdHours').textContent = '00';
    document.getElementById('cdMinutes').textContent = '00';
    document.getElementById('cdSeconds').textContent = '00';
    return;
  }

  const now = Date.now();
  const diff = state.nextEvent.timestamp - now;

  if (diff <= 0) {
    document.getElementById('cdDays').textContent = '00';
    document.getElementById('cdHours').textContent = '00';
    document.getElementById('cdMinutes').textContent = '00';
    document.getElementById('cdSeconds').textContent = '00';
    document.getElementById('cdNotice').textContent = '📢 กำลังประกาศตัวเลขข่าว (Live In Progress)...';
    return;
  }

  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
  const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((diff % (1000 * 60)) / 1000);

  document.getElementById('cdDays').textContent = String(days).padStart(2, '0');
  document.getElementById('cdHours').textContent = String(hours).padStart(2, '0');
  document.getElementById('cdMinutes').textContent = String(minutes).padStart(2, '0');
  document.getElementById('cdSeconds').textContent = String(seconds).padStart(2, '0');

  if (diff < 5 * 60 * 1000) {
    document.getElementById('cdNotice').textContent = '⚠️ เหลือไม่ถึง 5 นาที! ผันผวนรุนแรง ควบคุมความเสี่ยง';
  } else {
    document.getElementById('cdNotice').textContent = 'เตรียมพร้อมจัดการความเสี่ยงและ Stop Loss';
  }
}

function formatBangkokDateTime(isoStr) {
  const d = new Date(isoStr);
  const timeStr = d.toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false });
  const dateStr = d.toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: '2-digit', month: 'short' });

  // Relative tag
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const tomorrow = new Date();
  tomorrow.setDate(now.getDate() + 1);
  const isTomorrow = d.toDateString() === tomorrow.toDateString();

  let relative = '';
  if (isToday) relative = '<span class="badge badge-danger">วันนี้</span>';
  else if (isTomorrow) relative = '<span class="badge badge-soft">พรุ่งนี้</span>';

  return { timeStr, dateStr, relative, full: `${dateStr} ${timeStr} น.` };
}

// ==========================================
// 3. UI RENDERING & BIAS BADGES
// ==========================================

function getBiasBadgeHTML(event) {
  // If cluster has mixed data
  if (event.clusterBias === 'MIXED') {
    return `<span class="bias-badge badge-mixed">⚠️ MIXED / WAIT</span>`;
  }

  if (event.status === 'PENDING') {
    return `<span class="bias-badge badge-wait">⏳ PENDING</span>`;
  }

  if (event.xauusdSignal === 'BUY') {
    return `<span class="bias-badge badge-buy">🟢 XAUUSD BUY</span>`;
  }

  if (event.xauusdSignal === 'SELL') {
    return `<span class="bias-badge badge-sell">🔴 XAUUSD SELL</span>`;
  }

  return `<span class="bias-badge badge-wait">⚪ AS EXPECTED</span>`;
}

function renderHeroSection(nextEvent, dataSource) {
  const dsBadge = document.getElementById('dataSourceBadge');
  if (dsBadge) {
    if (dataSource === 'FOREX_FACTORY_LIVE') {
      dsBadge.textContent = '🟢 FOREX FACTORY LIVE';
      dsBadge.className = 'badge badge-buy';
    } else if (dataSource === 'LOCAL_CACHE') {
      dsBadge.textContent = '🟡 REAL DATA (LOCAL CACHE)';
      dsBadge.className = 'badge badge-warning';
    } else {
      dsBadge.textContent = '🔵 SIMULATION MODE';
      dsBadge.className = 'badge badge-soft';
    }
  }

  if (!nextEvent) {
    document.getElementById('nextEventTitle').textContent = 'ไม่มีข่าว USD รอประกาศในช่วงเวลานี้';
    document.getElementById('nextEventTimeBangkok').textContent = '--:--';
    document.getElementById('nextEventRelativeTime').textContent = '';
    document.getElementById('nextEventForecast').textContent = '--';
    document.getElementById('nextEventPrevious').textContent = '--';
    return;
  }

  document.getElementById('nextEventTitle').textContent = nextEvent.title;
  const timeInfo = formatBangkokDateTime(nextEvent.date);
  document.getElementById('nextEventTimeBangkok').textContent = `${timeInfo.full} (เวลาไทย GMT+7)`;
  document.getElementById('nextEventRelativeTime').innerHTML = timeInfo.relative || '';
  document.getElementById('nextEventForecast').textContent = nextEvent.rawForecast || 'N/A';
  document.getElementById('nextEventPrevious').textContent = nextEvent.rawPrevious || 'N/A';
}

function renderStats(events) {
  const total = events.length;
  const pending = events.filter(e => e.status === 'PENDING').length;
  const released = events.filter(e => e.status === 'RELEASED').length;
  const buyCount = events.filter(e => e.status === 'RELEASED' && e.xauusdSignal === 'BUY').length;
  const sellCount = events.filter(e => e.status === 'RELEASED' && e.xauusdSignal === 'SELL').length;

  document.getElementById('statTotalEvents').textContent = total;
  document.getElementById('statPendingEvents').textContent = pending;
  document.getElementById('statReleasedEvents').textContent = released;
  document.getElementById('statBuyCount').textContent = buyCount;
  document.getElementById('statSellCount').textContent = sellCount;
}

function renderTable(events) {
  const tbody = document.getElementById('calendarTableBody');
  tbody.innerHTML = '';

  const filtered = events.filter(e => {
    if (state.activeFilter === 'pending') return e.status === 'PENDING';
    if (state.activeFilter === 'released') return e.status === 'RELEASED';
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" class="text-center py-4" style="text-align:center; padding: 24px;">ไม่พบรายการข่าวในตัวกรองนี้</td></tr>`;
    return;
  }

  filtered.forEach(ev => {
    const tr = document.createElement('tr');
    tr.id = `row-${ev.id}`;

    const timeInfo = formatBangkokDateTime(ev.date);

    // Value styling
    let actualHtml = `<span class="val-pending">รอประกาศ</span>`;
    if (ev.status === 'RELEASED') {
      let colorClass = '';
      if (ev.diff !== null && ev.diff !== 0) {
        // If USD Bullish -> Gold Bearish (sell is red, buy is green)
        colorClass = ev.xauusdSignal === 'BUY' ? 'val-beat' : 'val-miss';
      }
      actualHtml = `<strong class="num-val val-actual ${colorClass}">${ev.rawActual}</strong>`;
    }

    const inverseTag = ev.isInverse
      ? `<span class="event-inverse-tag" title="ข่าวกลับทิศทาง: ค่าสูง = USD อ่อน = ทองขึ้น">🔄 Inverse: High = Gold Buy</span>`
      : '';

    const imp = (ev.impact || 'low').toLowerCase();
    let impactBadgeHtml = '';
    if (imp === 'high') {
      impactBadgeHtml = '<span class="badge badge-danger">🔴 USD HIGH</span>';
    } else if (imp === 'medium') {
      impactBadgeHtml = '<span class="badge badge-warning">🟠 USD MED</span>';
    } else {
      impactBadgeHtml = '<span class="badge badge-low">🟡 USD LOW</span>';
    }

    tr.innerHTML = `
      <td data-label="วัน-เวลา">
        <div><strong>${timeInfo.dateStr}</strong>, ${timeInfo.timeStr} น.</div>
        <div>${timeInfo.relative}</div>
      </td>
      <td data-label="ผลกระทบ">
        ${impactBadgeHtml}
      </td>
      <td data-label="เหตุการณ์">
        <div class="event-name-cell">
          <span class="event-main-title">${ev.title}</span>
          ${inverseTag}
        </div>
      </td>
      <td class="num-val" data-label="Previous">${ev.rawPrevious || '-'}</td>
      <td class="num-val" data-label="Forecast">${ev.rawForecast || '-'}</td>
      <td data-label="Actual">${actualHtml}</td>
      <td data-label="ทิศทาง XAUUSD">${getBiasBadgeHTML(ev)}</td>
      <td data-label="รายละเอียด">
        <button class="btn btn-sm btn-outline" onclick="openEventDetail('${ev.id}')">
          🔍 วิเคราะห์
        </button>
      </td>
    `;

    tbody.appendChild(tr);
  });
}

// ==========================================
// 4. MODAL & TOAST ALERTS
// ==========================================

window.openEventDetail = function(eventId) {
  const ev = state.events.find(e => e.id === eventId);
  if (!ev) return;

  const modal = document.getElementById('detailModal');
  const modalTitle = document.getElementById('modalTitle');
  const modalBody = document.getElementById('modalBody');

  modalTitle.textContent = `${ev.title} (USD High Impact)`;

  const timeInfo = formatBangkokDateTime(ev.date);

  let directionHtml = '';
  if (ev.clusterBias === 'MIXED') {
    directionHtml = `<div style="background: rgba(245, 158, 11, 0.15); border: 1px solid #f59e0b; padding: 12px; border-radius: 6px; color: #f59e0b;">
      <strong>⚠️ สัญญาณขัดแย้ง (Mixed Data Conflict):</strong><br>
      ${ev.clusterSummary}
    </div>`;
  } else if (ev.status === 'RELEASED') {
    const isBuy = ev.xauusdSignal === 'BUY';
    const color = isBuy ? 'var(--color-buy)' : 'var(--color-sell)';
    directionHtml = `<div style="background: ${isBuy ? 'var(--color-buy-bg)' : 'var(--color-sell-bg)'}; border: 1px solid ${color}; padding: 12px; border-radius: 6px;">
      <h4 style="color: ${color}; margin-bottom: 4px;">สรุปทิศทางทองคำ: ${isBuy ? 'XAUUSD BUY (Bullish)' : 'XAUUSD SELL (Bearish)'}</h4>
      <p style="font-size: 0.85rem; color: #fff;">${ev.rationale}</p>
    </div>`;
  } else {
    directionHtml = `<div style="background: rgba(100, 116, 139, 0.15); border: 1px solid #64748b; padding: 12px; border-radius: 6px;">
      <strong>⏳ สถานะ: รอประกาศตัวเลขอย่างเป็นทางการ</strong>
      <p style="font-size: 0.82rem; color: var(--text-muted); margin-top: 4px;">
        เมื่อตัวเลขจริง (Actual) ประกาศ ระบบจะวิเคราะห์เปรียบเทียบกับ Forecast (${ev.rawForecast || 'N/A'}) ทันที
      </p>
    </div>`;
  }

  modalBody.innerHTML = `
    <div>
      <p style="color: var(--text-muted); font-size: 0.82rem;">กำหนดการประกาศ:</p>
      <p><strong>${timeInfo.full}</strong> (Asia/Bangkok)</p>
    </div>

    <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; background: var(--bg-card); padding: 12px; border-radius: 6px;">
      <div>
        <small style="color: var(--text-muted)">Previous</small>
        <div style="font-family: var(--font-mono); font-weight: 700;">${ev.rawPrevious || '-'}</div>
      </div>
      <div>
        <small style="color: var(--text-muted)">Forecast</small>
        <div style="font-family: var(--font-mono); font-weight: 700;">${ev.rawForecast || '-'}</div>
      </div>
      <div>
        <small style="color: var(--text-muted)">Actual</small>
        <div style="font-family: var(--font-mono); font-weight: 700; color: ${ev.status === 'RELEASED' ? 'var(--accent-gold)' : 'inherit'}">
          ${ev.rawActual || 'รอผล'}
        </div>
      </div>
    </div>

    ${directionHtml}

    <div style="border-top: 1px solid var(--border-color); padding-top: 10px;">
      <h5 style="color: var(--text-muted); font-size: 0.8rem; margin-bottom: 6px;">Quantitative Trader's Note:</h5>
      <p style="font-size: 0.78rem; color: var(--text-sub);">
        ${ev.isInverse
          ? '📌 ตัวเลขนี้เป็นตัวชี้วัดผกผัน (Inverse Indicator): หากตัวเลขจริงสูงกว่าคาด แปลว่าตลาดแรงงานแย่ลง ส่งผลลบต่อ USD หนุนราคาทองคำ XAUUSD พุ่งขึ้น'
          : '📌 ตัวเลขนี้เป็นตัวชี้วัดมาตรฐาน (Standard Indicator): หากตัวเลขจริงสูงกว่าคาด จะสะท้อนเศรษฐกิจแข็งแกร่ง หนุนดอลลาร์และบอนด์ยีลด์ กดดันราคาทองคำ XAUUSD ร่วงลง'}
      </p>
    </div>
  `;

  modal.classList.remove('hidden');
};

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  let icon = '🔔';
  if (type === 'buy') icon = '📈';
  if (type === 'sell') icon = '📉';
  if (type === 'mixed') icon = '⚠️';

  toast.innerHTML = `
    <span style="font-size: 1.2rem;">${icon}</span>
    <div>
      <div style="font-weight: 700; font-size: 0.82rem;">ECONOMIC NEWS ALERT</div>
      <div style="font-size: 0.78rem;">${message}</div>
    </div>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    toast.style.transition = 'all 0.3s ease';
    setTimeout(() => toast.remove(), 300);
  }, 5000);
}

// ==========================================
// 5. DATA FETCHING & SSE REAL-TIME STREAM
// ==========================================

async function fetchCalendar(force = false) {
  try {
    let url = `/api/calendar?force=${force}&impact=${state.selectedImpact}`;
    if (state.fromDate) url += `&from=${state.fromDate}`;
    if (state.toDate) url += `&to=${state.toDate}`;

    const res = await fetch(url);
    const data = await res.json();

    if (data.success) {
      if (data.currentFrom && !state.fromDate) {
        const fromInput = document.getElementById('filterFromDate');
        if (fromInput) fromInput.value = data.currentFrom;
      }
      if (data.currentTo && !state.toDate) {
        const toInput = document.getElementById('filterToDate');
        if (toInput) toInput.value = data.currentTo;
      }
      handleDataUpdate(data.events, data.nextEvent, data.dataSource);
    }
  } catch (err) {
    console.error('Failed to fetch calendar:', err);
  }
}

function addSignalLog(title, actual, forecast, signal, desc) {
  const container = document.getElementById('signalLogContainer');
  if (!container) return;

  if (container.children.length === 1 && container.children[0].textContent.includes('ยังไม่มีสัญญาณเตือน')) {
    container.innerHTML = '';
  }

  const timeStr = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Bangkok' });
  let badgeColor = '#3b82f6';
  let badgeText = signal;
  if (signal === 'BUY') { badgeColor = '#22c55e'; badgeText = '🟢 XAUUSD BUY'; }
  else if (signal === 'SELL') { badgeColor = '#ef4444'; badgeText = '🔴 XAUUSD SELL'; }
  else if (signal === 'MIXED') { badgeColor = '#eab308'; badgeText = '⚠️ MIXED / WAIT'; }

  const logRow = document.createElement('div');
  logRow.style.cssText = 'display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; background: var(--bg-hover); border-radius: 6px; border-left: 3px solid ' + badgeColor + '; margin-bottom: 4px;';
  logRow.innerHTML = `
    <div style="display: flex; align-items: center; gap: 10px;">
      <span style="color: var(--text-muted); font-size: 0.72rem;">[${timeStr}]</span>
      <strong style="color: var(--text-main);">${title}</strong>
      <span style="color: var(--text-muted); font-size: 0.75rem;">(Actual: <strong>${actual}</strong> | Forecast: ${forecast || 'N/A'})</span>
    </div>
    <div style="display: flex; align-items: center; gap: 8px;">
      <span style="background: ${badgeColor}22; color: ${badgeColor}; padding: 2px 6px; border-radius: 4px; font-weight: 700; font-size: 0.72rem;">${badgeText}</span>
      <span style="color: var(--text-muted); font-size: 0.72rem;">${desc || ''}</span>
    </div>
  `;

  container.prepend(logRow);

  while (container.children.length > 20) {
    container.removeChild(container.lastChild);
  }
}

function handleDataUpdate(newEvents, nextEvent, dataSource) {
  // Check for newly announced Actuals to trigger alerts
  let newlyReleased = [];

  newEvents.forEach(ev => {
    if (ev.status === 'RELEASED' && ev.rawActual) {
      const prevActual = state.knownActuals.get(ev.id);
      if (prevActual === undefined) {
        // Initial load, record without blast
        state.knownActuals.set(ev.id, ev.rawActual);
      } else if (prevActual !== ev.rawActual) {
        // Actual has CHANGED or newly announced!
        state.knownActuals.set(ev.id, ev.rawActual);
        newlyReleased.push(ev);
      }
    }
  });

  state.events = newEvents;
  state.nextEvent = nextEvent;

  renderHeroSection(nextEvent, dataSource);
  renderStats(newEvents);
  renderTable(newEvents);
  updateCountdown();

  // If newly released items were detected, trigger alert and row highlight
  if (newlyReleased.length > 0) {
    newlyReleased.forEach(ev => {
      // Highlight row
      const row = document.getElementById(`row-${ev.id}`);
      if (row) {
        row.classList.add('flash-row');
        setTimeout(() => row.classList.remove('flash-row'), 4000);
      }

      // Play Sound & Log
      if (ev.clusterBias === 'MIXED') {
        audioPlayer.playMixedChime();
        showToast(`[MIXED DATA] ${ev.title} Actual: ${ev.rawActual} - สัญญาณขัดแย้ง!`, 'mixed');
        addSignalLog(ev.title, ev.rawActual, ev.forecast, 'MIXED', 'สัญญาณขัดแย้ง (Whipsaw Risk)');
      } else if (ev.xauusdSignal === 'BUY') {
        audioPlayer.playBuyChime();
        showToast(`[XAUUSD BUY] ${ev.title} Actual: ${ev.rawActual} - หนุนราคาทองคำ!`, 'buy');
        addSignalLog(ev.title, ev.rawActual, ev.forecast, 'BUY', 'USD อ่อนค่า ➔ หนุนทองคำ');
      } else if (ev.xauusdSignal === 'SELL') {
        audioPlayer.playSellChime();
        showToast(`[XAUUSD SELL] ${ev.title} Actual: ${ev.rawActual} - กดดันราคาทองคำ!`, 'sell');
        addSignalLog(ev.title, ev.rawActual, ev.forecast, 'SELL', 'USD แข็งค่า ➔ กดดันทองคำ');
      }
    });
  }
}

function setupSSE() {
  const indicator = document.getElementById('connectionStatus');

  try {
    const evtSource = new EventSource('/api/stream');

    evtSource.onopen = () => {
      indicator.innerHTML = `<span class="status-indicator live"></span><span class="status-label">SSE Live</span>`;
    };

    evtSource.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload.type === 'NEWS_RELEASE_ALERT') {
          showToast(payload.data.message, 'info');
          fetchCalendar(false);
        } else if (payload.type === 'DATA_RESET' || payload.type === 'DATA_REFRESHED') {
          showToast(payload.data.message, 'info');
          fetchCalendar(false);
        }
      } catch (e) {
        console.error('SSE JSON error:', e);
      }
    };

    evtSource.onerror = () => {
      indicator.innerHTML = `<span class="status-indicator" style="background:#eab308"></span><span class="status-label">Polling Mode</span>`;
    };
  } catch (err) {
    console.warn('SSE not supported, fallback to polling.');
  }
}

// ==========================================
// 6. REAL-TIME TICKER FOR XAUUSD & DXY
// ==========================================

async function updateMarketPrices() {
  try {
    const res = await fetch('/api/prices');
    const json = await res.json();
    if (!json.success || !json.data) return;

    const { xauusd, dxy } = json.data;

    // 1. Update XAUUSD
    const priceXauEl = document.getElementById('priceXauusd');
    const changeXauEl = document.getElementById('changeXauusd');
    if (xauusd && xauusd.price !== null) {
      if (priceXauEl) priceXauEl.textContent = `$${xauusd.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      if (changeXauEl) {
        const sign = xauusd.change >= 0 ? '+' : '';
        changeXauEl.textContent = `${sign}${xauusd.change.toFixed(2)} (${sign}${xauusd.changePercent.toFixed(2)}%)`;
        changeXauEl.className = 'ticker-change ' + (xauusd.change >= 0 ? 'up' : 'down');
      }
    }

    // 2. Update DXY
    const priceDxyEl = document.getElementById('priceDxy');
    const changeDxyEl = document.getElementById('changeDxy');
    if (dxy && dxy.price !== null) {
      if (priceDxyEl) priceDxyEl.textContent = dxy.price.toFixed(3);
      if (changeDxyEl) {
        const sign = dxy.change >= 0 ? '+' : '';
        changeDxyEl.textContent = `${sign}${dxy.change.toFixed(3)} (${sign}${dxy.changePercent.toFixed(2)}%)`;
        changeDxyEl.className = 'ticker-change ' + (dxy.change >= 0 ? 'up' : 'down');
      }
    }
  } catch (err) {
    console.warn('Market price fetch failed:', err.message);
  }
}

// ==========================================
// 7. SIMULATOR CONTROLS
// ==========================================

async function sendSimulation(scenario) {
  try {
    // Unlock audio context on user action
    audioPlayer.init();

    const res = await fetch('/api/simulate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario })
    });
    const data = await res.json();
    if (data.success) {
      handleDataUpdate(data.events, state.nextEvent, 'SIMULATION');
    }
  } catch (err) {
    alert('Simulation error: ' + err.message);
  }
}

async function resetBaseline() {
  try {
    const res = await fetch('/api/reset', { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      state.knownActuals.clear();
      handleDataUpdate(data.events, state.nextEvent, 'BASELINE');
    }
  } catch (err) {
    alert('Reset error: ' + err.message);
  }
}

async function refreshRemote() {
  try {
    const res = await fetch('/api/refresh', { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      state.knownActuals.clear();
      fetchCalendar(true);
    }
  } catch (err) {
    alert('Refresh error: ' + err.message);
  }
}

// ==========================================
// 7. EVENT LISTENERS & INITIALIZATION
// ==========================================

document.addEventListener('DOMContentLoaded', () => {
  // 1. Clock intervals
  updateClocks();
  setInterval(updateClocks, 1000);
  setInterval(updateCountdown, 1000);

  // 2. Audio Banner Unlock Handler
  const audioBanner = document.getElementById('audioUnlockBanner');
  const btnEnableAudio = document.getElementById('btnEnableAudio');
  btnEnableAudio.addEventListener('click', () => {
    audioPlayer.init();
    audioBanner.classList.add('hidden');
    audioPlayer.playBuyChime();
    showToast('ระบบเสียงแจ้งเตือนเปิดใช้งานสำเร็จแล้ว', 'buy');
  });

  // Check autoplay policy
  setTimeout(() => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      const testCtx = new AudioCtx();
      if (testCtx.state === 'suspended') {
        audioBanner.classList.remove('hidden');
      }
      testCtx.close();
    }
  }, 500);

  // Theme Toggle Button
  const btnToggleTheme = document.getElementById('btnToggleTheme');
  const themeIcon = document.getElementById('themeIcon');
  const themeLabel = document.getElementById('themeLabel');

  function applyTheme(theme) {
    if (theme === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
      if (themeIcon) themeIcon.textContent = '☀️';
      if (themeLabel) themeLabel.textContent = 'สว่าง';
    } else {
      document.documentElement.removeAttribute('data-theme');
      if (themeIcon) themeIcon.textContent = '🌙';
      if (themeLabel) themeLabel.textContent = 'มืด';
    }
    localStorage.setItem('theme_mode', theme);
  }

  const savedTheme = localStorage.getItem('theme_mode') || 'dark';
  applyTheme(savedTheme);

  if (btnToggleTheme) {
    btnToggleTheme.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
      applyTheme(current === 'light' ? 'dark' : 'light');
    });
  }

  // Sound Toggle Button
  const btnToggleSound = document.getElementById('btnToggleSound');
  const soundIcon = document.getElementById('soundIcon');
  const soundLabel = document.getElementById('soundLabel');

  btnToggleSound.addEventListener('click', () => {
    audioPlayer.init();
    state.soundEnabled = !state.soundEnabled;
    soundIcon.textContent = state.soundEnabled ? '🔊' : '🔇';
    soundLabel.textContent = state.soundEnabled ? 'เสียงเปิด' : 'เสียงปิด';
    if (state.soundEnabled) {
      audioPlayer.playGenericAlert();
    }
  });

  // Test Sound Button
  document.getElementById('btnTestSound').addEventListener('click', () => {
    audioPlayer.init();
    audioPlayer.playBuyChime();
    showToast('ทดสอบเสียงแจ้งเตือนสำเร็จ (XAUUSD Buy Alert Sound)', 'buy');
  });

  // Refresh Button
  document.getElementById('btnRefreshData').addEventListener('click', () => {
    refreshRemote();
  });

  // Date Range Filter Controls
  const filterFromDate = document.getElementById('filterFromDate');
  const filterToDate = document.getElementById('filterToDate');
  const btnApplyDateRange = document.getElementById('btnApplyDateRange');
  const btnResetDateRange = document.getElementById('btnResetDateRange');

  function formatDateISO(d) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function applyQuickDateRange(rangeType) {
    const now = new Date();
    let from, to;

    const day = now.getDay(); // 0 is Sunday, 1 is Monday...
    const diffToMonday = (day === 0 ? -6 : 1) - day;
    const mondayThisWeek = new Date(now);
    mondayThisWeek.setDate(now.getDate() + diffToMonday);

    if (rangeType === 'last_week') {
      const lastMonday = new Date(mondayThisWeek);
      lastMonday.setDate(mondayThisWeek.getDate() - 7);
      const lastSunday = new Date(mondayThisWeek);
      lastSunday.setDate(mondayThisWeek.getDate() - 1);
      from = formatDateISO(lastMonday);
      to = formatDateISO(lastSunday);
    } else if (rangeType === 'yesterday') {
      const yest = new Date(now);
      yest.setDate(now.getDate() - 1);
      from = formatDateISO(yest);
      to = formatDateISO(yest);
    } else if (rangeType === 'today') {
      from = formatDateISO(now);
      to = formatDateISO(now);
    } else if (rangeType === 'this_week') {
      const sunday = new Date(mondayThisWeek);
      sunday.setDate(mondayThisWeek.getDate() + 6);
      from = formatDateISO(mondayThisWeek);
      to = formatDateISO(sunday);
    } else if (rangeType === 'next_week') {
      const nextMonday = new Date(mondayThisWeek);
      nextMonday.setDate(mondayThisWeek.getDate() + 7);
      const nextSunday = new Date(nextMonday);
      nextSunday.setDate(nextMonday.getDate() + 6);
      from = formatDateISO(nextMonday);
      to = formatDateISO(nextSunday);
    }

    if (from && to) {
      state.fromDate = from;
      state.toDate = to;
      if (filterFromDate) filterFromDate.value = from;
      if (filterToDate) filterToDate.value = to;
      fetchCalendar(true);
    }
  }

  // Quick Range Buttons (This Week, Next Week, This Month, Next Month)
  document.querySelectorAll('.range-tab').forEach(btn => {
    btn.addEventListener('click', (e) => {
      document.querySelectorAll('.range-tab').forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      const range = e.target.getAttribute('data-range');
      applyQuickDateRange(range);
    });
  });

  if (btnApplyDateRange) {
    btnApplyDateRange.addEventListener('click', () => {
      if (filterFromDate.value && filterToDate.value) {
        if (filterFromDate.value > filterToDate.value) {
          alert('วันที่เริ่มต้นต้องไม่มากกว่าวันที่สิ้นสุด');
          return;
        }
        document.querySelectorAll('.range-tab').forEach(b => b.classList.remove('active'));
        state.fromDate = filterFromDate.value;
        state.toDate = filterToDate.value;
        fetchCalendar(true);
      } else {
        alert('กรุณาเลือกทั้งวันที่เริ่มต้นและสิ้นสุด');
      }
    });
  }

  if (btnResetDateRange) {
    btnResetDateRange.addEventListener('click', () => {
      document.querySelectorAll('.range-tab').forEach(b => b.classList.remove('active'));
      state.fromDate = null;
      state.toDate = null;
      filterFromDate.value = '';
      filterToDate.value = '';
      fetchCalendar(true);
    });
  }

  // Impact Filter Tabs
  document.querySelectorAll('.impact-tab').forEach(btn => {
    btn.addEventListener('click', (e) => {
      document.querySelectorAll('.impact-tab').forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      state.selectedImpact = e.target.getAttribute('data-impact');
      fetchCalendar(false);
    });
  });

  // Status Filter Tabs
  document.querySelectorAll('.status-tab').forEach(btn => {
    btn.addEventListener('click', (e) => {
      document.querySelectorAll('.status-tab').forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      state.activeFilter = e.target.getAttribute('data-filter');
      renderTable(state.events);
    });
  });

  // Simulation Buttons
  document.getElementById('btnSimNfpBeat').addEventListener('click', () => sendSimulation('NFP_BEAT'));
  document.getElementById('btnSimCpiMiss').addEventListener('click', () => sendSimulation('CPI_MISS'));
  document.getElementById('btnSimMixed').addEventListener('click', () => sendSimulation('MIXED_NFP_UNEMPLOYMENT'));
  document.getElementById('btnSimReset').addEventListener('click', () => resetBaseline());

  // Modal Close
  document.getElementById('modalCloseBtn').addEventListener('click', () => {
    document.getElementById('detailModal').classList.add('hidden');
  });
  document.getElementById('detailModal').addEventListener('click', (e) => {
    if (e.target.id === 'detailModal') {
      document.getElementById('detailModal').classList.add('hidden');
    }
  });

  // Clear Signal Log
  const btnClearLog = document.getElementById('btnClearSignalLog');
  if (btnClearLog) {
    btnClearLog.addEventListener('click', () => {
      const container = document.getElementById('signalLogContainer');
      if (container) {
        container.innerHTML = '<div style="color: var(--text-muted); text-align: center; padding: 10px;">ยังไม่มีสัญญาณเตือนในเซสชันนี้ (ระบบจะบันทึกอัตโนมัติเมื่อข่าวประกาศผลจริง)</div>';
      }
    });
  }

  // Initialize Data & SSE
  fetchCalendar(false);
  setupSSE();

  // Initialize Real-Time Market Prices
  updateMarketPrices();
  setInterval(updateMarketPrices, 3000); // Poll prices every 3 seconds

  // Periodic polling safety net every 20s
  setInterval(() => {
    fetchCalendar(false);
  }, 20000);
});
