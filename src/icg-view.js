/**
 * PunjabiLang Phase 4 views: turns the result of runICG() into HTML for the
 * Intermediate Code tabs. Uses the IDE's existing table/card styles.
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

  // ---- Tree and postfix forms, one card per expression ----
  function expressionCards(icg, render) {
    const shown = icg.expressions.filter(e => !e.isSimple);
    if (shown.length === 0) return '';
    return shown.map(e => card(`Line ${e.line}: ${esc(e.label)}`, render(e))).join('');
  }
  const noExpressions = () => banner('NO EXPRESSIONS', 'This program only has simple values such as x = 5. Write a calculation or a condition to see it here.');

  function renderSyntaxTrees(icg) {
    const cards = expressionCards(icg, e => treeSvg(e.tree));
    return cards
      ? note('<strong>Tree form 1.</strong> The abstract syntax tree of each expression: operators are inside nodes and operands are leaves. Simple lines such as x = 5 are left out.') + cards
      : noExpressions();
  }

  function renderExpressionDAGs(icg) {
    const cards = expressionCards(icg, e => {
      const { nodes, treeSize } = e.dag;
      const saved = treeSize - nodes.length;
      return `<p class="icg-note icg-inset">${saved ? `The tree has ${treeSize} nodes and the DAG has ${nodes.length}.` : `Nothing repeats, so the DAG has the same ${treeSize} nodes as the tree.`}</p>` +
        expressionSvg(nodes, true) +
        table(['Value no.', 'Node', 'Left', 'Right'], nodes.map(n => [n.number, n.label, n.children.length > 2 ? n.children.join(', ') : n.children[0] || NONE, n.children.length === 2 ? n.children[1] : NONE]));
    });
    return cards
      ? note('<strong>Tree form 2.</strong> The DAG is the minimal form of the syntax tree: an identical part is drawn once and shared. Thick orange nodes are shared, and the small number is the value number.') + cards
      : noExpressions();
  }

  // Shows the operand stack while the postfix tokens are read left to right.
  function postfixTrace(tokens) {
    const stack = [];
    return tokens.map(t => {
      if (t.operands === 0 && !t.isCall) {
        stack.push(t.text);
        return [t.text, `push ${t.text}`, stack.join('   ')];
      }
      const [a, b] = stack.slice(stack.length - t.operands);
      const args = stack.splice(stack.length - t.operands, t.operands);
      const unary = { uminus: `(-${a})`, na: `(na ${a})` };
      const binary = { '[]': `${a}[${b}]`, '=': `${a} = ${b}` };
      stack.push(t.isCall ? `${t.name.slice(5)}(${args.join(', ')})`
        : unary[t.text] || binary[t.text] || `(${a} ${t.text} ${b})`);
      return [t.text, t.operands ? `pop ${t.operands}, push result` : 'push result', stack.join('   ')];
    });
  }

  function renderPostfix(icg) {
    if (icg.expressions.length === 0) return noExpressions();
    return note('<strong>Linear form 1.</strong> Operands come first and the operator follows, so no brackets are needed. <strong>call f/2</strong> means: call f with 2 arguments.') +
      card('Postfix notation', table(['Line', 'Used in', 'Postfix'], icg.expressions.map(e => [e.line, e.label, e.postfix.map(t => t.text).join('  ')]))) +
      expressionCards(icg, e => table(['Read', 'Action', 'Stack (top at right)'], postfixTrace(e.postfix)));
  }

  function treeSvg(root) {
    const nodes = [];
    const number = (t) => {
      const children = t.children.map(number);
      nodes.push({ number: nodes.length + 1, label: t.label, children });
      return nodes.length;
    };
    number(root);
    return expressionSvg(nodes, false);
  }

  // Draws a tree or DAG whose root is the last node. Each node is placed under
  // the first parent that reaches it, below all of its parents.
  function expressionSvg(nodes, showNumbers) {
    const gap = showNumbers ? 34 : 18, rowHeight = 66;
    const at = (n) => nodes[n - 1];
    const layout = new Map();
    for (let n = nodes.length; n >= 1; n--) { // parents have higher numbers than children
      const own = layout.get(n) || { depth: 0 };
      layout.set(n, own);
      at(n).children.forEach(c => layout.set(c, { depth: Math.max(own.depth + 1, (layout.get(c) || own).depth) }));
    }
    const move = (n, dx) => { const p = layout.get(n); p.x += dx; p.below.forEach(c => move(c, dx)); };
    function place(n, left) { // returns the right edge
      const p = layout.get(n);
      const label = at(n).label;
      p.width = Math.max(38, label.length * 8 + 18);
      p.below = [];
      p.x = left + p.width / 2;
      let right = left - gap;
      for (const c of at(n).children) {
        if (layout.get(c).x !== undefined) continue; // shared node, already placed
        right = place(c, right + gap);
        p.below.push(c);
      }
      if (p.below.length === 0) return left + p.width;
      const spare = p.width - (right - left);
      if (spare > 0) p.below.forEach(c => move(c, spare / 2));
      p.x = Math.max(p.x, (layout.get(p.below[0]).x + layout.get(p.below[p.below.length - 1]).x) / 2);
      return Math.max(right, p.x + p.width / 2);
    }
    const width = place(nodes.length, 20) + (showNumbers ? 44 : 20);
    const height = Math.max(...[...layout.values()].map(p => p.depth)) * rowHeight + 60;
    const y = (p) => 30 + p.depth * rowHeight;

    const lines = nodes.flatMap(n => n.children.map((c, i) => {
      const from = layout.get(n.number), to = layout.get(c);
      const twice = n.children.filter(other => other === c).length > 1; // x * x: two edges to one node
      const bend = twice ? (i ? 22 : -22) : 0;
      const y1 = y(from) + 16, y2 = y(to) - 16;
      return `<path d="M ${from.x} ${y1} Q ${(from.x + to.x) / 2 + bend} ${(y1 + y2) / 2} ${to.x} ${y2}" fill="none" stroke="var(--ink-muted)" stroke-width="1.4"/>`;
    })).join('');
    const boxes = nodes.map(n => {
      const p = layout.get(n.number);
      const isOperator = n.children.length > 0 || n.label.startsWith('call ');
      return nodeBox(p.x, y(p), p.width, n.label, isOperator, n.reused) +
        (showNumbers ? `<text x="${p.x + p.width / 2 + 5}" y="${y(p) + 4}" font-size="11" fill="var(--ink-muted)">${n.number}</text>` : '');
    }).join('');
    return `<div class="icg-dag"><svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg" style="font-family: var(--font-mono)">${lines}${boxes}</svg></div>`;
  }

  function nodeBox(x, y, width, label, isOperator, isShared) {
    const stroke = isShared ? 'var(--brand-orange)' : isOperator ? 'var(--brand-blue)' : 'var(--border)';
    return `<rect x="${x - width / 2}" y="${y - 16}" width="${width}" height="32" rx="${isOperator ? 16 : 4}" fill="var(--bg-base)" stroke="${stroke}" stroke-width="${isShared ? 3 : 1.8}"/>` +
      `<text x="${x}" y="${y + 5}" text-anchor="middle" font-size="13" font-weight="700" fill="var(--ink)">${esc(label)}</text>`;
  }

  function renderTAC(icg) {
    const temps = icg.temporaries.map(t => `${t.name}: ${t.type}`);
    return note('<strong>Linear form 2.</strong> At most one operator per instruction. Quadruples, triples and indirect triples are three ways to store this code.') +
      banner('TAC', `${icg.tac.length} instructions, ${icg.temporaries.length} temporaries. The optimized version has ${icg.finalTac.length}.`) +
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
      return nodeBox(p.x, p.y, w, n.label, n.kind === 'operator', n.reused) +
        `<text x="${p.x + w / 2 + 6}" y="${p.y + 4}" font-size="11" fill="var(--ink-soft)" stroke="var(--bg-base)" stroke-width="4" paint-order="stroke">${esc(caption(n))}</text>`;
    }).join('');
    const h = 30 + height * 78 + 30;
    return `<div class="icg-dag"><svg width="${width}" height="${h}" viewBox="0 0 ${width} ${h}" xmlns="http://www.w3.org/2000/svg" style="font-family: var(--font-mono)">${lines}${shapes}</svg></div>`;
  }

  function renderCommonSubexpressions(icg) {
    const d = icg.dag;
    if (d.blocks.length === 0) return banner('NOTHING TO CHECK', 'This program has no calculations.');
    const found = d.commonSubexpressions;
    return banner('CSE', found.length
      ? `${found.length} repeated calculation(s) found. ${d.originalCount} instructions became ${d.optimizedCount}.`
      : 'No calculation is repeated inside a basic block, so the code stays the same.') +
      note('This optimizer joins all statements of a basic block into one DAG, so it also finds repeats between lines. Names under a node hold its value at the end of the block; <strong>x₀</strong> is the value x had at the start. A thick orange node was reused.') +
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
    // Keyed by the tab name in the IDE page (icgtab-pane-<name>).
    renderers: {
      tree: renderSyntaxTrees, dag: renderExpressionDAGs,
      postfix: renderPostfix, tac: renderTAC, quads: renderQuadruples, triples: renderTriples, indirect: renderIndirectTriples,
      backpatch: renderBackpatching,
      cse: renderCommonSubexpressions, loops: renderLoops, optimized: renderOptimized
    }
  };
});
