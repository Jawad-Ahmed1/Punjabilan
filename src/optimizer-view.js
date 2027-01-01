/**
 * PunjabiLang Phase 5 views: turns the result of runOptimizer() into HTML for
 * the Loop Optimization tabs.
 */
(function (root, factory) {
  root.PunjabiOptimizerView = factory(root.PunjabiICGView.ui);
})(typeof self !== 'undefined' ? self : this, function (ui) {
  'use strict';

  const { esc, banner, card, note, table, codeLines, beforeAfter, list } = ui;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const byGraph = (opt, render) => opt.graphs.map(g => card(esc(g.title), render(g))).join('');

  function renderLeaders(opt) {
    return banner('LEADERS', `${plural(opt.leaders.length, 'leader')} in ${opt.originalTac.length} instructions, so there will be ${plural(opt.blocks.length, 'basic block')}.`) +
      card('Rules', list([
        'Rule 1: the first instruction is a leader.',
        'Rule 2: the target of a jump is a leader.',
        'Rule 3: the instruction right after a jump is a leader.'
      ])) +
      card('Leaders', table(['Leader', 'Instruction', 'Rule', 'Why'], opt.leaders.map(l => [
        l.index, l.text.slice(l.text.indexOf(': ') + 2), l.reasons.map(r => r.rule).join(', '), l.reasons.map(r => r.text).join('; ')
      ]))) +
      card('Three address code with leaders marked', codeLines(opt.originalTac, new Set(opt.leaders.map(l => l.index))));
  }

  function renderBlocks(opt) {
    return note('A basic block starts at a leader and ends just before the next leader. Control enters only at its top and leaves only at its bottom.') +
      `<div class="icg-columns">${opt.blocks.map(b => card(`${b.name} (${b.start === b.end ? b.start : `${b.start} to ${b.end}`})`, codeLines(b.instructions))).join('')}</div>`;
  }

  function renderFlowGraph(opt) {
    return note('Each node is a basic block. An arrow shows which block can run next. Orange arrows go back to an earlier block and make a cycle.') +
      byGraph(opt, g => graphSvg(g, true) +
        (g.edges.length ? table(['From', 'To', 'When'], g.edges.map(e => [e.from, e.to, e.label ? `condition is ${e.label}` : 'always'])) : ''));
  }

  function renderControlFlow(opt) {
    const n = opt.cycleCount;
    return banner(n ? 'CYCLE FOUND' : 'NO CYCLE', n
      ? `The flow graph has <strong>${plural(n, 'cycle')}</strong>.`
      : 'The flow graph has 0 cycles, so this program has no loop to optimize.') +
      note('Block <strong>d dominates n</strong> when every path from the start to n goes through d. An edge n → d is a <strong>back edge</strong> when d dominates n. Every back edge makes one cycle, so the number of back edges is the number of cycles. <strong>agla</strong> can add one more back edge to a loop.') +
      byGraph(opt, g =>
        `<p class="icg-note icg-inset"><strong>${g.cycles.length ? `Cycle: yes, ${g.cycles.length}` : 'Cycle: no'}</strong></p>` +
        (g.cycles.length ? table(['Cycle', 'Back edge', 'Starts at', 'Blocks in the cycle', 'Loop in the program'],
          g.cycles.map((c, i) => [i + 1, `${c.from} → ${c.header}`, c.header, c.blocks.join(', '), `${c.word}, line ${c.line}`])) : '') +
        graphSvg(g, false) +
        table(['Block', 'Dominated by'], g.dominators.map(d => [d.block, d.dominators.join(', ')])) +
        (g.unreachable.length ? `<p class="icg-note icg-inset">Never reached: ${g.unreachable.join(', ')}.</p>` : ''));
  }

  function renderOptimized(opt) {
    if (opt.loopCount === 0) {
      return banner('NO LOOPS', 'This program has no loop, so loop optimization leaves the code as it is.') + card('Optimized code', codeLines(opt.optimizedTac));
    }
    const { moved } = opt.codeMotion;
    const { unrolled, explanations, factor } = opt.unrolling;
    const nothing = moved.length === 0 && unrolled.length === 0;
    return banner(nothing ? 'NO CHANGE' : 'OPTIMIZED', nothing
      ? 'No loop here can be improved safely, so the code stays the same.'
      : `${plural(moved.length, 'calculation')} moved out of a loop and ${plural(unrolled.length, 'loop')} unrolled.`) +
      beforeAfter(opt.originalTac, opt.optimizedTac, 'Optimized code') +
      card('Step 1: code motion', moved.length
        ? table(['Line', 'Moved before the loop', 'Loop'], moved.map(m => [m.line, m.text, `${m.word}, line ${m.loopLine}`]))
        : list(['Every calculation in the loops depends on a value that changes, so nothing can move.'])) +
      card(`Step 2: loop unrolling (factor ${factor})`, list(explanations)) +
      (unrolled.length ? note('Unrolled code is longer, but it tests the loop condition fewer times, so it does less work when it runs.') : '');
  }

  // Blocks in one column. Arrows to the next block go straight down, other
  // forward arrows use lanes on the right and back edges use lanes on the left.
  function graphSvg(graph, showCode) {
    const lineHeight = 17, laneWidth = 20, gap = 38;
    const inCycle = new Set(graph.cycles.flatMap(c => c.blocks));
    const text = (b) => b.instructions.map(ins => ins.text);
    const longest = Math.max(...graph.blocks.flatMap(text).map(t => t.length));
    const width = showCode ? Math.max(140, longest * 7.3 + 24) : 84;

    let y = 16;
    const boxes = graph.blocks.map((b) => {
      const height = showCode ? 32 + b.instructions.length * lineHeight : 36;
      const box = { block: b, top: y, bottom: y + height };
      y += height + gap;
      return box;
    });
    const indexOf = (name) => graph.blocks.findIndex(b => b.name === name);
    const edges = graph.edges.map(e => ({ ...e, a: indexOf(e.from), b: indexOf(e.to) }));
    const bent = edges.filter(e => e.b !== e.a + 1);

    // Shorter arrows take the inner lanes; arrows that overlap never share one.
    const lanes = { left: [], right: [] };
    for (const e of [...bent].sort((p, q) => Math.abs(p.a - p.b) - Math.abs(q.a - q.b))) {
      const side = lanes[e.isBack ? 'left' : 'right'];
      const low = Math.min(e.a, e.b), high = Math.max(e.a, e.b);
      e.lane = side.findIndex(taken => taken.every(([l, h]) => high < l || low > h));
      if (e.lane < 0) e.lane = side.push([]) - 1;
      side[e.lane].push([low, high]);
    }
    const margin = (side) => 46 + lanes[side].length * laneWidth;
    const left = margin('left'), right = left + width, total = right + margin('right');
    const middle = left + width / 2;

    const arrowHead = (x, yTip, dx, dy, colour) => {
      const points = dy ? `${x},${yTip} ${x - 5},${yTip - 9} ${x + 5},${yTip - 9}` : `${x},${yTip} ${x - dx * 9},${yTip - 5} ${x - dx * 9},${yTip + 5}`;
      return `<polygon points="${points}" fill="${colour}"/>`;
    };
    const label = (x, yText, value, anchor) => (value ? `<text x="${x}" y="${yText}" text-anchor="${anchor}" font-size="11" fill="var(--ink-soft)">${value}</text>` : '');

    const arrows = edges.map(e => {
      const from = boxes[e.a], to = boxes[e.b];
      const colour = e.isBack ? 'var(--brand-orange)' : 'var(--ink-muted)';
      const style = `fill="none" stroke="${colour}" stroke-width="${e.isBack ? 2.2 : 1.5}"`;
      if (e.b === e.a + 1) {
        return `<path d="M${middle} ${from.bottom} V${to.top - 6}" ${style}/>` + arrowHead(middle, to.top, 0, 1, colour) + label(middle + 8, from.bottom + 17, e.label, 'start');
      }
      const side = e.isBack ? -1 : 1;
      const edgeX = e.isBack ? left : right;
      const laneX = edgeX + side * (38 + e.lane * laneWidth);
      const yFrom = from.bottom - 9, yTo = to.top + 11;
      return `<path d="M${edgeX} ${yFrom} H${laneX} V${yTo} H${edgeX + side * 6}" ${style}/>` + arrowHead(edgeX, yTo, -side, 0, colour) +
        label(edgeX + side * 5, yFrom + 13, e.label, e.isBack ? 'end' : 'start');
    }).join('');

    const shapes = boxes.map(({ block, top, bottom }) => {
      const highlighted = inCycle.has(block.name);
      const lines = showCode ? text(block).map((t, i) => `<text x="${left + 12}" y="${top + 38 + i * lineHeight}" font-size="12" fill="var(--ink)" xml:space="preserve">${esc(t)}</text>`).join('') : '';
      return `<rect x="${left}" y="${top}" width="${width}" height="${bottom - top}" rx="4" fill="var(--bg-base)" stroke="${highlighted ? 'var(--brand-orange)' : 'var(--brand-blue)'}" stroke-width="1.8"/>` +
        `<text x="${showCode ? left + 12 : middle}" y="${top + (showCode ? 19 : 23)}" text-anchor="${showCode ? 'start' : 'middle'}" font-size="13" font-weight="700" fill="var(--brand-blue)">${block.name}</text>${lines}`;
    }).join('');
    const height = y - gap + 16;
    return `<div class="icg-dag"><svg width="${total}" height="${height}" viewBox="0 0 ${total} ${height}" xmlns="http://www.w3.org/2000/svg" style="font-family: var(--font-mono)">${arrows}${shapes}</svg></div>`;
  }

  return {
    // Keyed by the tab name in the IDE page (opttab-pane-<name>).
    renderers: { leaders: renderLeaders, blocks: renderBlocks, pfg: renderFlowGraph, cfa: renderControlFlow, optimized: renderOptimized }
  };
});
