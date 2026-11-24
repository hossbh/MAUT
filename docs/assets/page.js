/* MAUT page: the three editors, the Monte Carlo results and the sensitivity charts. The maths is in maut.js. */
(function () {
  'use strict';
  var K = window.K, M = window.MAUT, $ = K.$, $$ = K.$$, esc = K.esc;
  var COL = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)'];
  var MAXO = 6, MAXC = 8;
  var model = load(), R = null, N = 1000, seed = 42, cur = 0, selInit = false;

  /* ---------------------------------------------------------------- state */
  function load() {
    var q = /[?&]m=([^&#]+)/.exec(location.search);
    if (q) { try { var m = JSON.parse(decodeURIComponent(escape(atob(q[1].replace(/-/g, '+').replace(/_/g, '/'))))); if (valid(m)) return m; } catch (e) { /* fall back to the notebook's case */ } }
    return M.clone(M.DEFAULT);
  }
  function valid(m) {
    return !!m && Array.isArray(m.options) && Array.isArray(m.criteria) && m.options.length >= 2 && m.options.length <= MAXO &&
      m.criteria.length >= 1 && m.criteria.length <= MAXC &&
      m.options.every(function (o) { return o && typeof o.name === 'string'; }) &&
      m.criteria.every(function (c) { return c && typeof c.name === 'string' && Array.isArray(c.ce) && c.ce.length === 5 && !!M.FNS[c.fn] && Array.isArray(c.vals) && c.vals.length === m.options.length; });
  }
  function encode(m) { return btoa(unescape(encodeURIComponent(JSON.stringify(m)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function say(t) { var s = $('#status'); s.textContent = t; clearTimeout(say.t); say.t = setTimeout(function () { s.textContent = ''; }, 4000); }
  function num(v) { var x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : NaN; }
  function unit(c) { return c.unit ? ' ' + c.unit : ''; }
  function fx(v) { return K.trim(v); }
  function argmax(a) { var b = 0; for (var i = 1; i < a.length; i++) if (a[i] > a[b]) b = i; return b; }
  function xIcon() { return '<svg aria-hidden="true"><use href="#i-x"/></svg>'; }

  /* ---------------------------------------------------------------- step 1: options and consequences */
  function renderCons() {
    var o = model.options, c = model.criteria;
    $('#optList').innerHTML = o.map(function (op, k) {
      return '<div class="optrow"><span class="sw" style="--c:' + COL[k] + '"></span>' +
        '<input class="in oname" data-k="' + k + '" value="' + esc(op.name) + '" aria-label="Name of option ' + (k + 1) + '" maxlength="40">' +
        '<input class="in desc odesc" data-k="' + k + '" value="' + esc(op.desc || '') + '" aria-label="What option ' + (k + 1) + ' means" placeholder="What this option means" maxlength="140">' +
        '<button class="icon-btn xs" type="button" data-delo="' + k + '" title="Remove this option" aria-label="Remove ' + esc(op.name) + '"' + (o.length <= 2 ? ' disabled' : '') + '>' + xIcon() + '</button></div>';
    }).join('');
    var h = '<thead><tr><th scope="col">Criterion</th>' + o.map(function (op, k) { return '<th scope="col"><span class="sw" style="--c:' + COL[k] + '"></span><span class="oh" data-k="' + k + '">' + esc(op.name) + '</span></th>'; }).join('') + '</tr></thead><tbody>';
    c.forEach(function (cr, j) {
      h += '<tr><th scope="row"><input class="in cname" data-j="' + j + '" value="' + esc(cr.name) + '" aria-label="Name of criterion ' + (j + 1) + '" maxlength="40">' +
        '<div class="crow2"><input class="in cunit" data-j="' + j + '" value="' + esc(cr.unit || '') + '" placeholder="unit" aria-label="Unit of criterion ' + (j + 1) + '" maxlength="30">' +
        '<label class="check"><input type="checkbox" class="cunc" data-j="' + j + '"' + (cr.unc ? ' checked' : '') + '>Uncertain</label>' +
        '<button class="icon-btn xs" type="button" data-delc="' + j + '" title="Remove this criterion" aria-label="Remove ' + esc(cr.name) + '"' + (c.length <= 1 ? ' disabled' : '') + '>' + xIcon() + '</button></div></th>';
      o.forEach(function (op, k) {
        var v = cr.vals[k];
        if (cr.unc) {
          var t = Array.isArray(v) ? v : [v, v, v];
          h += '<td><div class="trio">' + ['minimum', 'most likely', 'maximum'].map(function (lab, p) {
            return '<input class="in num v" data-j="' + j + '" data-k="' + k + '" data-p="' + p + '" value="' + t[p] + '" inputmode="decimal" title="' + lab + '" aria-label="' + esc(cr.name) + ', ' + esc(op.name) + ', ' + lab + '">';
          }).join('') + '</div></td>';
        } else {
          h += '<td><input class="in num v" data-j="' + j + '" data-k="' + k + '" value="' + M.mode(v) + '" inputmode="decimal" aria-label="' + esc(cr.name) + ', ' + esc(op.name) + '"></td>';
        }
      });
      h += '</tr>';
    });
    $('#consTable').innerHTML = h + '</tbody>';
    $('#bAddO').disabled = o.length >= MAXO;
    $('#bAddC').disabled = c.length >= MAXC;
  }
  $('#t-cons').addEventListener('input', function (e) {
    var t = e.target, j = +t.dataset.j, k = +t.dataset.k;
    if (t.classList.contains('oname')) { model.options[k].name = t.value; var oh = $('.oh[data-k="' + k + '"]'); if (oh) oh.textContent = t.value; relabel(); later(); }
    else if (t.classList.contains('odesc')) model.options[k].desc = t.value;
    else if (t.classList.contains('cname')) { model.criteria[j].name = t.value; relabel(); later(); }
    else if (t.classList.contains('cunit')) { model.criteria[j].unit = t.value; later(); }
    else if (t.classList.contains('v')) {
      var x = num(t.value), cr = model.criteria[j];
      t.classList.toggle('bad', !isFinite(x));
      if (cr.unc) { var a = Array.isArray(cr.vals[k]) ? cr.vals[k].slice() : [cr.vals[k], cr.vals[k], cr.vals[k]]; a[+t.dataset.p] = x; cr.vals[k] = a; }
      else cr.vals[k] = x;
      later();
    }
  });
  $('#t-cons').addEventListener('change', function (e) {
    var t = e.target;
    if (!t.classList.contains('cunc')) return;
    var cr = model.criteria[+t.dataset.j];
    cr.unc = t.checked;
    cr.vals = cr.vals.map(function (v) { return t.checked ? (Array.isArray(v) ? v : [v, v, v]) : M.mode(v); });
    renderCons(); compute();
  });
  $('#t-cons').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.delo !== undefined) {
      var k = +b.dataset.delo; model.options.splice(k, 1); model.criteria.forEach(function (c) { c.vals.splice(k, 1); }); rebuild(); say('Option removed.');
    } else if (b.dataset.delc !== undefined) {
      model.criteria.splice(+b.dataset.delc, 1); cur = Math.min(cur, model.criteria.length - 1); rebuild(); say('Criterion removed.');
    } else if (b.id === 'bAddO') {
      model.options.push({ name: 'Option ' + (model.options.length + 1), desc: '' });
      model.criteria.forEach(function (c) { c.vals.push(c.unc ? [c.ce[1], c.ce[2], c.ce[3]] : c.ce[2]); });
      rebuild(); say('Option added: set its consequences in the new column.');
    } else if (b.id === 'bAddC') {
      model.criteria.push({ name: 'New criterion', unit: '', unc: false, fn: 'lin', ce: [0, 50, 75, 87.5, 100], rate: 50, vals: model.options.map(function () { return 50; }) });
      cur = model.criteria.length - 1; rebuild(); say('Criterion added: name it, then set its utility curve and weight.');
    }
  });

  /* ---------------------------------------------------------------- step 2: utility functions */
  function renderUtil() {
    var c = model.criteria; if (cur >= c.length) cur = 0;
    $('#utilPick').innerHTML = c.map(function (cr, j) { return '<button type="button" data-j="' + j + '" aria-pressed="' + (j === cur) + '">' + esc(cr.name || 'Criterion ' + (j + 1)) + '</button>'; }).join('');
    var cr = c[cur];
    $$('#fnSeg button').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.fn === cr.fn ? 'true' : 'false'); });
    $('#ceTable').innerHTML = '<thead><tr><th>Utility</th><th>Value' + esc(cr.unit ? ' (' + cr.unit + ')' : '') + '</th></tr></thead><tbody>' +
      M.U.map(function (u, i) { return '<tr><td class="num">' + u + '</td><td><input class="in num ce" data-i="' + i + '" value="' + cr.ce[i] + '" inputmode="decimal" aria-label="Value at utility ' + u + '"></td></tr>'; }).join('') + '</tbody>';
    drawUtil();
  }
  function drawUtil() {
    var cr = model.criteria[cur], f = M.fit(cr), eq = $('#eq');
    if (f.err) { eq.innerHTML = '<span style="color:var(--bad)">' + esc(f.err) + '</span>'; $('#utilChart').innerHTML = ''; return; }
    eq.innerHTML = esc(f.eq) + '<small>R² = ' + f.r2.toFixed(4) + '</small>';
    var lo = f.lo, hi = f.hi;
    model.options.forEach(function (o, k) { var t = M.tri(cr.vals[k]); if (isFinite(t[0]) && isFinite(t[2])) { lo = Math.min(lo, t[0]); hi = Math.max(hi, t[2]); } });
    if (cr.fn === 'log' && lo <= 0) lo = f.lo;
    var pts = [], i; for (i = 0; i <= 120; i++) { var x = lo + (hi - lo) * i / 120; pts.push([x, f.f(x)]); }
    var series = [
      { type: 'line', name: 'Fitted utility', color: 'var(--acc)', data: pts },
      { type: 'dots', name: 'Assessed points', color: 'var(--ink-2)', data: cr.ce.map(function (x, i) { return [x, M.U[i]]; }), r: 4.5 }
    ];
    model.options.forEach(function (o, k) { var x = M.mode(cr.vals[k]); if (isFinite(x) && (cr.fn !== 'log' || x > 0)) series.push({ type: 'dots', name: o.name, color: COL[k], data: [[x, f.f(x)]], r: 5.5 }); });
    K.chart($('#utilChart'), {
      height: 290, aria: 'Utility function for ' + cr.name,
      x: { label: cr.name + (cr.unit ? ' (' + cr.unit + ')' : ''), fmt: fx },
      y: { label: 'Utility', fmt: function (v) { return v.toFixed(2); } },
      series: series,
      tip: function (xv, yv, near) {
        var h = '<b>' + esc(fx(xv) + unit(cr)) + '</b><div class="r"><span>Utility</span><span>' + f.f(xv).toFixed(3) + '</span></div>';
        if (near && near.s.type === 'dots') h += '<div class="r"><span><i class="k" style="--c:' + near.s.color + '"></i>' + esc(near.s.name) + '</span><span>' + fx(near.p[0]) + ' → ' + near.p[1].toFixed(3) + '</span></div>';
        return h;
      }
    });
  }
  $('#utilPick').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { cur = +b.dataset.j; renderUtil(); } });
  $('#fnSeg').addEventListener('click', function (e) { var b = e.target.closest('button'); if (!b) return; model.criteria[cur].fn = b.dataset.fn; renderUtil(); compute(); });
  $('#ceTable').addEventListener('input', function (e) {
    var t = e.target; if (!t.classList.contains('ce')) return;
    var x = num(t.value); t.classList.toggle('bad', !isFinite(x));
    model.criteria[cur].ce[+t.dataset.i] = x; drawUtil(); swingTexts(); later();
  });

  /* ---------------------------------------------------------------- step 3: swing weights */
  function swingText(cr) { return 'from ' + fx(cr.ce[0]) + ' to ' + fx(cr.ce[4]) + unit(cr); }
  function swingTexts() { $$('#wtRows .swing').forEach(function (s) { s.textContent = swingText(model.criteria[+s.dataset.j]); }); }
  function renderWts() {
    var w = M.weights(model.criteria);
    $('#wtRows').innerHTML = model.criteria.map(function (cr, j) {
      return '<div class="wt-row"><div class="nm"><b>' + esc(cr.name) + '</b><span class="swing" data-j="' + j + '">' + esc(swingText(cr)) + '</span></div>' +
        '<input type="range" class="rate" min="0" max="100" step="1" value="' + cr.rate + '" data-j="' + j + '" aria-label="Swing rate for ' + esc(cr.name) + '">' +
        '<input class="in num rate-n" type="number" min="0" max="100" step="1" value="' + cr.rate + '" data-j="' + j + '" aria-label="Swing rate for ' + esc(cr.name) + ', as a number">' +
        '<output data-j="' + j + '">' + (w[j] * 100).toFixed(1) + ' %</output></div>';
    }).join('');
    $$('#wtRows input[type="range"]').forEach(K.rangeFill);
    drawWts();
  }
  function drawWts() {
    var w = M.weights(model.criteria);
    $$('#wtRows output').forEach(function (o) { o.textContent = (w[+o.dataset.j] * 100).toFixed(1) + ' %'; });
    K.hbars($('#wtChart'), {
      items: model.criteria.map(function (c, j) { return { label: c.name, value: w[j], color: 'var(--acc)' }; }),
      min: 0, max: Math.max(0.5, Math.max.apply(null, w)), aria: 'Weight of each criterion',
      fmt: function (v) { return (v * 100).toFixed(1) + ' %'; }
    });
  }
  $('#wtRows').addEventListener('input', function (e) {
    var t = e.target, j = +t.dataset.j; if (isNaN(j)) return;
    var v = num(t.value); if (!isFinite(v)) return; v = K.clamp(v, 0, 100);
    model.criteria[j].rate = v;
    var range = $('#wtRows .rate[data-j="' + j + '"]'), box = $('#wtRows .rate-n[data-j="' + j + '"]');
    if (t === range) box.value = v; else range.value = v;
    K.rangeFill(range); drawWts(); later();
  });

  /* ---------------------------------------------------------------- results */
  function compute() {
    var errs = M.check(model);
    $('#errs').innerHTML = errs.slice(0, 4).map(function (e) { return '<div class="note warn">' + esc(e.msg) + '</div>'; }).join('') + (errs.length > 4 ? '<div class="note warn">…and ' + (errs.length - 4) + ' more.</div>' : '');
    drawUtil();
    if (errs.length) return; // keep the last good results until the model is valid again
    R = M.run(model, N, seed);
    renderResults();
  }
  var later = K.debounce(compute, 160);
  function rebuild() { renderCons(); renderUtil(); renderWts(); fillSelects(); compute(); }

  function rankItems() {
    return R.opts.slice().sort(function (a, b) { return b.mean - a.mean; }).map(function (o) {
      return { label: o.name, sub: 'first in ' + Math.round(o.pBest * 100) + ' %', value: o.mean, lo: o.p5, hi: o.p95, color: COL[o.k], o: o };
    });
  }
  function rankTip(it) {
    var o = it.o;
    return '<b>' + esc(o.name) + '</b><div class="r"><span>Expected utility</span><span>' + o.mean.toFixed(3) + '</span></div>' +
      '<div class="r"><span>5th–95th percentile</span><span>' + o.p5.toFixed(3) + '–' + o.p95.toFixed(3) + '</span></div>' +
      '<div class="r"><span>Ranks first in</span><span>' + K.pct(o.pBest, 1) + '</span></div>';
  }
  function renderResults() {
    var items = rankItems(), lo = Math.min(0, Math.min.apply(null, R.opts.map(function (o) { return o.p5; }))), hi = Math.max(1, Math.max.apply(null, R.opts.map(function (o) { return o.p95; })));
    var spec = function () { return { items: items, min: lo, max: hi, fmt: function (v) { return v.toFixed(3); }, tip: rankTip, aria: 'Expected total utility of each option, best first' }; };
    K.hbars($('#heroRank'), spec()); K.hbars($('#sideRank'), spec());
    var best = items[0], second = items[1];
    $('#heroNote').innerHTML = '<b>' + esc(best.label) + '</b> ranks first in ' + K.pct(best.o.pBest, 0) + ' of ' + N.toLocaleString('en-US') + ' simulated futures' +
      (second ? ', ahead of ' + esc(second.label) + ' by ' + (best.value - second.value).toFixed(3) + '.' : '.');

    $('#rankTable').innerHTML = '<thead><tr><th>#</th><th>Option</th><th class="n">Expected</th><th class="n">Std dev</th><th class="n">5–95 %</th><th class="n">Ranks first</th></tr></thead><tbody>' +
      items.map(function (it, i) { var o = it.o; return '<tr><td class="num">' + (i + 1) + '</td><td><span class="sw" style="--c:' + COL[o.k] + '"></span>' + esc(o.name) + '</td><td class="n">' + o.mean.toFixed(3) + '</td><td class="n">' + o.sd.toFixed(3) + '</td><td class="n">' + o.p5.toFixed(2) + '–' + o.p95.toFixed(2) + '</td><td class="n">' + K.pct(o.pBest, 1) + '</td></tr>'; }).join('') + '</tbody>';

    var cmax = 1e-9;
    R.opts.forEach(function (o) { o.eu.forEach(function (u, j) { cmax = Math.max(cmax, R.w[j] * u); }); });
    $('#contribTable').innerHTML = '<thead><tr><th>Option</th>' + model.criteria.map(function (c, j) { return '<th class="n" title="Weight ' + R.w[j].toFixed(3) + '">' + esc(c.name) + '<br><span style="letter-spacing:0">w ' + R.w[j].toFixed(2) + '</span></th>'; }).join('') + '<th class="n">Total</th></tr></thead><tbody>' +
      R.opts.map(function (o) {
        return '<tr><td><span class="sw" style="--c:' + COL[o.k] + '"></span>' + esc(o.name) + '</td>' + o.eu.map(function (u, j) { var v = R.w[j] * u; return '<td class="n">' + v.toFixed(3) + '<span class="cbar" style="width:' + Math.max(0, v / cmax * 100).toFixed(1) + '%"></span></td>'; }).join('') + '<td class="n"><b>' + o.mean.toFixed(3) + '</b></td></tr>';
      }).join('') + '</tbody>';

    var gmin = Math.min.apply(null, R.opts.map(function (o) { return o.min; })), gmax = Math.max.apply(null, R.opts.map(function (o) { return o.max; }));
    if (!(gmax > gmin)) { gmin -= 0.05; gmax += 0.05; }
    var bins = R.opts.map(function (o) { return K.hist(Array.prototype.slice.call(o.totals), gmin, gmax, 32); });
    var ymax = Math.max.apply(null, bins.map(function (b) { return Math.max.apply(null, b.map(function (x) { return x[2]; })); }));
    $('#dists').innerHTML = R.opts.map(function (o, k) { return '<div class="mini"><h4><b><span class="sw" style="--c:' + COL[k] + '"></span>' + esc(o.name) + '</b><span>mean ' + o.mean.toFixed(3) + '</span></h4><div class="dist" data-k="' + k + '"></div></div>'; }).join('');
    $$('#dists .dist').forEach(function (el) {
      var k = +el.dataset.k, o = R.opts[k];
      K.chart(el, {
        height: 150, legend: false, aria: 'Distribution of the total utility of ' + o.name,
        x: { min: gmin, max: gmax, fmt: function (v) { return v.toFixed(2); } },
        y: { min: 0, max: ymax * 1.05, fmt: K.compact },
        series: [{ type: 'bins', name: o.name, color: COL[k], data: bins[k] }, { type: 'vline', x: o.mean, color: 'var(--ink)', width: 1.5 }],
        tip: function (xv) { var b = bins[k].find(function (q) { return xv >= q[0] && xv < q[1]; }); return b ? '<b>' + b[0].toFixed(3) + '–' + b[1].toFixed(3) + '</b><div class="r"><span>Futures</span><span>' + b[2].toLocaleString('en-US') + '</span></div><div class="r"><span>Share</span><span>' + K.pct(b[2] / R.n, 1) + '</span></div>' : null; }
      });
    });
    drawSensA(); drawSensB();
  }

  /* ---------------------------------------------------------------- sensitivity */
  function fillSelects() {
    var so = $('#sOpt'), sc = $('#sCrit'), wc = $('#wCrit');
    var a = selInit ? +so.value : model.options.length - 1, b = selInit ? +sc.value : 0, c = selInit ? +wc.value : 0;
    so.innerHTML = model.options.map(function (o, k) { return '<option value="' + k + '">' + esc(o.name) + '</option>'; }).join('');
    var cs = model.criteria.map(function (cr, j) { return '<option value="' + j + '">' + esc(cr.name) + '</option>'; }).join('');
    sc.innerHTML = cs; wc.innerHTML = cs;
    so.value = String(Math.min(a, model.options.length - 1)); sc.value = String(Math.min(b, model.criteria.length - 1)); wc.value = String(Math.min(c, model.criteria.length - 1));
    selInit = true;
  }
  function relabel() {
    $$('#sOpt option').forEach(function (op, k) { if (model.options[k]) op.textContent = model.options[k].name; });
    ['#sCrit', '#wCrit'].forEach(function (s) { $$(s + ' option').forEach(function (op, j) { if (model.criteria[j]) op.textContent = model.criteria[j].name; }); });
    $$('#utilPick button').forEach(function (b, j) { if (model.criteria[j]) b.textContent = model.criteria[j].name || 'Criterion ' + (j + 1); });
    $$('#wtRows .nm b').forEach(function (b, j) { if (model.criteria[j]) b.textContent = model.criteria[j].name; });
  }
  function crossings(xs, ys, target) {
    var out = [];
    for (var i = 1; i < xs.length; i++) { var a = ys[i - 1] - target, b = ys[i] - target; if (a === 0 || a * b < 0) out.push(xs[i - 1] + (xs[i] - xs[i - 1]) * (a / (a - b || 1))); }
    return out;
  }
  function drawSensA() {
    if (!R) return;
    var k = +$('#sOpt').value, j = +$('#sCrit').value, cr = model.criteria[j], f = R.fits[j], o = R.opts[k];
    if (!cr || !o || f.err) return;
    var t = M.tri(cr.vals[k]), lo = Math.min(f.lo, t[0]), hi = Math.max(f.hi, t[2]);
    if (cr.fn === 'log' && lo <= 0) lo = f.lo;
    var xs = [], i; for (i = 0; i <= 200; i++) xs.push(lo + (hi - lo) * i / 200);
    var ys = xs.map(function (x) { return M.euAt(R, k, j, x); });
    var series = [{ type: 'line', name: o.name + ', varied', color: COL[k], data: xs.map(function (x, i) { return [x, ys[i]]; }), width: 2.5 }];
    R.opts.forEach(function (q, m) { if (m !== k) series.push({ type: 'hline', y: q.mean, color: COL[m], name: q.name, dash: '6 4', width: 1.5 }); });
    var now = M.mode(cr.vals[k]);
    series.push({ type: 'vline', x: now, color: 'var(--ink-3)', dash: '2 3', width: 1, label: 'now' });
    K.chart($('#sensA'), {
      height: 290, aria: 'Expected utility of ' + o.name + ' as ' + cr.name + ' varies, against the other options',
      x: { label: cr.name + (cr.unit ? ' (' + cr.unit + ')' : ''), fmt: fx }, y: { label: 'Expected utility', fmt: function (v) { return v.toFixed(2); } },
      series: series,
      tip: function (xv) {
        var h = '<b>' + esc(fx(xv) + unit(cr)) + '</b><div class="r"><span><i class="k" style="--c:' + COL[k] + '"></i>' + esc(o.name) + '</span><span>' + M.euAt(R, k, j, xv).toFixed(3) + '</span></div>';
        R.opts.forEach(function (q, m) { if (m !== k) h += '<div class="r"><span><i class="k" style="--c:' + COL[m] + '"></i>' + esc(q.name) + '</span><span>' + q.mean.toFixed(3) + '</span></div>'; });
        return h;
      }
    });
    // the sentence: what it takes for this option to rank first, or to lose first place
    var others = R.opts.filter(function (q) { return q.k !== k; }), rival = others.reduce(function (a, b) { return b.mean > a.mean ? b : a; });
    var cx = crossings(xs, ys, rival.mean), up = ys[ys.length - 1] > ys[0], isBest = argmax(R.opts.map(function (q) { return q.mean; })) === k;
    var s;
    if (isBest) {
      s = cx.length ? '<b>' + esc(o.name) + '</b> ranks first. It would fall behind <b>' + esc(rival.name) + '</b> if its ' + esc(cr.name.toLowerCase()) + ' went ' + (up ? 'below ' : 'above ') + '<b>' + fx(cx[0]) + unit(cr) + '</b> (now ' + fx(now) + ').'
        : '<b>' + esc(o.name) + '</b> ranks first and stays ahead of <b>' + esc(rival.name) + '</b> across this whole range of ' + esc(cr.name.toLowerCase()) + '.';
    } else {
      s = cx.length ? 'To overtake <b>' + esc(rival.name) + '</b>, <b>' + esc(o.name) + '</b> needs its ' + esc(cr.name.toLowerCase()) + ' ' + (up ? 'above ' : 'below ') + '<b>' + fx(cx[0]) + unit(cr) + '</b> (now ' + fx(now) + ').'
        : 'Across this range, ' + esc(cr.name.toLowerCase()) + ' alone cannot lift <b>' + esc(o.name) + '</b> past <b>' + esc(rival.name) + '</b>.';
    }
    $('#sayA').innerHTML = s;
  }
  function drawSensB() {
    if (!R) return;
    var j = +$('#wCrit').value, cr = model.criteria[j]; if (!cr) return;
    var ws = [], i; for (i = 0; i <= 200; i++) ws.push(i / 200);
    var curves = R.opts.map(function (o, k) { return ws.map(function (v) { return M.euWeight(R, k, j, v); }); });
    var series = curves.map(function (cv, k) { return { type: 'line', name: R.opts[k].name, color: COL[k], data: ws.map(function (v, i) { return [v, cv[i]]; }) }; });
    series.push({ type: 'vline', x: R.w[j], color: 'var(--ink-3)', dash: '2 3', width: 1, label: 'now' });
    K.chart($('#sensB'), {
      height: 290, aria: 'Expected utility of each option as the weight of ' + cr.name + ' varies',
      x: { min: 0, max: 1, label: 'Weight of ' + cr.name, fmt: function (v) { return Math.round(v * 100) + ' %'; }, tfmt: function (v) { return (v * 100).toFixed(1) + ' %'; } },
      y: { label: 'Expected utility', fmt: function (v) { return v.toFixed(2); }, tfmt: function (v) { return v.toFixed(3); } },
      series: series
    });
    var sw = M.switches(ws, curves), w = R.w[j], before = null, after = null;
    sw.forEach(function (s) { if (s.at <= w) before = s; else if (!after) after = s; });
    var bestNow = argmax(R.opts.map(function (o) { return o.mean; })), nm = function (k) { return '<b>' + esc(R.opts[k].name) + '</b>'; }, p = function (v) { return Math.round(v * 100) + ' %'; };
    var s = nm(bestNow) + ' stays best while the weight of ' + esc(cr.name.toLowerCase()) + ' is ' + (before || after ? 'between <b>' + p(before ? before.at : 0) + '</b> and <b>' + p(after ? after.at : 1) + '</b>' : 'anywhere from 0 to 100 %') + ' (now ' + p(w) + ').';
    if (after) s += ' Above ' + p(after.at) + ', ' + nm(after.to) + ' takes over.';
    if (before) s += ' Below ' + p(before.at) + ', ' + nm(before.from) + ' wins.';
    $('#sayB').innerHTML = s;
  }
  ['#sOpt', '#sCrit'].forEach(function (s) { $(s).addEventListener('change', drawSensA); });
  $('#wCrit').addEventListener('change', drawSensB);

  /* ---------------------------------------------------------------- run settings and toolbar */
  function setN(n) { N = n; $$('#nSeg button').forEach(function (b) { b.setAttribute('aria-pressed', +b.dataset.n === n ? 'true' : 'false'); }); }
  $('#nSeg').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { setN(+b.dataset.n); compute(); } });
  $('#seed').addEventListener('input', function () { var s = parseInt($('#seed').value, 10); if (s > 0) { seed = s; later(); } });
  $('#bSeed').addEventListener('click', function () { seed = 1 + Math.floor(Math.random() * 99998); $('#seed').value = seed; compute(); });
  $('#bReset').addEventListener('click', function () {
    model = M.clone(M.DEFAULT); cur = 0; seed = 42; $('#seed').value = 42; setN(1000); selInit = false;
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
    rebuild(); say('Back to the notebook’s case.');
  });
  $('#bLink').addEventListener('click', function () {
    var url = location.origin + location.pathname + '?m=' + encode(model) + location.hash;
    history.replaceState(null, '', url);
    var done = function () { say('Link copied. It opens this model as it is now.'); }, fail = function () { say('The address bar now holds a link to this model: copy it from there.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, fail); else fail();
  });
  $('#bExport').addEventListener('click', function () {
    var a = document.createElement('a'), blob = new Blob([JSON.stringify(model, null, 2)], { type: 'application/json' });
    a.href = URL.createObjectURL(blob); a.download = 'maut-model.json'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    say('Model saved as maut-model.json.');
  });
  $('#fImport').addEventListener('change', function () {
    var file = this.files && this.files[0]; if (!file) return;
    var rd = new FileReader(), inp = this;
    rd.onload = function () {
      try { var m = JSON.parse(rd.result); if (!valid(m)) throw new Error('bad'); model = m; cur = 0; selInit = false; rebuild(); say('Model imported.'); }
      catch (e) { say('That file is not a model saved from this page.'); }
      inp.value = '';
    };
    rd.readAsText(file);
  });

  setN(N);
  rebuild();
})();
