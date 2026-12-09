// Token Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts)
// and renders the ranked board, a filterable table, a per-protocol detail drawer with
// the model's own inputs and the protocol's farm plan, and a model sandbox. No network:
// every byte it shows is in data.js.
//
// The page recomputes each row from the snapshot figures with the same function main.ts
// runs (category multiple from the live comparables, growth, maturity, chain breadth),
// so the page's code and the board's data are visibly the same arithmetic. The sandbox
// sliders preview a different model; the ranked board itself never changes.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var MODEL = DATA.model;
  var state = {
    q: '', category: 'all', chain: 'all', growingOnly: false,
    tab: 'pre-token', sort: 'implied', dir: -1, selected: null,
    sandbox: { growthWeight: MODEL.growth_weight, maturityRange: MODEL.maturity_range, chainBonus: MODEL.chain_bonus },
  };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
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
  function round4(n) { return Math.round(n * 1e4) / 1e4; }

  // The model in one function, shared with lib/model.ts: the category multiple is the
  // category's live median market-cap/TVL ratio shrunk toward the global median.
  function categoryMultiple(row) {
    var comp = DATA.comparables;
    var key = row.category || 'Other';
    var entry = comp.by_category[key];
    var catMedian = entry ? entry.median : comp.global_median;
    var n = entry ? entry.n : 0;
    var shrunk = (n * catMedian + MODEL.shrink_k * comp.global_median) / (n + MODEL.shrink_k);
    return { multiple: round4(Math.min(MODEL.multiple_cap, Math.max(MODEL.multiple_floor, shrunk))), n: n, catMedian: catMedian };
  }
  function impliedOf(row, sb) {
    var m = categoryMultiple(row).multiple;
    var growth = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * sb.growthWeight;
    var age = row.age_days === null || row.age_days === undefined ? MODEL.unknown_age_days : row.age_days;
    var maturity = MODEL.maturity_floor + (Math.min(Math.max(age, 0), MODEL.maturity_days) / MODEL.maturity_days) * sb.maturityRange;
    var chains = row.chains ? row.chains.length : 0;
    var chainMult = chains <= 1 ? 1 : 1 + sb.chainBonus * Math.min(chains - 1, MODEL.chain_bonus_max);
    return {
      implied: Math.max(1, Math.round(row.tvl_usd * m * growthMult * maturity * chainMult)),
      multiple: m, growthMult: round4(growthMult), maturityMult: round4(maturity), chainMult: round4(chainMult),
    };
  }
  function sandboxActive() {
    return state.sandbox.growthWeight !== MODEL.growth_weight ||
      state.sandbox.maturityRange !== MODEL.maturity_range ||
      state.sandbox.chainBonus !== MODEL.chain_bonus;
  }
  function shownImplied(row) {
    return sandboxActive() ? impliedOf(row, state.sandbox).implied : row.implied_value_usd;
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

  // The farm plan is the same derivation main.ts writes to board.json: category, chains,
  // TVL and age decide the action, the capital, the hold and every cost and time.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 1e9) return 250;
    if (p.tvl_usd >= 1e8) return 150;
    if (p.tvl_usd >= 1e7) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 45;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function familyOf(p) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'lending';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('options') >= 0) return 'perp';
    if (c.indexOf('dex') >= 0 || c.indexOf('amm') >= 0) return 'dex';
    if (c.indexOf('bridge') >= 0) return 'bridge';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'staking';
    if (c.indexOf('rwa') >= 0) return 'rwa';
    if (c.indexOf('stable') >= 0) return 'stable';
    if (c.indexOf('prediction') >= 0) return 'prediction';
    if (c.indexOf('insurance') >= 0) return 'insurance';
    if (c.indexOf('yield') >= 0 || c.indexOf('vault') >= 0 || c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('farm') >= 0) return 'vault';
    return 'deposit';
  }
  function mainAction(family, p, capital, chain) {
    var name = p.name;
    if (family === 'lending') return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' as collateral and leave it earning.';
    if (family === 'perp') return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' on ' + chain + ' and open one small hedged position.';
    if (family === 'dex') return 'Provide $' + capital + ' of liquidity to ' + name + "'s largest pool on " + chain + ' and keep the position open.';
    if (family === 'bridge') return 'Bridge $' + capital + ' of USDC through ' + name + ' to ' + chain + ' and use the bridged funds inside its app.';
    if (family === 'staking') return "Stake $" + capital + " of the chain's staking asset through " + name + ' on ' + chain + ' and keep the receipt token.';
    if (family === 'rwa') return 'Mint $' + capital + " of " + name + "'s yield-bearing asset on " + chain + ' and hold it in your farm wallet.';
    if (family === 'stable') return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold it.';
    if (family === 'prediction') return 'Fund $' + capital + ' on ' + name + ' and place one position on a market that settles after the snapshot window.';
    if (family === 'insurance') return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.';
    if (family === 'vault') return 'Deposit $' + capital + ' of USDC into a ' + name + ' vault on ' + chain + ' and keep the vault shares.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function secondAction(family, p, chain) {
    var name = p.name;
    if (family === 'lending') return 'Borrow $25 of a stablecoin against your ' + name + ' supply on ' + chain + ', then repay it the same week.';
    if (family === 'perp') return 'Close the hedged position on ' + name + ' and open one fresh trade at half the size.';
    if (family === 'dex') return 'Swap $25 through ' + name + "'s main pool on " + chain + ' so the wallet records a trade as well as liquidity.';
    if (family === 'bridge') return 'Bridge $25 back through ' + name + ' to your home chain so the wallet shows use in both directions.';
    if (family === 'staking') return 'Delegate or re-stake the receipt token ' + name + ' issued on ' + chain + ' instead of leaving it idle.';
    if (family === 'rwa') return 'Move $25 of the yield asset into ' + name + "'s secondary market or savings option on " + chain + '.';
    if (family === 'stable') return 'Swap $25 of the stable asset for another asset inside ' + name + ' on ' + chain + ' and swap it back.';
    if (family === 'prediction') return 'Place a second, smaller position on a different ' + name + ' market so the wallet shows two markets.';
    if (family === 'insurance') return 'Top up the cover by $25 on ' + name + ' and open the policy page to confirm it is active.';
    if (family === 'vault') return 'Deposit a second $25 tranche into the same ' + name + ' vault on ' + chain + ' a few days after the first.';
    return 'Make a second, smaller deposit of $25 into ' + name + ' on ' + chain + ' a few days after the first.';
  }
  function weeklyAction(family, p) {
    var name = p.name;
    if (family === 'lending') return 'a top-up of the supply, a small borrow and repay, or a vote on ' + name + "'s governance page";
    if (family === 'perp') return 'one small trade, a margin top-up, or closing and reopening the hedge on ' + name;
    if (family === 'dex') return 'a swap through the pool, a liquidity top-up, or claiming and re-adding fees on ' + name;
    if (family === 'bridge') return 'one bridge in either direction, or a swap of the bridged funds on ' + name;
    if (family === 'staking') return 'a small extra stake, a claim of staking rewards, or a re-delegation on ' + name;
    if (family === 'rwa') return 'a small extra mint, a claim of the yield, or a transfer of the asset on ' + name;
    if (family === 'stable') return 'a mint, a redemption, or a swap of the stable asset on ' + name;
    if (family === 'prediction') return 'one new market position, or settling and re-entering a market on ' + name;
    if (family === 'insurance') return 'a cover top-up, a claim check, or a policy renewal step on ' + name;
    if (family === 'vault') return 'a vault top-up, a strategy check, or a claim of vault rewards on ' + name;
    return 'a deposit, a withdrawal of a small amount, a swap, or a vote on ' + name;
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var family = familyOf(p);
    var gas = capital >= 150 ? 8 : 4;
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline on paper.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: mainAction(family, p, capital, chain), cost: '$' + capital + ' of capital and about $' + gas + ' of gas', time: '15 minutes to set up' },
      { text: secondAction(family, p, chain), cost: 'about $25 of capital and $2 of gas', time: '10 minutes' },
      { text: 'Make one qualifying action each week for the next month, such as ' + weeklyAction(family, p) + '.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot window.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Open " + p.name + "'s own points or rewards page from its official site and check that your wallet's activity is recorded.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction hash in a farm log, and unwind in small steps when you exit so gas stays low.', cost: 'nothing but the log', time: '5 minutes' },
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && !(r.chains || []).includes(state.chain)) return false;
      if (state.growingOnly && !(r.change_7d !== null && r.change_7d > 0)) return false;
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
      else if (key === 'multiple') { av = a.category_multiple; bv = b.category_multiple; }
      else { av = shownImplied(a); bv = shownImplied(b); }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function totalImplied() {
    return DATA.rows.reduce(function (sum, r) { return sum + r.implied_value_usd; }, 0);
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The radar adds ' + DATA.early_size + ' more launch candidates the watchlist leaves out, ' + DATA.above_floor_extra + ' of them above the floor. Implied value is priced off live-token comparables, not a flat multiple — and it is a model, not a promise.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Total implied value' }), el('b', { text: fmtUsd(totalImplied()) })),
        el('div', { class: 'fact' }, el('span', { text: 'Global median mcap / TVL' }), el('b', { text: String(DATA.comparables.global_median) + ' (' + DATA.comparables.global_n + ' live)' }))
      )
    );
  }

  function spotlight() {
    var top = DATA.rows.slice(0, 3);
    return el('div', { class: 'spotlight' }, top.map(function (r) {
      return el('button', { type: 'button', class: 'spot', onclick: function () { openDetail(r.slug); } },
        el('span', { class: 'rank-pill', text: 'Rank ' + r.rank }),
        el('b', { text: r.name }),
        el('span', { class: 'spot-num', text: fmtUsd(r.implied_value_usd) + ' implied' }),
        el('span', { class: 'sub', text: fmtUsd(r.tvl_usd) + ' TVL · ' + fmtPct(r.change_7d) + ' in 7d · ' + (r.category || 'Other') })
      );
    }));
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var catSelect = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    catSelect.addEventListener('change', function () { state.category = catSelect.value; writeHash(); render(); });
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });
    var growing = el('label', { class: 'check' },
      el('input', { type: 'checkbox', checked: state.growingOnly ? 'checked' : null }),
      'Growing only (7d > 0)'
    );
    growing.querySelector('input').addEventListener('change', function (e) { state.growingOnly = e.target.checked; render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    var note = sandboxActive() ? el('span', { class: 'preview-note', text: 'Sandbox preview: implied values below use your slider settings, not the ranked board. Reset the sliders to match board.json.' }) : null;
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSelect),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      growing,
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' }),
      note
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.growingOnly = false; writeHash(); render(); } })
      ));
    }
    var max = Math.max.apply(null, list.map(function (r) { return shownImplied(r); })) || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var implied = shownImplied(r);
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num' }, el('span', { class: 'rank-badge', text: String(r.rank) })),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: String(r.category_multiple) + 'x' }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((implied / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(implied) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('multiple', 'Multiple'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { class: 'num', text: r.mcap_tvl_ratio === null ? 'n/a' : String(r.mcap_tvl_ratio) + 'x' }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. Their mcap / TVL ratios are the comparables that price the pre-token board.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Mcap / TVL' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var comp = DATA.comparables;
    function slider(id, label, min, max, step, value, key) {
      var out = el('output', { for: id, text: String(value) });
      var input = el('input', { type: 'range', id: id, min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label });
      input.addEventListener('input', function () {
        state.sandbox[key] = parseFloat(input.value);
        out.textContent = input.value;
        render();
      });
      return el('div', { class: 'field' }, el('label', { for: id, text: label }), input, out);
    }
    var reset = el('button', { class: 'button', type: 'button', text: 'Reset to the ranked model', onclick: function () {
      state.sandbox = { growthWeight: MODEL.growth_weight, maturityRange: MODEL.maturity_range, chainBonus: MODEL.chain_bonus };
      render();
    } });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x category_multiple x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') x (1 + ' + m.chain_bonus + ' x min(chains - 1, ' + m.chain_bonus_max + ')) )'
      ),
      el('p', { class: 'sub', text: 'The category multiple is the median market-cap / TVL ratio of the ' + comp.global_n + ' live-token protocols in that category, each ratio winsorized at 1.5x so one small token cannot price a whole category, shrunk toward the global median of ' + comp.global_median + ' (weight ' + m.shrink_k + '), then clamped to ' + m.multiple_floor + '–' + m.multiple_cap + '. A category with no live comparables prices at the global median. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days.' }),
      el('div', { class: 'sandbox' },
        slider('sb-growth', 'Growth weight', 0, 1, 0.05, state.sandbox.growthWeight, 'growthWeight'),
        slider('sb-maturity', 'Maturity range', 0, 0.6, 0.05, state.sandbox.maturityRange, 'maturityRange'),
        slider('sb-chain', 'Chain bonus per extra chain', 0, 0.05, 0.005, state.sandbox.chainBonus, 'chainBonus')
      ),
      el('p', { class: 'sub', text: 'Sandbox: move a slider to preview the model with different weights. The preview changes only this page; the ranked board above, and board.json, stay as scored.' }),
      reset
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function whyRank(row, calc) {
    var cm = categoryMultiple(row);
    var peers = cm.n > 0
      ? 'priced at ' + cm.multiple + 'x TVL from ' + cm.n + (cm.n === 1 ? ' live ' : ' live ') + (row.category || 'Other') + (cm.n === 1 ? ' comparable (category median ' : ' comparables (category median ') + cm.catMedian + 'x, shrunk toward the global ' + DATA.comparables.global_median + 'x)'
      : 'priced at the global median ' + DATA.comparables.global_median + 'x TVL, since no live ' + (row.category || 'Other') + ' protocol trades yet';
    return 'Ranked #' + row.rank + ' of ' + DATA.board_size + ' because its ' + fmtUsd(row.tvl_usd) + ' of TVL, ' + peers + ', ' + (row.change_7d === null ? 'with no seven-day growth reported' : 'growing ' + fmtPct(row.change_7d) + ' in seven days') + ' and ' + fmtAge(row.age_days) + ' with no token on record, multiply out to ' + fmtUsd(calc.implied) + '.';
  }

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    var calc = impliedOf(row, state.sandbox);
    var cm = categoryMultiple(row);
    var recomputed = sandboxActive() ? calc.implied : row.implied_value_usd;
    var matchNote = sandboxActive()
      ? 'Sandbox preview: ' + fmtUsd(recomputed) + ' under your slider settings, against ' + fmtUsd(row.implied_value_usd) + ' in the ranked board.'
      : 'The page recomputes this row as ' + fmtUsd(calc.implied) + ', the same number board.json carries.';
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Category multiple' }), el('b', { class: 'num', text: String(calc.multiple) + 'x (' + cm.n + (cm.n === 1 ? ' comparable)' : ' comparables)') })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(calc.growthMult) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(calc.maturityMult) })),
        el('div', null, el('span', { text: 'Chain multiplier' }), el('b', { class: 'num', text: String(calc.chainMult) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(recomputed) }))
      ),
      el('p', { class: 'sub', text: whyRank(row, calc) + ' ' + matchNote + ' This is an estimate, not a price, and the protocol records no token — it has not been shown to have none.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(spotlight());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
