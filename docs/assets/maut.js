/* MAUT engine: utility fitting by the certainty-equivalent method, swing weights, Monte Carlo over triangular
   consequences, and sensitivity. No page code here, so it can be tested on its own. Needs kit.js (window.K). */
(function () {
  'use strict';
  var K = window.K, M = (window.MAUT = {});

  // the utility levels of the certainty-equivalent assessments, as in the notebook
  M.U = [0, 0.5, 0.75, 0.875, 1];
  M.FNS = {
    log: { name: 'Logarithmic', feat: function (x) { return [Math.log(x), 1]; }, eq: function (c) { return 'u(x) = ' + n4(c[0]) + ' ln x ' + sg(c[1]); } },
    quad: { name: 'Quadratic', feat: function (x) { return [x * x, x, 1]; }, eq: function (c) { return 'u(x) = ' + n4(c[0]) + ' x² ' + sg(c[1]) + ' x ' + sg(c[2]); } },
    lin: { name: 'Linear', feat: function (x) { return [x, 1]; }, eq: function (c) { return 'u(x) = ' + n4(c[0]) + ' x ' + sg(c[1]); } }
  };
  function n4(v) { var a = Math.abs(v), s = a !== 0 && a < 0.001 ? (a < 1e-6 ? v.toExponential(3) : String(+v.toPrecision(3))) : a >= 1e5 ? v.toExponential(3) : String(+v.toFixed(4)); return s.replace(/^-/, '−'); }
  function sg(v) { return (v < 0 ? '− ' : '+ ') + n4(Math.abs(v)); }

  // the notebook's case: four strategic options for a manufacturing company, judged on four objectives
  M.DEFAULT = {
    options: [
      { name: 'Option 1', desc: 'Design sustainable products: change materials and manufacturing processes' },
      { name: 'Option 2', desc: 'Balance the board: increase the number of women on the company board' },
      { name: 'Option 3', desc: 'Increase production by 50 %' },
      { name: 'Option 4', desc: 'Invest in R&D to improve product quality' }
    ],
    criteria: [
      { name: 'Profit', unit: 'USD M', unc: false, fn: 'log', ce: [1.5, 2, 2.5, 2.7, 3], rate: 20, vals: [2, 1.5, 3, 2] },
      { name: 'CO₂ emissions reduction', unit: '%', unc: true, fn: 'quad', ce: [-20, 0, 15, 25, 40], rate: 100, vals: [[20, 30, 40], [0, 5, 10], [-20, -10, 0], [10, 20, 30]] },
      { name: 'Gender balance ratio', unit: 'female / male', unc: false, fn: 'log', ce: [0.125, 0.3, 0.5, 0.8, 1], rate: 50, vals: [0.125, 1, 0.125, 0.125] },
      { name: 'Brand image', unit: 'satisfied customers', unc: true, fn: 'log', ce: [50, 100, 150, 180, 200], rate: 75, vals: [[150, 180, 200], [100, 130, 150], [50, 80, 100], [150, 165, 180]] }
    ]
  };
  M.clone = function (m) { return JSON.parse(JSON.stringify(m)); };

  // fit u(x) through the five assessed points by least squares
  M.fit = function (c) {
    var F = M.FNS[c.fn] || M.FNS.lin, xs = c.ce;
    if (xs.some(function (x) { return !isFinite(x); })) return { err: 'Enter a number for every assessed value.' };
    if (c.fn === 'log' && xs.some(function (x) { return x <= 0; })) return { err: 'A logarithmic utility needs every assessed value above zero. Choose quadratic or linear for a criterion that can be zero or negative.' };
    var coef = K.lstsq(xs.map(F.feat), M.U);
    if (!coef || coef.some(function (v) { return !isFinite(v); })) return { err: 'These points cannot be fitted: use five different values.' };
    var f = function (x) { var ft = F.feat(x), s = 0; for (var i = 0; i < ft.length; i++) s += coef[i] * ft[i]; return s; };
    return { f: f, coef: coef, eq: F.eq(coef), r2: K.r2(M.U, xs.map(f)), lo: Math.min.apply(null, xs), hi: Math.max.apply(null, xs) };
  };
  M.weights = function (crit) {
    var s = crit.reduce(function (a, c) { return a + Math.max(0, +c.rate || 0); }, 0);
    return crit.map(function (c) { return s > 0 ? Math.max(0, +c.rate || 0) / s : 1 / crit.length; });
  };
  // a consequence as [min, mode, max]
  M.tri = function (v) {
    if (!Array.isArray(v)) return [+v, +v, +v];
    return v.map(Number).slice().sort(function (a, b) { return a - b; });
  };
  M.mode = function (v) { return Array.isArray(v) ? M.tri(v)[1] : +v; };
  // checks the model before running: returns a list of problems
  M.check = function (m) {
    var out = [];
    m.criteria.forEach(function (c, j) {
      var fit = M.fit(c);
      if (fit.err) out.push({ j: j, msg: c.name + ': ' + fit.err });
      m.options.forEach(function (o, k) {
        var t = M.tri(c.vals[k]);
        if (t.some(function (x) { return !isFinite(x); })) out.push({ j: j, k: k, msg: c.name + ', ' + o.name + ': enter a number.' });
        else if (c.fn === 'log' && t[0] <= 0) out.push({ j: j, k: k, msg: c.name + ', ' + o.name + ': a logarithmic utility needs a value above zero.' });
      });
    });
    return out;
  };

  // Monte Carlo: each option's total utility, sum of w_j u_j(x_j), with the uncertain consequences drawn from
  // triangular distributions; also each option's expected utility per criterion and its chance of scoring highest
  M.run = function (m, n, seed) {
    var r = K.rng(seed), fits = m.criteria.map(M.fit), w = M.weights(m.criteria), nk = m.options.length, nj = m.criteria.length;
    var tris = m.criteria.map(function (c) { return m.options.map(function (o, k) { return M.tri(c.vals[k]); }); });
    var totals = [], comp = [], k, i, j;
    for (k = 0; k < nk; k++) { totals.push(new Float64Array(n)); comp.push(new Array(nj).fill(0)); }
    for (k = 0; k < nk; k++) {
      for (i = 0; i < n; i++) {
        var tot = 0;
        for (j = 0; j < nj; j++) {
          var t = tris[j][k], x = m.criteria[j].unc ? K.tri(r, t[0], t[1], t[2]) : t[1], u = fits[j].f(x);
          comp[k][j] += u; tot += w[j] * u;
        }
        totals[k][i] = tot;
      }
    }
    var wins = new Array(nk).fill(0);
    for (i = 0; i < n; i++) { var b = 0; for (k = 1; k < nk; k++) if (totals[k][i] > totals[b][i]) b = k; wins[b]++; }
    var res = m.options.map(function (o, k) {
      var a = Array.prototype.slice.call(totals[k]).sort(function (p, q) { return p - q; }), mean = K.mean(a);
      return { k: k, name: o.name, mean: mean, sd: Math.sqrt(K.variance(a)), p5: K.quantile(a, 0.05), p95: K.quantile(a, 0.95), min: a[0], max: a[a.length - 1], pBest: wins[k] / n, eu: comp[k].map(function (s) { return s / n; }), totals: totals[k] };
    });
    return { opts: res, w: w, fits: fits, n: n, seed: seed };
  };

  // expected utility of option k when criterion j is fixed at x
  M.euAt = function (R, k, j, x) {
    var o = R.opts[k], s = 0;
    for (var q = 0; q < R.w.length; q++) s += R.w[q] * (q === j ? R.fits[j].f(x) : o.eu[q]);
    return s;
  };
  // expected utility of option k when criterion j has weight v and the others keep their proportions
  M.euWeight = function (R, k, j, v) {
    var o = R.opts[k], rest = 1 - R.w[j], s = v * o.eu[j];
    for (var q = 0; q < R.w.length; q++) if (q !== j) s += (rest > 0 ? R.w[q] / rest * (1 - v) : (1 - v) / (R.w.length - 1)) * o.eu[q];
    return s;
  };
  // where the best option changes along a sweep: [{ at, from, to }]
  M.switches = function (xs, curves) {
    var out = [], best = function (i) { var b = 0; for (var k = 1; k < curves.length; k++) if (curves[k][i] > curves[b][i]) b = k; return b; };
    var prev = best(0);
    for (var i = 1; i < xs.length; i++) { var cur = best(i); if (cur !== prev) { out.push({ at: (xs[i - 1] + xs[i]) / 2, from: prev, to: cur }); prev = cur; } }
    return out;
  };
})();
