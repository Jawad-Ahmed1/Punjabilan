/**
 * PunjabiLang Compiler Visualizations
 * Renders Finite Automata (Lexical & LR DFA), Hierarchical Parse Trees / ASTs,
 * and Directed Acyclic Graphs (DAG) with zoom/pan/scroll support.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PunjabiViz = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function wrapZoomableSvg(svgMarkup, title, subtitle) {
    return `
      <div class="viz-viewport" data-zoom="1">
        <div class="viz-toolbar">
          <div class="viz-title-group">
            <span class="viz-title">${escapeHtml(title || 'Diagram')}</span>
            ${subtitle ? `<span class="viz-subtitle">${escapeHtml(subtitle)}</span>` : ''}
          </div>
          <div class="viz-controls">
            <button type="button" class="viz-btn" data-viz-action="zoom-out" title="Zoom Out">−</button>
            <span class="viz-zoom-label">100%</span>
            <button type="button" class="viz-btn" data-viz-action="zoom-in" title="Zoom In">+</button>
            <button type="button" class="viz-btn" data-viz-action="zoom-reset" title="Reset Zoom">Reset</button>
          </div>
        </div>
        <div class="viz-scroll-canvas">
          <div class="viz-zoom-inner">${svgMarkup}</div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 1. Lexical Linewise Finite Automaton (Proper Circles, Double Circles, Start Arrow)
  // =========================================================================
  function renderLinewiseDFA(lineText, lineTokens) {
    if (!lineText || !lineText.trim()) {
      return `<div class="empty-state"><div class="empty-state-tag">Blank</div><div class="empty-state-text">Selected line is empty.</div></div>`;
    }
    if (!lineTokens || lineTokens.length === 0) {
      return `<div class="empty-state"><div class="empty-state-tag">Comment</div><div class="empty-state-text">Line contains only whitespace or a comment.</div></div>`;
    }

    const r = 26;
    const stepX = 148;
    const startX = 76;
    const cy = 110;
    const totalW = Math.max(660, startX + lineTokens.length * stepX + 90);
    const totalH = 225;

    let svg = `<svg width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" xmlns="http://www.w3.org/2000/svg" class="compiler-svg">`;
    svg += `<defs>
      <marker id="dfa-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent-primary, #2563eb)"/>
      </marker>
    </defs>`;

    svg += `<text x="20" y="26" font-size="12" font-weight="600" fill="var(--ink)">Line: ${escapeHtml(lineText.trim())}</text>`;

    // Initial state incoming arrow -> q0
    svg += `<line x1="16" y1="${cy}" x2="${startX - r - 4}" y2="${cy}" stroke="var(--accent-primary, #2563eb)" stroke-width="2" marker-end="url(#dfa-arr)"/>`;
    svg += `<text x="20" y="${cy - 10}" font-size="10" font-weight="600" fill="var(--accent-primary, #2563eb)">start</text>`;

    // Initial state q0
    svg += `<circle cx="${startX}" cy="${cy}" r="${r}" fill="var(--bg-base)" stroke="var(--accent-primary, #2563eb)" stroke-width="2.2"/>`;
    svg += `<text x="${startX}" y="${cy + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)">q0</text>`;

    lineTokens.forEach((tok, idx) => {
      const prevX = startX + idx * stepX;
      const curX = startX + (idx + 1) * stepX;
      const x1 = prevX + r;
      const x2 = curX - r - 4;
      const midX = (x1 + x2) / 2;

      svg += `<line x1="${x1}" y1="${cy}" x2="${x2}" y2="${cy}" stroke="var(--ink-soft)" stroke-width="1.8" marker-end="url(#dfa-arr)"/>`;
      svg += `<rect x="${midX - 36}" y="${cy - 24}" width="72" height="18" rx="4" fill="var(--bg-elevated)" stroke="var(--border)"/>`;
      svg += `<text x="${midX}" y="${cy - 11}" text-anchor="middle" font-size="10.5" font-weight="600" fill="var(--ink)">${escapeHtml(tok.lexeme.slice(0, 10))}</text>`;

      // Accepting state (double circle)
      const isLast = idx === lineTokens.length - 1;
      const strokeCol = isLast ? 'var(--accent-success, #059669)' : 'var(--ink)';
      svg += `<circle cx="${curX}" cy="${cy}" r="${r}" fill="var(--bg-base)" stroke="${strokeCol}" stroke-width="2"/>`;
      svg += `<circle cx="${curX}" cy="${cy}" r="${r - 5}" fill="none" stroke="${strokeCol}" stroke-width="1.4"/>`;
      svg += `<text x="${curX}" y="${cy + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="var(--ink)">q${idx + 1}</text>`;
      svg += `<text x="${curX}" y="${cy + r + 18}" text-anchor="middle" font-size="10" font-weight="600" fill="var(--ink-muted)">${escapeHtml(tok.type)}</text>`;
    });

    svg += `</svg>`;
    return wrapZoomableSvg(svg, 'Lexical Finite Automaton (DFA)', `${lineTokens.length + 1} states • Double circles indicate accepting token states`);
  }

  // =========================================================================
  // 2. LR Automaton DFA Visualization (State Circles, Accepting Double Circles, Initial Arrow)
  // =========================================================================
  function renderLRDFASvg(grammar, lrData) {
    const { states, transitions } = lrData.automaton;
    const cols = Math.min(6, Math.max(3, Math.ceil(Math.sqrt(states.length))));
    const cellW = 190;
    const cellH = 150;
    const padX = 80;
    const padY = 70;
    const r = 24;
    const rows = Math.ceil(states.length / cols);
    const totalW = Math.max(720, cols * cellW + padX * 2);
    const totalH = Math.max(320, rows * cellH + padY * 2);

    function pos(idx) {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      return {
        x: padX + col * cellW + cellW / 2,
        y: padY + row * cellH + cellH / 2
      };
    }

    let svg = `<svg width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" xmlns="http://www.w3.org/2000/svg" class="compiler-svg">`;
    svg += `<defs>
      <marker id="lr-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ink-muted)"/>
      </marker>
    </defs>`;

    // Transitions (curved slightly to avoid overlapping straight lines)
    transitions.forEach((tr, tIdx) => {
      const p1 = pos(tr.from);
      const p2 = pos(tr.to);
      if (tr.from === tr.to) {
        // Self-loop
        svg += `<path d="M ${p1.x - 10} ${p1.y - r} C ${p1.x - 24} ${p1.y - r - 38}, ${p1.x + 24} ${p1.y - r - 38}, ${p1.x + 10} ${p1.y - r - 2}" fill="none" stroke="var(--ink-muted)" stroke-width="1.3" marker-end="url(#lr-arr)"/>`;
        svg += `<text x="${p1.x}" y="${p1.y - r - 32}" text-anchor="middle" font-size="9.5" font-weight="600" fill="var(--accent-primary, #2563eb)">${escapeHtml(tr.sym)}</text>`;
        return;
      }
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ux = dx / dist;
      const uy = dy / dist;
      const sx = p1.x + ux * (r + 2);
      const sy = p1.y + uy * (r + 2);
      const ex = p2.x - ux * (r + 6);
      const ey = p2.y - uy * (r + 6);

      // Perpendicular curve offset
      const bend = (tIdx % 2 === 0 ? 1 : -1) * 14;
      const mx = (sx + ex) / 2 - uy * bend;
      const my = (sy + ey) / 2 + ux * bend;

      svg += `<path d="M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}" fill="none" stroke="var(--border-strong, #94a3b8)" stroke-width="1.3" marker-end="url(#lr-arr)"/>`;
      svg += `<rect x="${mx - 15}" y="${my - 8}" width="30" height="15" rx="3" fill="var(--bg-base)" stroke="var(--border)"/>`;
      svg += `<text x="${mx}" y="${my + 3}" text-anchor="middle" font-size="9.5" font-weight="600" fill="var(--ink)">${escapeHtml(tr.sym)}</text>`;
    });

    // Initial arrow to I0
    const p0 = pos(0);
    svg += `<line x1="${p0.x - r - 38}" y1="${p0.y}" x2="${p0.x - r - 5}" y2="${p0.y}" stroke="var(--accent-primary, #2563eb)" stroke-width="2" marker-end="url(#lr-arr)"/>`;
    svg += `<text x="${p0.x - r - 42}" y="${p0.y - 6}" font-size="10" font-weight="700" fill="var(--accent-primary, #2563eb)">start</text>`;

    // State circles
    states.forEach((items, idx) => {
      const p = pos(idx);
      const isAccept = items.some(it => it.prod === 0 && it.dot === grammar.productions[0].rhs.length);
      const hasReduce = items.some(it => it.dot === grammar.productions[it.prod].rhs.length);
      const strokeCol = isAccept
        ? 'var(--accent-success, #059669)'
        : idx === 0
          ? 'var(--accent-primary, #2563eb)'
          : hasReduce
            ? 'var(--accent-warning, #d97706)'
            : 'var(--ink)';

      svg += `<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="var(--bg-base)" stroke="${strokeCol}" stroke-width="2.2"/>`;
      if (isAccept || hasReduce) {
        svg += `<circle cx="${p.x}" cy="${p.y}" r="${r - 5}" fill="none" stroke="${strokeCol}" stroke-width="1.3"/>`;
      }
      svg += `<text x="${p.x}" y="${p.y + 4}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ink)">I${idx}</text>`;
      svg += `<text x="${p.x}" y="${p.y + r + 14}" text-anchor="middle" font-size="9.5" fill="var(--ink-muted)">${items.length} item${items.length === 1 ? '' : 's'}</text>`;
    });

    svg += `</svg>`;
    return wrapZoomableSvg(svg, 'LR State Automaton (DFA)', `${states.length} states • ${transitions.length} transitions • Double circle = Accepting/Reduce state`);
  }

  // =========================================================================
  // 3. Hierarchical Parse Tree / AST SVG Renderer
  // =========================================================================
  function renderParseTreeSvg(root, treeTitle) {
    if (!root) {
      return `<div class="empty-state"><div class="empty-state-tag">Tree</div><div class="empty-state-text">No tree available.</div></div>`;
    }

    function measure(node) {
      const textW = Math.max(66, String(node.label).length * 7.8 + 22);
      if (!node.children || node.children.length === 0) {
        node._w = textW;
        return node._w;
      }
      let sum = 0;
      node.children.forEach((c, idx) => {
        sum += measure(c) + (idx > 0 ? 18 : 0);
      });
      node._w = Math.max(textW, sum);
      return node._w;
    }

    let maxY = 0;
    function assign(node, xCenter, depth) {
      node._x = xCenter;
      node._y = 40 + depth * 74;
      if (node._y > maxY) maxY = node._y;
      if (!node.children || node.children.length === 0) return;
      let curX = xCenter - node._w / 2;
      node.children.forEach((c) => {
        assign(c, curX + c._w / 2, depth + 1);
        curX += c._w + 18;
      });
    }

    const totalW = Math.max(600, measure(root) + 60);
    assign(root, totalW / 2, 0);
    const totalH = maxY + 60;

    let edges = '';
    let nodes = '';
    function draw(node) {
      const isLeaf = !node.children || node.children.length === 0;
      const bw = Math.max(54, String(node.label).length * 7.4 + 20);
      if (!isLeaf) {
        node.children.forEach((c) => {
          const midY = (node._y + 14 + c._y - 14) / 2;
          edges += `<path d="M ${node._x} ${node._y + 14} C ${node._x} ${midY}, ${c._x} ${midY}, ${c._x} ${c._y - 14}" fill="none" stroke="var(--ink-muted)" stroke-width="1.4"/>`;
          draw(c);
        });
      }
      if (isLeaf) {
        const isEps = node.label === 'ε';
        const fill = isEps ? 'var(--bg-elevated)' : 'var(--accent-primary, #2563eb)';
        const textFill = isEps ? 'var(--ink-muted)' : '#ffffff';
        const stroke = isEps ? 'var(--border-strong)' : 'var(--accent-primary, #2563eb)';
        nodes += `<rect x="${node._x - bw / 2}" y="${node._y - 14}" width="${bw}" height="28" rx="14" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
        nodes += `<text x="${node._x}" y="${node._y + 4}" text-anchor="middle" font-size="11" font-weight="600" fill="${textFill}">${escapeHtml(node.label)}</text>`;
      } else {
        nodes += `<rect x="${node._x - bw / 2}" y="${node._y - 14}" width="${bw}" height="28" rx="6" fill="var(--bg-base)" stroke="var(--ink)" stroke-width="1.5"/>`;
        nodes += `<text x="${node._x}" y="${node._y + 4}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ink)">${escapeHtml(node.label)}</text>`;
      }
    }
    draw(root);

    const svg = `<svg width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" xmlns="http://www.w3.org/2000/svg" class="compiler-svg">${edges}${nodes}</svg>`;
    return wrapZoomableSvg(svg, treeTitle || 'Parse Tree', 'Outlined Rectangles = Non-Terminals • Filled Pills = Terminals');
  }

  // =========================================================================
  // 4. Directed Acyclic Graph (DAG) SVG Renderer
  // =========================================================================
  function renderDAGSvg(dagData) {
    if (!dagData || !dagData.nodes || dagData.nodes.length === 0) {
      return `<div class="empty-state"><div class="empty-state-tag">DAG</div><div class="empty-state-text">No arithmetic expressions found to build a DAG.</div></div>`;
    }

    const { nodes, edges } = dagData;
    const leaves = nodes.filter(n => n.kind === 'operand');
    const ops = nodes.filter(n => n.kind === 'operator');

    // Compute topological depth for operator nodes
    const nodeMap = new Map(nodes.map(n => [n.id, n]));
    const depthMap = new Map();
    leaves.forEach(l => depthMap.set(l.id, 0));

    function getDepth(id) {
      if (depthMap.has(id)) return depthMap.get(id);
      const outEdges = edges.filter(e => e.from === id);
      let maxChild = 0;
      for (const e of outEdges) {
        maxChild = Math.max(maxChild, getDepth(e.to));
      }
      const d = maxChild + 1;
      depthMap.set(id, d);
      return d;
    }
    ops.forEach(o => getDepth(o.id));

    const maxDepth = Math.max(1, ...Array.from(depthMap.values()));
    const byLevel = new Map();
    nodes.forEach((n) => {
      const d = depthMap.get(n.id) || 0;
      if (!byLevel.has(d)) byLevel.set(d, []);
      byLevel.get(d).push(n);
    });

    let maxInRow = 1;
    for (const arr of byLevel.values()) maxInRow = Math.max(maxInRow, arr.length);

    const colW = 140;
    const rowH = 92;
    const totalW = Math.max(620, maxInRow * colW + 80);
    const totalH = Math.max(260, (maxDepth + 1) * rowH + 80);

    const pos = new Map();
    for (let d = 0; d <= maxDepth; d++) {
      const rowNodes = byLevel.get(d) || [];
      const rowWidth = rowNodes.length * colW;
      const startX = (totalW - rowWidth) / 2 + colW / 2;
      // Operators at top, leaves at bottom
      const y = 50 + (maxDepth - d) * rowH;
      rowNodes.forEach((n, idx) => {
        pos.set(n.id, { x: startX + idx * colW, y });
      });
    }

    let svg = `<svg width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" xmlns="http://www.w3.org/2000/svg" class="compiler-svg">`;
    svg += `<defs>
      <marker id="dag-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--ink-muted)"/>
      </marker>
    </defs>`;

    edges.forEach((e, eIdx) => {
      const p1 = pos.get(e.from);
      const p2 = pos.get(e.to);
      if (!p1 || !p2) return;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.hypot(dx, dy) || 1;
      const r = 22;
      const sx = p1.x + (dx / dist) * r;
      const sy = p1.y + (dy / dist) * r;
      const ex = p2.x - (dx / dist) * (r + 5);
      const ey = p2.y - (dy / dist) * (r + 5);
      if (Math.abs(dx) < 8 && Math.abs(dy) > 100) {
        const bend = (e.role === 'left' ? -1 : 1) * 58;
        const cx = (sx + ex) / 2 + bend;
        const cy = (sy + ey) / 2;
        svg += `<path d="M ${sx} ${sy} Q ${cx} ${cy} ${ex} ${ey}" fill="none" stroke="var(--ink-muted)" stroke-width="1.6" marker-end="url(#dag-arr)"/>`;
      } else {
        svg += `<line x1="${sx}" y1="${sy}" x2="${ex}" y2="${ey}" stroke="var(--ink-muted)" stroke-width="1.6" marker-end="url(#dag-arr)"/>`;
      }
    });

    nodes.forEach((n) => {
      const p = pos.get(n.id);
      if (!p) return;
      const isOp = n.kind === 'operator';
      const fill = n.reused
        ? 'var(--accent-success-soft, #dcfce7)'
        : isOp
          ? 'var(--accent-primary-soft, #dbeafe)'
          : 'var(--bg-base)';
      const stroke = n.reused
        ? 'var(--accent-success, #059669)'
        : isOp
          ? 'var(--accent-primary, #2563eb)'
          : 'var(--ink)';

      svg += `<circle cx="${p.x}" cy="${p.y}" r="22" fill="${fill}" stroke="${stroke}" stroke-width="${n.reused ? 2.6 : 1.8}"/>`;
      svg += `<text x="${p.x}" y="${p.y + 4}" text-anchor="middle" font-size="12.5" font-weight="700" fill="var(--ink)">${escapeHtml(n.label)}</text>`;
      const varsLabel = n.attachedVars.join(', ');
      svg += `<text x="${p.x}" y="${p.y + 36}" text-anchor="middle" font-size="10" font-weight="600" fill="${n.reused ? 'var(--accent-success, #059669)' : 'var(--ink-muted)'}">${escapeHtml(varsLabel.slice(0, 20))}</text>`;
    });

    svg += `</svg>`;
    return wrapZoomableSvg(
      svg,
      'Directed Acyclic Graph (DAG)',
      `${nodes.length} nodes • ${dagData.commonSubexpressions.length} common subexpression(s) reused (highlighted in green)`
    );
  }

  return {
    escapeHtml,
    wrapZoomableSvg,
    renderLinewiseDFA,
    renderLRDFASvg,
    renderParseTreeSvg,
    renderDAGSvg
  };
});
