/**
 * PunjabiLang Phase 4 views: turns the result of runICG() into HTML for the
 * eight Intermediate Code tabs. Uses the IDE's existing table/card styles.
 */
(function (root, factory) {
  root.PunjabiICGView = factory(root.PunjabiViz);
})(typeof self !== 'undefined' ? self : this, function (viz) {
  'use strict';

  const esc = (v) => viz.escapeHtml(String(v));
  const NONE = '—';

  const banner = (tag, text) => `<div class="status-banner"><span class="severity-tag">${esc(tag)}</span><span>${text}</span></div>`;
  const card = (title, body) => `<div class="sub-card icg-card"><div class="sub-card-header">${title}</div>${body}</div>`;
  const note = (text) => `<p class="icg-note">${text}</p>`;

  function table(headers, rows) {
    const head = headers.map(h => `<th>${esc(h)}</th>`).join('');
    const body = rows.map(r => `<tr>${r.map(c => `<td class="mono-cell">${esc(c)}</td>`).join('')}</tr>`).join('');
    return `<div class="icg-table"><table class="data-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  // `text` is "104: t0 = a + b"; the address and trailing comment are dimmed.
  function codeLines(instructions, className) {
    const lines = instructions.map(ins => {
      const split = ins.text.indexOf(': ');
      const code = ins.text.slice(split + 2);
      const isLabel = ins.op === 'func_begin' || ins.op === 'func_end' || ins.op === 'halt';
      return `<div class="icg-line${ins.isJump ? ' icg-jump' : ''}${isLabel ? ' icg-label' : ''}"><span class="icg-addr">${esc(ins.index)}</span><span>${esc(code)}</span></div>`;
    }).join('');
    return `<div class="icg-code ${className || ''}">${lines}</div>`;
  }

  function beforeAfter(before, after, afterTitle) {
    return `<div class="icg-columns">${card(`Before (${before.length} instructions)`, codeLines(before))}${card(`${esc(afterTitle)} (${after.length} instructions)`, codeLines(after))}</div>`;
  }

  const list = (items) => `<ul class="icg-list">${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`;
  const addrList = (addrs) => (addrs.length ? `{ ${addrs.join(', ')} }` : '{ }');

  function renderTAC(icg) {
    const temps = icg.temporaries.map(t => `${t.name}: ${t.type}`);
    return banner('TAC', `${icg.tac.length} instructions, ${icg.temporaries.length} temporaries. The optimized version has ${icg.finalTac.length}.`) +
      card('Three Address Code', codeLines(icg.tac)) +
      (temps.length ? card('Temporaries', `<div class="icg-chips">${temps.map(t => `<span>${esc(t)}</span>`).join('')}</div>`) : '');
  }

  function renderQuadruples(icg) {
    return note('Each instruction has four fields. For jumps, <strong>result</strong> is the target address.') +
      card('Quadruples', table(['#', 'op', 'arg1', 'arg2', 'result'], icg.quadruples.map(q => [q.index, q.op, q.arg1, q.arg2, q.result])));
  }

  function renderTriples(icg) {
    return note('There is no result field: <strong>(n)</strong> means "the result of triple n". A conditional jump and an array store need two triples each.') +
      card('Triples', table(['#', 'op', 'arg1', 'arg2', 'TAC'], icg.triples.map(t => [`(${t.index})`, t.op, t.arg1, t.arg2, t.instrAddr])));
  }

  function renderIndirectTriples(icg) {
    const { pointerTable, triples } = icg.indirectTriples;
    return note('The statement list points to the triples. An optimizer can reorder the list without changing any triple. Jumps use statement numbers, written <strong>[n]</strong>.') +
      `<div class="icg-columns">${card('Statement list (pointers)', table(['Statement', 'Triple'], pointerTable.map(p => [`[${p.pointerIndex}]`, p.statementRef])))}` +
      `${card('Triples', table(['#', 'op', 'arg1', 'arg2'], triples.map(t => [`(${t.index})`, t.op, t.arg1, t.arg2])))}</div>`;
  }

  function renderBackpatching(icg) {
    const b = icg.backpatching;
    if (b.backpatchOps.length === 0) {
      return banner('NOT NEEDED', 'This program has no conditions, loops or jumps, so there is nothing to backpatch.') + renderArrays(b.arrays);
    }
    return note('Jumps are first generated with an empty target <strong>_</strong>. Their addresses are kept in lists, and each list is filled in when its target becomes known.') +
      `<div class="icg-columns">${card('Generated, targets unknown', codeLines(b.originalIncomplete))}${card('After backpatching', codeLines(b.finalPatched))}</div>` +
      card('backpatch(list, target) calls, in order', table(['#', 'List', 'Target', 'Why'], b.backpatchOps.map((op, i) => [i + 1, addrList(op.list), op.target, op.reason]))) +
      card('Condition lists', table(['Line', 'Condition', 'truelist', 'falselist'], b.conditionLists.map(c => [c.line, c.expr, addrList(c.truelist), addrList(c.falselist)]))) +
      (b.loops.length ? card('Loop backpatching', table(['Line', 'Loop', 'Condition at', 'Body at', 'Back-edge', 'breaklist (roko)', 'continuelist (agla)', 'Exit at'],
        b.loops.map(l => [l.line, l.word, l.headerAddr, l.bodyAddr, addrList(l.backEdge), addrList(l.breaklist), addrList(l.continuelist), l.exitAddr]))) : '') +
      renderArrays(b.arrays);
  }

  function renderArrays(arrays) {
    if (arrays.length === 0) return '';
    return card('Array addressing (offset = index × width)', table(['Line', 'Action', 'Array', 'Element type', 'Width', 'Index', 'Offset at', 'Access at'],
      arrays.map(a => [a.line, a.kind, a.array, a.elemType, `${a.width} B`, a.indexExpr, a.offsetInstr === null ? NONE : a.offsetInstr, a.accessInstr])));
  }

  // Leaves at the bottom, each operator one level above its highest operand.
  function renderDagSvg(block) {
    const level = new Map();
    for (const n of block.nodes) level.set(n.id, n.children.length ? 1 + Math.max(...n.children.map(c => level.get(c))) : 0);
    const nodes = block.nodes.filter(n => n.kind === 'operator' || n.attachedVars.length || block.edges.some(e => e.to === n.id));
    const height = Math.max(...nodes.map(n => level.get(n.id)));
    const caption = (n) => n.attachedVars.join(', ');
    const boxWidth = (n) => Math.max(38, n.label.length * 8 + 18);
    const nodeWidth = (n) => boxWidth(n) + caption(n).length * 7 + 14; // caption sits to the right of the box

    const rows = Array.from({ length: height + 1 }, (_, l) => nodes.filter(n => level.get(n.id) === l));
    const rowWidth = (row) => row.reduce((w, n) => w + nodeWidth(n) + 26, 26);
    const width = Math.max(420, ...rows.map(r => rowWidth(r) + 80));
    const pos = new Map();
    rows.forEach((row, l) => {
      const gap = (width - 80 - rowWidth(row)) / (row.length + 1);
      let x = 26 + gap + (l % 2 ? 80 : 0); // zigzag keeps edges from hiding behind nodes
      for (const n of row) {
        const w = nodeWidth(n);
        pos.set(n.id, { x: x + boxWidth(n) / 2, y: 30 + (height - l) * 78, level: l });
        x += w + 26 + gap;
      }
    });

    const lines = block.edges.map(e => {
      const a = pos.get(e.from), b = pos.get(e.to);
      const skipped = a.level - b.level - 1; // edges that skip levels bend around what is between
      const bend = (a.x + b.x) / 2 - skipped * 60;
      return `<path d="M${a.x} ${a.y + 16} Q${bend} ${(a.y + b.y) / 2} ${b.x} ${b.y - 16}" fill="none" stroke="var(--ink-muted)" stroke-width="1.4"/>`;
    }).join('');
    const shapes = nodes.map(n => {
      const p = pos.get(n.id);
      const w = boxWidth(n);
      const stroke = n.reused ? 'var(--brand-orange)' : n.kind === 'operator' ? 'var(--brand-blue)' : 'var(--border)';
      return `<rect x="${p.x - w / 2}" y="${p.y - 16}" width="${w}" height="32" rx="${n.kind === 'operator' ? 16 : 4}" fill="var(--bg-base)" stroke="${stroke}" stroke-width="${n.reused ? 3 : 1.8}"/>` +
        `<text x="${p.x}" y="${p.y + 5}" text-anchor="middle" font-size="13" font-weight="700" fill="var(--ink)">${esc(n.label)}</text>` +
        `<text x="${p.x + w / 2 + 6}" y="${p.y + 4}" font-size="11" fill="var(--ink-soft)" stroke="var(--bg-base)" stroke-width="4" paint-order="stroke">${esc(caption(n))}</text>`;
    }).join('');
    const h = 30 + height * 78 + 30;
    return `<div class="icg-dag"><svg width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" xmlns="http://www.w3.org/2000/svg" style="font-family: var(--font-mono)">${lines}${shapes}</svg></div>`;
  }

  function renderDAG(icg) {
    const d = icg.dag;
    if (d.blocks.length === 0) return banner('NO DAG', 'This program has no calculations to draw.');
    const found = d.commonSubexpressions;
    return banner('DAG', found.length
      ? `${found.length} repeated calculation(s) found. ${d.originalCount} instructions became ${d.optimizedCount}.`
      : 'No calculation is repeated inside a basic block, so the code stays the same.') +
      note('One DAG per basic block. Names under a node hold its value at the end of the block; <strong>x₀</strong> is the value x had at the start. A thick orange node was reused.') +
      (found.length ? card('Common subexpressions removed', table(['Line', 'Repeated calculation', 'Value taken from'], found.map(c => [c.line, c.expr, c.reused]))) : '') +
      d.blocks.map(b => card(`Basic block starting at ${b.startUid}`, renderDagSvg(b))).join('') +
      beforeAfter(icg.tac, d.optimizedTac, 'After CSE');
  }

  function renderLoops(icg) {
    const motion = icg.loopOptimization, unroll = icg.loopUnrolling;
    if (motion.loopCount === 0) return banner('NO LOOPS', 'This program has no loop to optimize.');
    return card('Loop-invariant code motion', list(motion.explanations)) +
      (motion.hoistedCount ? beforeAfter(icg.tac, motion.optimizedTac, 'After code motion') : '') +
      card(`Loop unrolling (factor ${unroll.factor})`, list(unroll.explanations)) +
      (unroll.applicable ? beforeAfter(icg.tac, unroll.unrolledTac, 'After unrolling') : '');
  }

  function renderOptimized(icg) {
    const m = icg.metrics;
    const changes = icg.constantFolding.changes;
    return banner('OPTIMIZED', `${m.finalCount < m.originalCount ? `${m.originalCount} instructions became ${m.finalCount}.` : icg.loopOptimization.hoistedCount ? `Still ${m.finalCount} instructions, but fewer run inside loops.` : `Nothing to remove: still ${m.finalCount} instructions.`} Order: constant folding, loop-invariant code motion, common subexpressions, unused temporaries.`) +
      beforeAfter(icg.tac, icg.finalTac, 'Optimized code') +
      (changes.length ? card('Constant folding and propagation', table(['Line', 'Before', 'After'], changes.map(c => [c.line, c.before, c.after]))) : '') +
      card('Instruction count by optimization', table(['Version', 'Instructions'], [
        ['Original', m.originalCount], ['Constant folding only', m.foldedCount], ['Common subexpressions only', m.dagOptimizedCount],
        ['Code motion only', m.loopOptimizedCount], ['Unrolling only (longer, but fewer tests)', m.unrolledCount], ['All combined, without unrolling', m.finalCount]
      ]));
  }

  return {
    renderers: [renderTAC, renderQuadruples, renderTriples, renderIndirectTriples, renderBackpatching, renderDAG, renderLoops, renderOptimized]
  };
});
