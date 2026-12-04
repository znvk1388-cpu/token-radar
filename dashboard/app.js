// Token Launch Radar — page logic. Renders entirely from window.RADAR, the
// data file the radar program writes beside this page; no network, no library.
(function () {
  'use strict';
  var R = window.RADAR;
  var rows = R.board.slice();
  var state = { sort: 'rank', dir: 1, q: '', category: '', chain: '', minTvl: 0, watchOnly: false };

  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
    return '$' + n;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ageLabel(days) {
    if (days >= 730) return (days / 365).toFixed(1) + ' yrs';
    if (days >= 60) return Math.round(days / 30.4) + ' mo';
    return days + ' d';
  }
  function changeCell(v) {
    if (v === null || v === undefined) return '<td class="num">—</td>';
    var cls = v >= 0 ? 'up' : 'down';
    return '<td class="num ' + cls + '">' + (v >= 0 ? '+' : '') + v.toFixed(1) + '%</td>';
  }

  // Header stats, straight from the program's own counts.
  var stats = [
    [R.counts.rows, 'ranked pre-token'],
    [R.counts.watchlist, 'watchlist covered'],
    [R.counts.early, 'early finds below the floor'],
    [R.counts.live, 'already live, set aside']
  ];
  document.getElementById('stats').innerHTML = stats.map(function (s) {
    return '<div class="stat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>';
  }).join('');

  // Filter option lists come from the data itself, so new categories appear alone.
  var cats = {}, chains = {};
  rows.forEach(function (r) { cats[r.category] = 1; r.chains.forEach(function (c) { chains[c] = 1; }); });
  var catSel = document.getElementById('f-category');
  Object.keys(cats).sort().forEach(function (c) { catSel.insertAdjacentHTML('beforeend', '<option>' + esc(c) + '</option>'); });
  var chainSel = document.getElementById('f-chain');
  Object.keys(chains).sort().forEach(function (c) { chainSel.insertAdjacentHTML('beforeend', '<option>' + esc(c) + '</option>'); });

  function visible() {
    var out = rows.filter(function (r) {
      if (state.watchOnly && !r.watchlist) return false;
      if (state.category && r.category !== state.category) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (r.tvl_usd < state.minTvl) return false;
      if (state.q) {
        var hay = (r.name + ' ' + r.slug + ' ' + r.category).toLowerCase();
        if (hay.indexOf(state.q) < 0) return false;
      }
      return true;
    });
    var k = state.sort, d = state.dir;
    out.sort(function (a, b) {
      var x = a[k], y = b[k];
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      if (typeof x === 'string') return x.localeCompare(y) * d;
      return (x - y) * d;
    });
    return out;
  }

  function renderBoard() {
    var list = visible();
    document.getElementById('count').textContent = list.length + ' of ' + rows.length + ' protocols shown';
    document.getElementById('rows').innerHTML = list.map(function (r) {
      var first = r.farm_steps[0];
      return '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span>' + (r.watchlist ? '<span class="badge">watchlist</span>' : '') +
        '<br><span class="slug">' + esc(r.slug) + ' · ' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</span></td>' +
        '<td>' + esc(r.category) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        changeCell(r.change_7d) +
        '<td class="num">' + ageLabel(r.age_days) + '</td>' +
        '<td class="num value">' + money(r.implied_value_usd) + '</td>' +
        '<td class="plan"><b>' + r.farm_steps.length + ' steps.</b> ' + esc(first.length > 150 ? first.slice(0, 150) + '…' : first) + '</td></tr>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('#rows tr'), function (tr) {
      tr.addEventListener('click', function () { showDetail(tr.getAttribute('data-slug')); });
    });
  }

  function showDetail(slug) {
    var r = null;
    rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    var d = document.getElementById('detail-view');
    d.innerHTML =
      '<button class="back" id="back">← Back to the board</button>' +
      '<h2>' + esc(r.name) + (r.watchlist ? '<span class="badge">watchlist</span>' : '') + '</h2>' +
      '<p class="sub">' + esc(r.category) + ' · ' + esc(r.chains.join(', ')) + ' · records no token in the snapshot of ' + esc(R.as_of) + '</p>' +
      '<div class="factors">' +
      '<div class="factor"><b>' + money(r.tvl_usd) + '</b><span>TVL</span></div>' +
      '<div class="factor"><b>× ' + r.multiple.toFixed(2) + '</b><span>category multiple</span></div>' +
      '<div class="factor"><b>× ' + r.growth_factor.toFixed(2) + '</b><span>growth factor (7d ' + (r.change_7d === null ? 'n/a' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '%') + ')</span></div>' +
      '<div class="factor"><b>× ' + r.maturity_factor.toFixed(2) + '</b><span>maturity factor (' + ageLabel(r.age_days) + ' tokenless)</span></div>' +
      '<div class="factor"><b class="value">' + money(r.implied_value_usd) + '</b><span>implied value, rank #' + r.rank + '</span></div>' +
      '</div>' +
      '<h3>Farm plan — ' + r.farm_steps.length + ' steps</h3>' +
      '<ol class="steps">' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    document.getElementById('board-view').hidden = true;
    document.querySelector('.controls').style.display = 'none';
    d.hidden = false;
    document.getElementById('back').addEventListener('click', function () {
      d.hidden = true;
      document.getElementById('board-view').hidden = false;
      document.querySelector('.controls').style.display = '';
    });
    window.scrollTo(0, 0);
  }

  // The live comparison set: tokens that already trade, never ranked.
  document.getElementById('live-list').innerHTML = R.live.slice(0, 24).map(function (p) {
    return '<span class="chip"><b>' + esc(p.name) + '</b> ' + esc(p.symbol || '') + ' · mcap ' + money(p.mcap_usd) + ' · ' + p.ratio.toFixed(2) + '× TVL</span>';
  }).join('');

  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value.trim().toLowerCase(); renderBoard(); });
  catSel.addEventListener('change', function (e) { state.category = e.target.value; renderBoard(); });
  chainSel.addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
  document.getElementById('f-tvl').addEventListener('change', function (e) { state.minTvl = Number(e.target.value); renderBoard(); });
  document.getElementById('f-watch').addEventListener('change', function (e) { state.watchOnly = e.target.checked; renderBoard(); });
  Array.prototype.forEach.call(document.querySelectorAll('th[data-sort]'), function (th) {
    th.addEventListener('click', function () {
      var k = th.getAttribute('data-sort');
      if (state.sort === k) state.dir = -state.dir;
      else { state.sort = k; state.dir = k === 'name' || k === 'category' ? 1 : -1; if (k === 'rank') state.dir = 1; }
      renderBoard();
    });
  });

  renderBoard();
})();
