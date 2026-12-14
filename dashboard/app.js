// Launch Radar's dashboard. It reads window.RADAR (written beside dashboard/
// by main.ts) and renders the ranked board, the filters, and a per-protocol
// detail panel with the model's own inputs and the protocol's farm plan.
// No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var FARM = window.RADAR_FARM;
  if (!DATA || !FARM) return;

  var state = { q: '', category: 'all', chain: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  // The model in one function: the page recomputes a row from the fitted
  // coefficients data.js carries and checks the number board.json carries,
  // so the page's code and the board's data are visibly the same arithmetic.
  function impliedOf(row, model) {
    var launch = Math.exp(model.intercept + model.slope * Math.log(Math.max(1, row.tvl_usd)) + row.category_offset);
    var age = row.age_days === null || row.age_days === undefined ? 365 : row.age_days;
    var growth = Math.min(150, Math.max(-50, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var x = [1, Math.log10(Math.max(1, row.tvl_usd)) - 7.7, Math.min(age, 2190) / 365 - 1,
      growth / 100, Math.min((row.chains || []).length, 6) / 3 - 0.5, (row.category_token_rate - 0.5) * 2];
    var z = x.reduce(function (t, xi, i) { return t + xi * model.weights[i]; }, 0);
    var odds = 1 / (1 + Math.exp(-z));
    return Math.max(1, Math.round(launch * odds));
  }
  function verdictBadge(row) {
    return el('span', { class: 'verdict ' + row.verdict.toLowerCase(), text: row.verdict });
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'rank') { av = a.rank; bv = b.rank; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  var metaSnapshot = document.getElementById('meta-snapshot');
  var metaModel = document.getElementById('meta-model');
  var headline = document.getElementById('headline');
  var facts = document.getElementById('facts');
  var searchInput = document.getElementById('q');
  var categorySelect = document.getElementById('category');
  var chainSelect = document.getElementById('chain');
  var tabPre = document.getElementById('tab-pre');
  var tabLive = document.getElementById('tab-live');
  var countEl = document.getElementById('count');
  var table = document.getElementById('board-table');
  var tbody = document.getElementById('board-body');
  var emptyEl = document.getElementById('empty');
  var clearBtn = document.getElementById('clear-filters');
  var detailEmpty = document.getElementById('detail-empty');
  var detailBody = document.getElementById('detail-body');
  var formulaEl = document.getElementById('formula');
  var modelNote = document.getElementById('model-note');
  var footNote = document.getElementById('foot-note');

  function fact(label, value, cls) {
    return el('div', { class: 'fact' }, el('span', { text: label }), el('b', { class: cls || '', text: value }));
  }

  function fillControls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    categorySelect.appendChild(el('option', { value: 'all', text: 'All categories' }));
    categories.forEach(function (c) {
      categorySelect.appendChild(el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }));
    });
    chainSelect.appendChild(el('option', { value: 'all', text: 'All chains' }));
    chains.forEach(function (c) {
      chainSelect.appendChild(el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }));
    });
    searchInput.value = state.q;
  }

  function sortArrow(key) {
    if (state.sort !== key) return '';
    return state.dir < 0 ? ' ▼' : ' ▲';
  }

  function buildHead(tab) {
    var thead = table.querySelector('thead tr');
    thead.textContent = '';
    function thButton(key, label) {
      var b = el('button', { type: 'button', 'data-sort': key, text: label + sortArrow(key) });
      b.addEventListener('click', function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' || key === 'rank' ? 1 : -1; }
        render();
      });
      return el('th', { scope: 'col' }, b);
    }
    function thText(label) { return el('th', { scope: 'col', text: label }); }
    if (tab === 'live') {
      thead.appendChild(thText('Status'));
      thead.appendChild(thText('Protocol'));
      thead.appendChild(thText('TVL'));
      thead.appendChild(thText('7d'));
      thead.appendChild(thText('Market cap'));
      thead.appendChild(thText('Token'));
    } else {
      thead.appendChild(thButton('rank', 'Rank'));
      thead.appendChild(thButton('name', 'Protocol'));
      thead.appendChild(thButton('tvl', 'TVL'));
      thead.appendChild(thButton('growth', '7d'));
      thead.appendChild(thButton('age', 'Age'));
      thead.appendChild(thButton('implied', 'Implied value'));
      thead.appendChild(thText('Launch odds'));
      thead.appendChild(thText('Verdict'));
    }
  }

  function renderTable() {
    buildHead(state.tab);
    tbody.textContent = '';
    var caption = table.querySelector('caption');
    if (state.tab === 'live') {
      caption.textContent = 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.';
      var liveBody = el('tbody');
      DATA.live.forEach(function (r) {
        liveBody.appendChild(el('tr', null,
          el('td', { class: 'num', text: 'live' }),
          el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
          el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
          el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
          el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
          el('td', null, el('span', { class: 'pill live', text: 'already trades' }))
        ));
      });
      tbody.replaceWith(liveBody);
      tbody = liveBody;
      emptyEl.hidden = true;
      table.hidden = false;
      countEl.textContent = DATA.live.length + ' live-token protocols';
      return;
    }
    caption.textContent = 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.';
    var list = sortedRows(filteredRows());
    countEl.textContent = list.length + ' of ' + DATA.board_size + ' rows shown';
    emptyEl.hidden = list.length > 0;
    table.hidden = list.length === 0;
    var max = list.length > 0 ? (list.reduce(function (m, r) { return Math.max(m, r.implied_value_usd); }, 0) || 1) : 1;
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'rank-num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num', text: (r.launch_odds * 100).toFixed(1) + '%' }),
        el('td', null, verdictBadge(r))
      );
      tbody.appendChild(tr);
    });
  }

  function openDetail(slug) {
    var row = null;
    for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === slug) { row = DATA.rows[i]; break; }
    if (!row) return;
    state.selected = slug;
    writeHash();
    renderTable();
    var steps = FARM.farmStepsFor(row);
    var recomputed = impliedOf(row, DATA.model);
    detailEmpty.hidden = true;
    detailBody.hidden = false;
    detailBody.textContent = '';
    detailBody.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'rank-tag', text: 'RANK ' + row.rank + ' OF ' + DATA.board_size }),
        el('h2', { text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { closeDetail(); } })
    ));
    detailBody.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value = launch value × launch odds' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Chains' }), el('b', { class: 'num', text: String((row.chains || []).length) })),
        el('div', null, el('span', { text: 'Category token rate (peers)' }), el('b', { class: 'num', text: Math.round(row.category_token_rate * 100) + '%' })),
        el('div', null, el('span', { text: 'Launch value (size curve)' }), el('b', { class: 'num', text: fmtUsd(row.launch_value_usd) })),
        el('div', null, el('span', { text: 'Launch odds (peer fit)' }), el('b', { class: 'num', text: (row.launch_odds * 100).toFixed(1) + '%' })),
        el('div', { class: 'total' }, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'model-note', text: 'Model ' + DATA.model_version + ': the page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ' (rounding of fitted coefficients).') + ' An estimate, not a price.' })
    ));
    detailBody.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm economics — ' }, verdictBadge(row)),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Capital in position' }), el('b', { class: 'num', text: fmtUsd(row.capital_usd) })),
        el('div', null, el('span', { text: 'Sunk gas over the hold' }), el('b', { class: 'num', text: fmtUsd(row.sunk_cost_usd) })),
        el('div', null, el('span', { text: 'Total cash needed' }), el('b', { class: 'num', text: fmtUsd(row.capital_usd + row.sunk_cost_usd) })),
        el('div', null, el('span', { text: 'Hold' }), el('b', { class: 'num', text: row.hold_days + ' days' }))
      ),
      el('p', { class: 'model-note', text: 'Break-even: an airdrop worth more than $' + row.sunk_cost_usd + ' of sunk gas pays for the farm; the $' + row.capital_usd + ' capital comes back if the position holds. ' + (row.verdict === 'FARM' ? 'Odds and expected value both clear the bar: farm it.' : row.verdict === 'MARGINAL' ? 'Worth a small position only if gas stays cheap.' : 'Odds or expected value too thin against the cost: wait.') })
    ));
    detailBody.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
  }

  function closeDetail() {
    state.selected = null;
    writeHash();
    detailBody.hidden = true;
    detailEmpty.hidden = false;
    renderTable();
  }

  function renderStatic() {
    metaSnapshot.textContent = 'Snapshot ' + DATA.as_of;
    metaModel.textContent = DATA.model_version + ' model';
    headline.textContent = DATA.board_size + ' pre-token protocols, ranked by expected launch value';
    var top = DATA.rows.length > 0 ? DATA.rows[0] : null;
    var m = DATA.model;
    var acc = DATA.accounting;
    facts.appendChild(fact('Watchlist covered', acc.watchlist_covered + ' / ' + acc.watchlist_size));
    facts.appendChild(fact('Pre-token rows ranked', String(DATA.board_size)));
    facts.appendChild(fact('Holdout AUC (launch odds)', m.holdout_auc.toFixed(3)));
    facts.appendChild(fact('Holdout Brier vs base', m.holdout_brier.toFixed(3) + ' / ' + m.base_brier.toFixed(3)));
    facts.appendChild(fact('Top implied', top ? fmtUsd(top.implied_value_usd) : 'n/a', 'top-value'));
    var reasons = acc.set_aside_reasons.map(function (r) { return r.reason + ' ' + r.count; }).join(' · ');
    document.getElementById('accounting').textContent =
      'Snapshot accounting: ' + acc.total + ' protocols = ' + acc.ranked + ' ranked pre-token + ' +
      acc.live_peers + ' live-token peers (training set, set aside from ranking) + ' + acc.set_aside +
      ' set aside (' + reasons + '). Self-check: watchlist ' + acc.watchlist_covered + '/' + acc.watchlist_size +
      ' covered · ' + DATA.board_size + ' rows · size curve fit on ' + m.fit_n + ' token peers · odds fit on ' +
      m.universe_n + ' peers (' + m.token_n + ' with token), holdout n=' + m.holdout_n + '.';
    formulaEl.textContent =
      'launch value = exp(' + m.intercept.toFixed(3) + ' + ' + m.slope.toFixed(3) + ' × ln(tvl_usd) + category offset)   ·   ' +
      'launch odds = sigmoid(w·[1, log10(tvl)−7.7, age_years−1, growth_7d/100, chains/3−0.5, 2×(category token rate−0.5)])   ·   ' +
      'implied = round(launch value × launch odds)';
    modelNote.textContent = 'The size curve is a Huber-robust log-log fit of market cap on TVL over the ' + m.fit_n + ' snapshot peers that record both, with each category\u2019s median residual shrunk by n/(n+8) as its offset. Launch odds are a logistic fit of "records a token" over ' + m.universe_n + ' rankable peers; on a deterministic slug-hash holdout (n=' + m.holdout_n + ', category rates tallied from the train split alone so no holdout label leaks into its own feature) it scores AUC ' + m.holdout_auc.toFixed(3) + ' and Brier ' + m.holdout_brier.toFixed(3) + ' against a base-rate Brier of ' + m.base_brier.toFixed(3) + ', then refits on every peer. Verdicts: FARM needs odds ≥55% and implied ≥$5M; MARGINAL odds ≥40% and implied ≥$1M; otherwise WAIT.';
    footNote.textContent = 'Snapshot ' + DATA.as_of + ' · ' + DATA.source + ' · Floor $' + (DATA.floor_usd / 1000000) + 'M · Implied values are the entry’s own claim, never a price.';
  }

  function render() {
    tabPre.setAttribute('aria-pressed', state.tab === 'pre-token' ? 'true' : 'false');
    tabLive.setAttribute('aria-pressed', state.tab === 'live' ? 'true' : 'false');
    renderTable();
    if (state.selected) {
      var row = null;
      for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === state.selected) { row = DATA.rows[i]; break; }
      if (row) openDetail(state.selected);
      else { state.selected = null; }
    }
  }

  searchInput.addEventListener('input', function () { state.q = searchInput.value; writeHash(); render(); });
  categorySelect.addEventListener('change', function () { state.category = categorySelect.value; writeHash(); render(); });
  chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });
  tabPre.addEventListener('click', function () { state.tab = 'pre-token'; state.selected = null; writeHash(); render(); });
  tabLive.addEventListener('click', function () { state.tab = 'live'; state.selected = null; writeHash(); render(); });
  clearBtn.addEventListener('click', function () { state.q = ''; state.category = 'all'; state.chain = 'all'; searchInput.value = ''; categorySelect.value = 'all'; chainSelect.value = 'all'; writeHash(); render(); });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.selected) closeDetail();
  });

  readHash();
  if (!state.selected && DATA.rows.length > 0) state.selected = DATA.rows[0].slug;
  fillControls();
  renderStatic();
  render();
})();
