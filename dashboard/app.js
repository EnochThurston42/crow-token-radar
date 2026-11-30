// Launch Radar - the page.
//
// The board's data arrives as window.RADAR, written by the program from the same rows
// that go into board.json, so what the reader sees and what the gate reads are one set
// of numbers. This file renders it: the table, the filters, the sort, and the detail
// panel with each protocol's farm plan.
//
// Nothing here reaches the network. No fetch, no import, no web font.

(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA || !DATA.rows) {
    document.getElementById('snapshot-line').textContent = 'no board data was found beside this page';
    return;
  }

  var ROWS = DATA.rows;
  var META = DATA.meta;

  var state = {
    q: '',
    category: '',
    chain: '',
    watchlistOnly: false,
    sortKey: 'implied_value_usd',
    sortDir: 'desc',
    open: null,
  };

  var el = {
    snapshot: document.getElementById('snapshot-line'),
    chips: document.getElementById('stat-chips'),
    weights: document.getElementById('weights'),
    rule: document.getElementById('model-rule'),
    q: document.getElementById('q'),
    category: document.getElementById('category'),
    chain: document.getElementById('chain'),
    watchlist: document.getElementById('watchlist'),
    watchCount: document.getElementById('watchlist-count'),
    sort: document.getElementById('sort'),
    reset: document.getElementById('reset'),
    count: document.getElementById('toolbar-count'),
    rows: document.getElementById('rows'),
    empty: document.getElementById('empty'),
    detailEmpty: document.getElementById('detail-empty'),
    detailBody: document.getElementById('detail-body'),
    source: document.getElementById('source-line'),
  };

  // ---------------------------------------------------------------- format

  function usd(v) {
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return '$' + Math.round(v / 1e6) + 'M';
    if (v >= 1e3) return '$' + Math.round(v / 1e3) + 'K';
    return '$' + v;
  }

  function usdFull(v) {
    return '$' + v.toLocaleString('en-US');
  }

  function pct(v) {
    if (v === null || v === undefined) return '—';
    return (v > 0 ? '+' : '') + v.toFixed(1) + '%';
  }

  function days(v) {
    if (v === null || v === undefined) return '—';
    if (v >= 365) return Math.round(v / 365.25 * 10) / 10 + 'y';
    return v + 'd';
  }

  function text(node, value) {
    node.textContent = value;
    return node;
  }

  function make(tag, className, value) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined && value !== null) node.textContent = value;
    return node;
  }

  // ---------------------------------------------------------------- chrome

  function renderChrome() {
    text(el.snapshot,
      'snapshot ' + META.as_of +
      '  ·  ' + META.protocols + ' protocols at or above $5M TVL  ·  ' +
      META.pre_token + ' record no token  ·  floor $' + Math.round(META.floor_usd / 1e6) + 'M');

    var chips = [
      ['board rows', String(META.rows), 'accent'],
      ['watchlist covered', META.watchlist_rows + '/' + META.watchlist, 'warn'],
      ['early finds', String(META.early_rows), 'early'],
      ['scan date', META.as_of, ''],
    ];
    el.chips.textContent = '';
    chips.forEach(function (c) {
      var chip = make('div', 'chip' + (c[2] ? ' ' + c[2] : ''));
      chip.appendChild(make('span', 'chip-label', c[0]));
      chip.appendChild(make('span', 'chip-value', c[1]));
      el.chips.appendChild(chip);
    });

    var weights = META.weights;
    var names = {
      size: 'size (TVL)',
      momentum: 'momentum (7d)',
      age: 'age (tracked)',
      category: 'category',
      chains: 'chains',
      watchlist: 'watchlist',
    };
    var max = 0;
    Object.keys(weights).forEach(function (k) { if (weights[k] > max) max = weights[k]; });
    el.weights.textContent = '';
    Object.keys(names).forEach(function (key) {
      var w = weights[key];
      if (w === undefined) return;
      var row = make('div', 'weight');
      row.appendChild(make('span', 'weight-name', names[key]));
      var bar = make('span', 'weight-bar');
      var fill = make('span', 'weight-fill');
      fill.style.width = Math.round((w / max) * 100) + '%';
      bar.appendChild(fill);
      row.appendChild(bar);
      row.appendChild(make('span', 'weight-pct', Math.round(w * 100) + '%'));
      el.weights.appendChild(row);
    });

    text(el.rule, META.model_summary);
    text(el.source, META.source);
    text(el.watchCount, META.watchlist_rows + ' rows');
  }

  function fillOptions() {
    var cats = {};
    var chains = {};
    ROWS.forEach(function (row) {
      if (row.category) cats[row.category] = (cats[row.category] || 0) + 1;
      row.chains.forEach(function (c) { chains[c] = (chains[c] || 0) + 1; });
    });
    Object.keys(cats).sort().forEach(function (c) {
      var option = make('option', null, c + ' (' + cats[c] + ')');
      option.value = c;
      el.category.appendChild(option);
    });
    Object.keys(chains).sort().forEach(function (c) {
      var option = make('option', null, c + ' (' + chains[c] + ')');
      option.value = c;
      el.chain.appendChild(option);
    });
  }

  // ---------------------------------------------------------------- filtering

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var out = ROWS.filter(function (row) {
      if (state.watchlistOnly && !row.on_watchlist) return false;
      if (state.category && row.category !== state.category) return false;
      if (state.chain && row.chains.indexOf(state.chain) === -1) return false;
      if (q) {
        var hay = (row.name + ' ' + row.slug + ' ' + (row.category || '')).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var key = state.sortKey;
    var dir = state.sortDir === 'asc' ? 1 : -1;
    out.sort(function (a, b) {
      var av = a[key];
      var bv = b[key];
      if (av === null || av === undefined) av = -Infinity;
      if (bv === null || bv === undefined) bv = -Infinity;
      if (typeof av === 'string' || typeof bv === 'string') {
        av = String(av);
        bv = String(bv);
        if (av < bv) return -1 * dir;
        if (av > bv) return 1 * dir;
      } else if (av !== bv) {
        return (av - bv) * dir;
      }
      return a.rank - b.rank;
    });
    return out;
  }

  // ---------------------------------------------------------------- table

  function renderTable() {
    var rows = visibleRows();
    el.rows.textContent = '';
    el.empty.hidden = rows.length > 0;
    text(el.count, rows.length + ' of ' + ROWS.length + ' rows shown');

    var top = rows.length ? rows[0].implied_value_usd : 1;

    rows.forEach(function (row) {
      var tr = document.createElement('tr');
      tr.dataset.slug = row.slug;
      if (state.open === row.slug) tr.className = 'open';

      tr.appendChild(make('td', 'cell-rank', String(row.rank)));

      var nameCell = document.createElement('td');
      var nameBox = make('div', 'cell-name');
      var line = make('div', 'name-line');
      line.appendChild(make('span', null, row.name));
      line.appendChild(make('span', 'slug', row.slug));
      if (row.on_watchlist) line.appendChild(make('span', 'tag tag-watch', 'watch'));
      else line.appendChild(make('span', 'tag tag-early', 'early'));
      nameBox.appendChild(line);
      nameCell.appendChild(nameBox);
      tr.appendChild(nameCell);

      tr.appendChild(make('td', 'cell-cat', row.category || '—'));

      var chainsCell = make('td', 'cell-chains');
      if (row.chains.length === 0) {
        chainsCell.textContent = '—';
      } else {
        chainsCell.appendChild(document.createTextNode(row.chains.slice(0, 2).join(', ')));
        if (row.chains.length > 2) {
          chainsCell.appendChild(make('span', 'chain-more', ' +' + (row.chains.length - 2)));
        }
      }
      tr.appendChild(chainsCell);

      tr.appendChild(make('td', 'cell-num', usd(row.tvl_usd)));

      var changeClass = 'cell-num cell-change ';
      if (row.change_7d === null) changeClass += 'flat';
      else if (row.change_7d > 0) changeClass += 'pos';
      else if (row.change_7d < 0) changeClass += 'neg';
      else changeClass += 'flat';
      tr.appendChild(make('td', changeClass, pct(row.change_7d)));

      var valueCell = make('td', 'cell-num cell-value');
      var bar = make('span', 'value-bar');
      bar.style.width = Math.max(2, Math.round((row.implied_value_usd / top) * 100)) + '%';
      valueCell.appendChild(bar);
      valueCell.appendChild(make('span', 'value-text', usd(row.implied_value_usd)));
      tr.appendChild(valueCell);

      tr.appendChild(make('td', 'cell-num', days(row.days_live)));
      tr.appendChild(make('td', 'cell-reason', row.reason));

      var openCell = document.createElement('td');
      var button = make('button', 'row-open', '▸');
      button.type = 'button';
      button.setAttribute('aria-label', 'Open the farm plan for ' + row.name);
      button.addEventListener('click', function (event) {
        event.stopPropagation();
        openRow(row.slug);
      });
      openCell.appendChild(button);
      tr.appendChild(openCell);

      tr.addEventListener('click', function () { openRow(row.slug); });
      el.rows.appendChild(tr);
    });
  }

  // ---------------------------------------------------------------- detail

  function factorRow(name, value) {
    var row = make('div', 'factor');
    row.appendChild(make('span', 'factor-name', name));
    var track = make('span', 'factor-track');
    var fill = make('span', 'factor-fill');
    fill.style.width = Math.max(2, Math.min(100, Math.round(value * 50))) + '%';
    track.appendChild(fill);
    row.appendChild(track);
    row.appendChild(make('span', 'factor-value', value.toFixed(2)));
    return row;
  }

  function openRow(slug) {
    var row = null;
    for (var i = 0; i < ROWS.length; i++) {
      if (ROWS[i].slug === slug) { row = ROWS[i]; break; }
    }
    if (!row) return;
    state.open = slug;
    renderTable();
    renderDetail(row);
  }

  function renderDetail(row) {
    el.detailEmpty.hidden = true;
    el.detailBody.hidden = false;
    el.detailBody.textContent = '';

    var head = make('div', 'detail-head');
    var left = document.createElement('div');
    left.appendChild(make('h3', 'detail-name', row.name));
    left.appendChild(make('p', 'detail-slug', row.slug + '  ·  rank #' + row.rank));
    head.appendChild(left);

    var right = make('div', 'detail-value');
    right.appendChild(make('div', 'detail-value-label', 'implied value'));
    right.appendChild(make('div', 'detail-value-amount', usdFull(row.implied_value_usd)));
    right.appendChild(make('div', 'detail-rank', row.on_watchlist ? 'on the house watchlist' : 'early find, below the floor'));
    head.appendChild(right);
    el.detailBody.appendChild(head);

    var metrics = make('div', 'detail-metrics');
    var metricData = [
      ['TVL', usd(row.tvl_usd)],
      ['7-day change', pct(row.change_7d)],
      ['Category', row.category || '—'],
      ['Chains', String(row.chains.length)],
      ['Tracked', row.days_live === null ? 'no date' : row.days_live + ' days'],
      ['Value per $1M TVL', '$' + (row.implied_value_usd / Math.max(row.tvl_usd, 1) * 1e6).toFixed(0)],
    ];
    metricData.forEach(function (m) {
      var box = make('div', 'metric');
      box.appendChild(make('div', 'metric-label', m[0]));
      box.appendChild(make('div', 'metric-value', m[1]));
      metrics.appendChild(box);
    });
    el.detailBody.appendChild(metrics);

    el.detailBody.appendChild(make('h4', 'detail-section-title', 'Why it sits here'));
    el.detailBody.appendChild(make('p', 'detail-reason', row.reason));

    el.detailBody.appendChild(make('h4', 'detail-section-title', 'The model\'s factors'));
    var f = row.factors;
    el.detailBody.appendChild(factorRow('size', f.size_score));
    el.detailBody.appendChild(factorRow('momentum', f.momentum_score));
    el.detailBody.appendChild(factorRow('age', f.age_score));
    el.detailBody.appendChild(factorRow('category', f.category_score));
    el.detailBody.appendChild(factorRow('chains', f.chain_score));
    el.detailBody.appendChild(factorRow('watchlist', f.watchlist_score));

    el.detailBody.appendChild(make('h4', 'detail-section-title', 'Farm plan (' + row.farm_steps.length + ' steps)'));
    var steps = make('ol', 'steps');
    row.farm_steps.forEach(function (step) {
      steps.appendChild(make('li', 'step', step));
    });
    el.detailBody.appendChild(steps);

    el.detailBody.appendChild(make('p', 'detail-foot',
      'This protocol RECORDS no token in DefiLlama\'s file. That is the snapshot\'s record, not proof that no token ' +
      'exists, and the implied value above is this radar\'s own claim rather than a forecast or a make.fun figure.'));
  }

  // ---------------------------------------------------------------- wiring

  function markSortedHeader() {
    var heads = document.querySelectorAll('table.board thead th[data-sort]');
    for (var i = 0; i < heads.length; i++) {
      var head = heads[i];
      var isSorted = head.getAttribute('data-sort') === state.sortKey;
      head.classList.toggle('sorted', isSorted);
      head.classList.toggle('asc', isSorted && state.sortDir === 'asc');
    }
  }

  el.q.addEventListener('input', function () {
    state.q = el.q.value;
    renderTable();
  });
  el.category.addEventListener('change', function () {
    state.category = el.category.value;
    renderTable();
  });
  el.chain.addEventListener('change', function () {
    state.chain = el.chain.value;
    renderTable();
  });
  el.watchlist.addEventListener('change', function () {
    state.watchlistOnly = el.watchlist.checked;
    renderTable();
  });
  el.sort.addEventListener('change', function () {
    var parts = el.sort.value.split('|');
    state.sortKey = parts[0];
    state.sortDir = parts[1] || 'desc';
    renderTable();
    markSortedHeader();
  });
  el.reset.addEventListener('click', function () {
    state.q = '';
    state.category = '';
    state.chain = '';
    state.watchlistOnly = false;
    state.sortKey = 'implied_value_usd';
    state.sortDir = 'desc';
    el.q.value = '';
    el.category.value = '';
    el.chain.value = '';
    el.watchlist.checked = false;
    el.sort.value = 'implied_value_usd|desc';
    renderTable();
    markSortedHeader();
  });

  var heads = document.querySelectorAll('table.board thead th[data-sort]');
  for (var h = 0; h < heads.length; h++) {
    heads[h].addEventListener('click', function () {
      var key = this.getAttribute('data-sort');
      if (state.sortKey === key) {
        state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
      } else {
        state.sortKey = key;
        state.sortDir = key === 'name' ? 'asc' : 'desc';
      }
      el.sort.value = '';
      renderTable();
      markSortedHeader();
    });
  }

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && state.open) {
      state.open = null;
      renderTable();
      el.detailEmpty.hidden = false;
      el.detailBody.hidden = true;
      el.detailBody.textContent = '';
    }
  });

  // A link can open a row and set the filters straight away: the page reads
  // #open=<slug>, #cat=<category>, #chain=<chain>, #wl=1 and #q=<text>.
  var hash = window.location.hash || '';
  var match = /(?:^|[#&])open=([A-Za-z0-9._-]+)/.exec(hash);
  var catMatch = /(?:^|[#&])cat=([^&]+)/.exec(hash);
  var chainMatch = /(?:^|[#&])chain=([^&]+)/.exec(hash);
  var qMatch = /(?:^|[#&])q=([^&]+)/.exec(hash);
  var wlMatch = /(?:^|[#&])wl=1(?:&|$)/.exec(hash);
  if (catMatch) state.category = decodeURIComponent(catMatch[1]);
  if (chainMatch) state.chain = decodeURIComponent(chainMatch[1]);
  if (qMatch) state.q = decodeURIComponent(qMatch[1]);
  if (wlMatch) state.watchlistOnly = true;

  renderChrome();
  fillOptions();

  // The controls show the state the link asked for, so the reader sees the same filter
  // the screenshot shows.
  if (state.q) el.q.value = state.q;
  if (state.category) el.category.value = state.category;
  if (state.chain) el.chain.value = state.chain;
  if (state.watchlistOnly) el.watchlist.checked = true;

  if (match) {
    openRow(match[1]);
  } else {
    openRow(ROWS[0].slug);
  }
  renderTable();
  markSortedHeader();
})();
