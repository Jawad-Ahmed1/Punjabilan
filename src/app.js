/**
 * PunjabiLang Compiler IDE – Application Controller
 * Integrates Phase 1 (Lexical), Phase 2 (Syntax), Phase 3 (Semantic),
 * and Phase 4 (ICG & Optimization) with Split-Screen UI and Examples Library.
 */
(function () {
  'use strict';

  const { KEYWORD_DOCS, runPunjabiLexer } = window.PunjabiLexer;
  const {
    EOF, mapTokensForParser, runLL1Parser, runRecursiveDescent,
    runOperatorPrecedence, runLRParser, buildAST, astToVisualTree
  } = window.PunjabiParser;
  const { runSemanticAnalyzer } = window.PunjabiSemantic;
  const { escapeHtml, renderLinewiseDFA, renderLRDFASvg, renderParseTreeSvg } = window.PunjabiViz;
  const { EXAMPLES, SAMPLES } = window.PunjabiExamples;

  const state = {
    lexResult: null,
    synResult: null,
    ast: null,
    semResult: null,
    activePhase: 'lexical',
    statuses: {
      lexical: 'Not Started',
      syntax: 'Not Started',
      semantic: 'Not Started'
    }
  };

  // DOM References
  const editorEl = document.getElementById('code-editor');
  const lineNumbersEl = document.getElementById('line-numbers');
  const cursorPosEl = document.getElementById('cursor-pos');
  const sampleSelectEl = document.getElementById('sample-select');
  const compileAllBtn = document.getElementById('compile-all-btn');
  const runPhaseBtn = document.getElementById('run-phase-btn');
  const clearCodeBtn = document.getElementById('clear-code-btn');
  const openExamplesBtn = document.getElementById('open-examples-btn');
  const themeToggleBtn = document.getElementById('theme-toggle-btn');

  const parserCategoryEl = document.getElementById('parser-category');
  const parserMethodEl = document.getElementById('parser-method');
  const derivationIndicatorEl = document.getElementById('derivation-indicator');
  const dfaLineSelectEl = document.getElementById('dfa-line-select');
  const treeModeSelectEl = document.getElementById('tree-mode-select');

  // Modal Elements
  const examplesModalEl = document.getElementById('examples-modal');
  const closeExamplesBtn = document.getElementById('close-examples-btn');
  const exampleSearchEl = document.getElementById('example-search');
  const exampleCategoryEl = document.getElementById('example-category');
  const examplesGridEl = document.getElementById('examples-grid');

  function updateLineNumbers() {
    const lines = editorEl.value.split(/\r?\n/);
    lineNumbersEl.textContent = lines.map((_, i) => i + 1).join('\n');
    updateCursorPos();
  }

  function updateCursorPos() {
    const pos = editorEl.selectionStart || 0;
    const before = editorEl.value.slice(0, pos).split(/\r?\n/);
    const line = before.length;
    const col = before[before.length - 1].length + 1;
    cursorPosEl.textContent = `Ln ${line}, Col ${col} • ${editorEl.value.split(/\r?\n/).length} lines`;
  }

  editorEl.addEventListener('input', updateLineNumbers);
  editorEl.addEventListener('click', updateCursorPos);
  editorEl.addEventListener('keyup', updateCursorPos);
  editorEl.addEventListener('scroll', () => { lineNumbersEl.scrollTop = editorEl.scrollTop; });

  function setPhaseStatus(phase, status) {
    state.statuses[phase] = status;
    const tabBtn = document.querySelector(`.phase-tab-btn[data-phase="${phase}"]`);
    if (tabBtn) {
      tabBtn.setAttribute('data-status', status);
      tabBtn.setAttribute('title', `Status: ${status}`);
    }
  }

  function switchPhase(phase) {
    state.activePhase = phase;
    document.querySelectorAll('.phase-tab-btn').forEach(btn => {
      const active = btn.getAttribute('data-phase') === phase;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.phase-body').forEach(body => {
      body.classList.toggle('active', body.id === `phase-${phase}`);
    });
    const labels = {
      lexical: '▶ Run Lexer',
      syntax: '▶ Run Parser',
      semantic: '▶ Run Semantic'
    };
    runPhaseBtn.textContent = labels[phase] || '▶ Run Phase';
  }

  document.querySelectorAll('.phase-tab-btn, .phase-pill').forEach(el => {
    el.addEventListener('click', () => {
      const phase = el.getAttribute('data-phase');
      if (phase) switchPhase(phase);
    });
  });

  // Subtab delegation
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.subtab-btn');
    if (btn) {
      const group = btn.closest('.phase-body');
      const targetId = btn.getAttribute('data-subpane');
      group.querySelectorAll('.subtab-btn').forEach(b => b.classList.toggle('active', b === btn));
      group.querySelectorAll('.subpane').forEach(p => p.classList.toggle('active', p.id === targetId));
      return;
    }

    // Zoom controls delegation
    const vizBtn = e.target.closest('.viz-btn');
    if (vizBtn) {
      const vp = vizBtn.closest('.viz-viewport');
      const inner = vp.querySelector('.viz-zoom-inner');
      const label = vp.querySelector('.viz-zoom-label');
      let zoom = parseFloat(vp.getAttribute('data-zoom') || '1');
      const action = vizBtn.getAttribute('data-viz-action');
      if (action === 'zoom-in') zoom = Math.min(2.4, +(zoom + 0.15).toFixed(2));
      else if (action === 'zoom-out') zoom = Math.max(0.4, +(zoom - 0.15).toFixed(2));
      else zoom = 1;
      vp.setAttribute('data-zoom', String(zoom));
      inner.style.transform = `scale(${zoom})`;
      label.textContent = `${Math.round(zoom * 100)}%`;
    }
  });

  // Parser Strategy Dropdown Sync
  function populateParserMethods() {
    const cat = parserCategoryEl.value;
    parserMethodEl.innerHTML = '';
    if (cat === 'top_down') {
      parserMethodEl.innerHTML = `
        <option value="recursive">Recursive Descent</option>
        <option value="ll1">Non-Recursive LL(1)</option>
      `;
      derivationIndicatorEl.textContent = 'Leftmost Derivation • Top-Down';
    } else {
      parserMethodEl.innerHTML = `
        <option value="slr1">SLR(1) Parser</option>
        <option value="lr0">LR(0) Parser</option>
        <option value="clr1">CLR(1) Parser</option>
        <option value="lalr">LALR(1) Parser</option>
        <option value="op_prec">Operator Precedence (SR)</option>
      `;
      derivationIndicatorEl.textContent = 'Rightmost Derivation (Reverse) • Bottom-Up';
    }
  }
  parserCategoryEl.addEventListener('change', populateParserMethods);

  // =========================================================================
  // Phase 1 Execution & Rendering
  // =========================================================================
  function executeLexical() {
    setPhaseStatus('lexical', 'Processing');
    const res = runPunjabiLexer(editorEl.value);
    state.lexResult = res;
    renderLexicalPhase(res);
    const hasFatal = res.summary.errors > 0 || res.tokens.length === 0;
    const status = res.tokens.length === 0 ? 'Failed' : (hasFatal ? 'Failed' : (res.summary.warnings > 0 ? 'Warning' : 'Successful'));
    setPhaseStatus('lexical', status);
    return !hasFatal;
  }

  function renderLexicalPhase(res) {
    const s = res.summary;
    document.getElementById('lex-summary-grid').innerHTML = `
      <div class="stat-card c-blue"><div class="stat-label">Total Tokens</div><div class="stat-value">${s.total}</div></div>
      <div class="stat-card c-purple"><div class="stat-label">Keywords</div><div class="stat-value">${s.keywords}</div></div>
      <div class="stat-card c-cyan"><div class="stat-label">Identifiers</div><div class="stat-value">${s.identifiers}</div></div>
      <div class="stat-card c-orange"><div class="stat-label">Operators</div><div class="stat-value">${s.operators}</div></div>
      <div class="stat-card c-green"><div class="stat-label">Constants</div><div class="stat-value">${s.constants}</div></div>
      <div class="stat-card c-amber"><div class="stat-label">Delimiters</div><div class="stat-value">${s.delimiters}</div></div>
      <div class="stat-card c-blue"><div class="stat-label">Terminators</div><div class="stat-value">${s.terminators}</div></div>
      <div class="stat-card ${s.errors > 0 ? 'c-red' : 'c-green'}"><div class="stat-label">Errors / Warn</div><div class="stat-value">${s.errors} / ${s.warnings}</div></div>
    `;

    // Token Table
    const badgeClass = (t) => {
      if (t === 'KEYWORD') return 'badge-keyword';
      if (t === 'IDENTIFIER') return 'badge-id';
      if (t === 'OPERATOR') return 'badge-op';
      if (t === 'NUMBER' || t === 'STRING' || t === 'CHAR') return 'badge-num';
      if (t === 'TERMINATOR') return 'badge-term';
      return 'badge-delim';
    };

    const tokRows = res.tokens.map((t, i) => `
      <tr>
        <td class="mono">${i + 1}</td>
        <td class="mono"><strong>${escapeHtml(t.lexeme)}</strong></td>
        <td><span class="badge ${badgeClass(t.type)}">${t.type}</span></td>
        <td class="mono">${t.line}</td>
        <td class="mono">${t.column}</td>
      </tr>
    `).join('');

    document.getElementById('lex-tokens-table').innerHTML = res.tokens.length
      ? `<table class="data-table"><thead><tr><th>#</th><th>Lexeme</th><th>Token Type</th><th>Line</th><th>Col</th></tr></thead><tbody>${tokRows}</tbody></table>`
      : `<div class="empty-state"><div class="empty-state-text">No tokens generated. Enter PunjabiLang source code and run the lexer.</div></div>`;

    // Lexical Errors
    document.getElementById('lex-errors-list').innerHTML = res.errors.length
      ? res.errors.map(err => `
        <div class="diagnostic-card ${err.severity === 'warning' ? 'warning' : ''}">
          <div class="diagnostic-head">
            <span>${err.severity.toUpperCase()}: ${escapeHtml(err.message)}</span>
            <span class="mono">Line ${err.line}, Col ${err.column}</span>
          </div>
          <div class="diagnostic-fix">Suggested Fix: ${escapeHtml(err.fix)}</div>
        </div>
      `).join('')
      : `<div class="banner banner-success"><span><strong>No lexical errors or warnings!</strong> All tokens are valid.</span></div>`;

    // Lexical Symbol Preview
    const symRows = res.symbolTable.map((sym, i) => `
      <tr>
        <td class="mono">${i + 1}</td>
        <td class="mono"><strong>${escapeHtml(sym.name)}</strong></td>
        <td><span class="badge badge-keyword">${escapeHtml(sym.type)}</span></td>
        <td>${escapeHtml(sym.scope)}</td>
        <td class="mono">${sym.lineDeclared}</td>
        <td class="mono">${escapeHtml(sym.value)}</td>
      </tr>
    `).join('');
    document.getElementById('lex-symbols-table').innerHTML = res.symbolTable.length
      ? `<table class="data-table"><thead><tr><th>#</th><th>Identifier</th><th>Type</th><th>Scope</th><th>Line</th><th>Initial Value</th></tr></thead><tbody>${symRows}</tbody></table>`
      : `<div class="empty-state"><div class="empty-state-text">No declarations detected in lexical pass.</div></div>`;

    // Linewise DFA selector
    dfaLineSelectEl.innerHTML = '';
    const nonEmpty = [];
    res.lines.forEach((txt, idx) => {
      if (txt.trim() && !txt.trim().startsWith('#')) {
        nonEmpty.push({ lineNum: idx + 1, text: txt });
        const opt = document.createElement('option');
        opt.value = String(idx + 1);
        opt.textContent = `Line ${idx + 1}: ${txt.trim().slice(0, 48)}`;
        dfaLineSelectEl.appendChild(opt);
      }
    });
    if (nonEmpty.length > 0) {
      const first = nonEmpty[0];
      document.getElementById('lex-dfa-stage').innerHTML = renderLinewiseDFA(first.text, res.tokensByLine.get(first.lineNum) || []);
    } else {
      document.getElementById('lex-dfa-stage').innerHTML = `<div class="empty-state"><div class="empty-state-text">No non-empty lines to trace.</div></div>`;
    }
  }

  dfaLineSelectEl.addEventListener('change', () => {
    if (!state.lexResult) return;
    const ln = parseInt(dfaLineSelectEl.value, 10);
    const text = state.lexResult.lines[ln - 1] || '';
    document.getElementById('lex-dfa-stage').innerHTML = renderLinewiseDFA(text, state.lexResult.tokensByLine.get(ln) || []);
  });

  // Render static Keywords Reference
  document.getElementById('lex-keywords-table').innerHTML = `
    <table class="data-table">
      <thead><tr><th>Keyword</th><th>Category</th><th>Meaning</th><th>Example</th></tr></thead>
      <tbody>
        ${KEYWORD_DOCS.map(k => `
          <tr>
            <td class="mono"><strong>${escapeHtml(k.kw)}</strong></td>
            <td><span class="badge badge-delim">${escapeHtml(k.cat)}</span></td>
            <td>${escapeHtml(k.meaning)}</td>
            <td class="mono">${escapeHtml(k.example)}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;

  // =========================================================================
  // Phase 2 Execution & Rendering
  // =========================================================================
  function executeSyntax() {
    if (!state.lexResult) {
      const ok = executeLexical();
      if (!ok) {
        setPhaseStatus('syntax', 'Failed');
        renderSyntaxBlocked('Lexical Analysis failed. Fix lexical errors before running Syntax Analysis.');
        return false;
      }
    } else if (state.lexResult.summary.errors > 0 || state.lexResult.tokens.length === 0) {
      setPhaseStatus('syntax', 'Failed');
      renderSyntaxBlocked('Lexical Analysis has errors. Fix lexical errors first.');
      return false;
    }

    setPhaseStatus('syntax', 'Processing');
    const mapped = mapTokensForParser(state.lexResult.tokens);
    const method = parserMethodEl.value;
    let synRes;
    if (method === 'recursive') synRes = runRecursiveDescent(mapped);
    else if (method === 'll1') synRes = runLL1Parser(mapped);
    else if (method === 'op_prec') synRes = runOperatorPrecedence(mapped);
    else synRes = runLRParser(method, mapped);

    state.synResult = synRes;
    state.ast = synRes.accepted ? buildAST(state.lexResult.tokens, state.lexResult.lines) : null;
    renderSyntaxPhase(synRes, state.ast);
    setPhaseStatus('syntax', synRes.accepted ? 'Successful' : 'Failed');
    return synRes.accepted;
  }

  function renderSyntaxBlocked(msg) {
    document.getElementById('syn-status-banner').innerHTML = `<div class="banner banner-danger"><span><strong>Blocked:</strong> ${escapeHtml(msg)}</span></div>`;
  }

  function renderSyntaxPhase(res, ast) {
    document.getElementById('syn-status-banner').innerHTML = res.accepted
      ? `<div class="banner banner-success"><span><strong>Syntax Accepted:</strong> ${escapeHtml(res.modeLabel)} (${res.steps.length} derivation steps)</span></div>`
      : `<div class="banner banner-danger"><span><strong>Syntax Error:</strong> ${escapeHtml(res.errorMsg || 'Parsing failed')}</span></div>`;

    // 1. Grammar & FIRST/FOLLOW
    const prodRows = res.grammar.productions.map((p, idx) => `
      <tr><td class="mono">${idx}</td><td class="mono"><strong>${escapeHtml(p.lhs)}</strong></td><td class="mono">→ ${escapeHtml(p.rhs.join(' '))}</td></tr>
    `).join('');
    const ffRows = res.grammar.nonTerminals.map(nt => `
      <tr>
        <td class="mono"><strong>${escapeHtml(nt)}</strong></td>
        <td class="mono">{ ${Array.from(res.ff.first[nt]).map(escapeHtml).join(', ')} }</td>
        <td class="mono">{ ${Array.from(res.ff.follow[nt]).map(escapeHtml).join(', ')} }</td>
      </tr>
    `).join('');

    document.getElementById('syn-grammar-pane').innerHTML = `
      <div class="two-col">
        <div class="section-card">
          <h4>Context-Free Grammar (${res.grammar.productions.length} Productions)</h4>
          <div class="table-wrap"><table class="data-table"><thead><tr><th>#</th><th>LHS</th><th>RHS</th></tr></thead><tbody>${prodRows}</tbody></table></div>
        </div>
        <div class="section-card">
          <h4>FIRST &amp; FOLLOW Sets</h4>
          <div class="table-wrap"><table class="data-table"><thead><tr><th>NT</th><th>FIRST</th><th>FOLLOW</th></tr></thead><tbody>${ffRows}</tbody></table></div>
        </div>
      </div>
    `;

    // 2. DFA / Automaton
    if (res.lrData) {
      document.getElementById('syn-dfa-pane').innerHTML = renderLRDFASvg(res.grammar, res.lrData);
    } else if (res.opPrec) {
      document.getElementById('syn-dfa-pane').innerHTML = `<div class="banner banner-info"><span>Operator Precedence parsers use a precedence relation matrix instead of an LR state automaton.</span></div>`;
    } else {
      const edges = res.callEdges ? res.callEdges.slice(0, 24).join(', ') : 'Top-Down LL(1) Predictive Table';
      document.getElementById('syn-dfa-pane').innerHTML = `
        <div class="banner banner-info"><span><strong>Top-Down Automaton:</strong> Uses LL(1) predictive table / recursive call graph. Switch Strategy to <em>Bottom-Up</em> (SLR(1)/LR(0)/CLR(1)/LALR(1)) to inspect the LR State DFA.</span></div>
        <div class="code-block">${escapeHtml(edges)}</div>
      `;
    }

    // 3. Parsing Table
    if (res.ll1Table) {
      const terms = [...res.ff.terminals, EOF];
      const head = terms.map(t => `<th>${escapeHtml(t)}</th>`).join('');
      const body = res.grammar.nonTerminals.map(nt => {
        const cells = terms.map(t => {
          const pIdx = res.ll1Table[nt][t];
          if (pIdx === undefined) return '<td class="mono">—</td>';
          const p = res.grammar.productions[pIdx];
          return `<td class="mono">${escapeHtml(p.lhs)}→${escapeHtml(p.rhs.join(' '))}</td>`;
        }).join('');
        return `<tr><td class="mono"><strong>${escapeHtml(nt)}</strong></td>${cells}</tr>`;
      }).join('');
      document.getElementById('syn-table-pane').innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>NT \\ Term</th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
    } else if (res.opPrec) {
      const syms = res.opPrec.symbols;
      const head = syms.map(s => `<th>${escapeHtml(s)}</th>`).join('');
      const body = syms.map(r => `<tr><td class="mono"><strong>${escapeHtml(r)}</strong></td>${syms.map(c => `<td class="mono">${escapeHtml(res.opPrec.table[r][c])}</td>`).join('')}</tr>`).join('');
      document.getElementById('syn-table-pane').innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>Op</th>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
    } else if (res.lrData) {
      const { action, gotoTable, allTerminals, conflicts } = res.lrData;
      const nts = res.grammar.nonTerminals.filter(n => n !== res.grammar.start);
      const tHead = allTerminals.map(t => `<th>${escapeHtml(t)}</th>`).join('');
      const gHead = nts.map(n => `<th>${escapeHtml(n)}</th>`).join('');
      const body = action.map((row, sIdx) => {
        const aCells = allTerminals.map(t => `<td class="mono">${row[t] ? escapeHtml(row[t]) : '—'}</td>`).join('');
        const gCells = nts.map(n => `<td class="mono">${gotoTable[sIdx][n] !== undefined ? gotoTable[sIdx][n] : '—'}</td>`).join('');
        return `<tr><td class="mono"><strong>I${sIdx}</strong></td>${aCells}${gCells}</tr>`;
      }).join('');
      const confHtml = conflicts.length > 0
        ? `<div class="banner banner-warning"><span><strong>Conflicts (${conflicts.length}):</strong> ${escapeHtml(conflicts.slice(0, 5).join(' | '))}</span></div>`
        : `<div class="banner banner-success"><span><strong>Conflict-Free:</strong> 0 shift/reduce or reduce/reduce conflicts.</span></div>`;
      document.getElementById('syn-table-pane').innerHTML = `${confHtml}<div class="table-wrap"><table class="data-table"><thead><tr><th>State</th>${tHead}${gHead}</tr></thead><tbody>${body}</tbody></table></div>`;
    }

    // 4. Stack Trace
    const stepRows = res.steps.map(st => `
      <tr>
        <td class="mono">${st.step}</td>
        <td class="mono">${escapeHtml(st.stack)}</td>
        <td class="mono">${escapeHtml(st.input)}</td>
        <td class="mono">${escapeHtml(st.action)}</td>
      </tr>
    `).join('');
    document.getElementById('syn-stack-pane').innerHTML = `<div class="table-wrap"><table class="data-table"><thead><tr><th>Step</th><th>Stack</th><th>Input Buffer</th><th>Action</th></tr></thead><tbody>${stepRows}</tbody></table></div>`;

    // 5. Parse Tree & AST
    renderSyntaxTreeView();
  }

  function renderSyntaxTreeView() {
    if (!state.synResult) return;
    const mode = treeModeSelectEl.value;
    const stage = document.getElementById('syn-tree-stage');
    if (mode === 'ast') {
      if (state.ast) {
        stage.innerHTML = renderParseTreeSvg(astToVisualTree(state.ast), 'Abstract Syntax Tree (AST)');
      } else {
        stage.innerHTML = `<div class="empty-state"><div class="empty-state-text">AST is only generated when syntax analysis succeeds.</div></div>`;
      }
    } else {
      stage.innerHTML = renderParseTreeSvg(state.synResult.tree, 'Concrete Parse Tree');
    }
  }
  treeModeSelectEl.addEventListener('change', renderSyntaxTreeView);

  // =========================================================================
  // Phase 3 Execution & Rendering
  // =========================================================================
  function executeSemantic() {
    if (!state.synResult || !state.synResult.accepted || !state.ast) {
      setPhaseStatus('semantic', 'Failed');
      document.getElementById('sem-status-banner').innerHTML = `<div class="banner banner-danger"><span><strong>Blocked:</strong> Syntax Analysis must succeed before running Semantic Analysis.</span></div>`;
      return false;
    }
    setPhaseStatus('semantic', 'Processing');
    const sem = runSemanticAnalyzer(state.ast);
    state.semResult = sem;
    renderSemanticPhase(sem);
    setPhaseStatus('semantic', sem.status);
    return sem.passed;
  }

  function renderSemanticPhase(sem) {
    const bannerClass = sem.passed ? (sem.summary.warnings > 0 ? 'banner-warning' : 'banner-success') : 'banner-danger';
    document.getElementById('sem-status-banner').innerHTML = `
      <div class="banner ${bannerClass}">
        <span><strong>Semantic Analysis ${sem.status}:</strong> ${sem.summary.symbols} symbols, ${sem.summary.errors} error(s), ${sem.summary.warnings} warning(s)</span>
      </div>
    `;

    document.getElementById('sem-checks-grid').innerHTML = sem.checks.map(c => `
      <div class="stat-card ${c.status === 'Pass' ? 'c-green' : 'c-red'}">
        <div class="stat-label">${escapeHtml(c.name)}</div>
        <div class="stat-value" style="font-size:15px;">${c.status === 'Pass' ? '✓ Pass' : '✗ Fail'}</div>
        <div style="font-size:11.5px; color:var(--ink-muted); margin-top:2px;">${escapeHtml(c.detail)}</div>
      </div>
    `).join('');

    // Symbol Table
    const symRows = sem.symbolTable.map((s, i) => `
      <tr>
        <td class="mono">${i + 1}</td>
        <td class="mono"><strong>${escapeHtml(s.name)}</strong></td>
        <td><span class="badge badge-keyword">${escapeHtml(s.type)}</span></td>
        <td>${escapeHtml(s.kind)}</td>
        <td class="mono">${escapeHtml(s.scope)}</td>
        <td class="mono">${s.lineDeclared}</td>
        <td>${s.initialized ? '<span class="badge badge-pass">Yes</span>' : '<span class="badge badge-warn">No</span>'}</td>
        <td class="mono">${escapeHtml(String(s.arraySize))}</td>
        <td class="mono">${s.sizeBytes} B</td>
        <td class="mono">+${s.offset}</td>
      </tr>
    `).join('');
    document.getElementById('sem-symbols-pane').innerHTML = sem.symbolTable.length
      ? `<div class="table-wrap"><table class="data-table"><thead><tr><th>#</th><th>Identifier</th><th>Type</th><th>Kind</th><th>Scope</th><th>Line</th><th>Init</th><th>Array Len</th><th>Size</th><th>Offset</th></tr></thead><tbody>${symRows}</tbody></table></div>`
      : `<div class="empty-state"><div class="empty-state-text">Symbol Table is empty.</div></div>`;

    // Semantic Errors
    document.getElementById('sem-errors-pane').innerHTML = sem.errors.length
      ? sem.errors.map(err => `
        <div class="diagnostic-card ${err.severity === 'warning' ? 'warning' : ''}">
          <div class="diagnostic-head">
            <span>${escapeHtml(err.errorType)} — <span class="mono">${escapeHtml(err.target)}</span></span>
            <span class="mono">Line ${err.line}</span>
          </div>
          <div>${escapeHtml(err.message)}</div>
          <div class="diagnostic-fix">Suggested Fix: ${escapeHtml(err.fix)}</div>
        </div>
      `).join('')
      : `<div class="banner banner-success"><span><strong>All Semantic Checks Passed!</strong> No undeclared variables, duplicate declarations, or type mismatches found.</span></div>`;

    // SDD & Activation Records
    const sddRows = sem.sddTrace.map(r => `
      <tr><td class="mono">${r.line}</td><td class="mono">${escapeHtml(r.production)}</td><td class="mono">${escapeHtml(r.rule)}</td></tr>
    `).join('');
    const arCards = sem.activationRecords.map(ar => `
      <div class="section-card">
        <h4>Frame: <span class="mono">${escapeHtml(ar.frameName)}</span> <span class="badge badge-id">Total: ${ar.totalBytes} bytes</span></h4>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Symbol</th><th>Type</th><th>Kind</th><th>Offset</th><th>Size</th></tr></thead>
            <tbody>
              ${ar.entries.map(e => `<tr><td class="mono">${escapeHtml(e.name)}</td><td class="mono">${escapeHtml(e.type)}</td><td>${escapeHtml(e.kind)}</td><td class="mono">+${e.offset}</td><td class="mono">${e.sizeBytes} B</td></tr>`).join('') || '<tr><td colspan="5">Empty frame</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `).join('');

    document.getElementById('sem-sdd-pane').innerHTML = `
      <div class="section-card">
        <h4>Syntax-Directed Definitions (SDD) Trace</h4>
        <div class="table-wrap"><table class="data-table"><thead><tr><th>Line</th><th>Production</th><th>Semantic Action</th></tr></thead><tbody>${sddRows}</tbody></table></div>
      </div>
      ${arCards}
    `;
  }

  // =========================================================================
  // Compile All & Phase Buttons
  // =========================================================================
  function compileAll() {
    setPhaseStatus('lexical', 'Not Started');
    setPhaseStatus('syntax', 'Not Started');
    setPhaseStatus('semantic', 'Not Started');

    if (!executeLexical()) { switchPhase('lexical'); return; }
    if (!executeSyntax()) { switchPhase('syntax'); return; }
    executeSemantic();
  }

  compileAllBtn.addEventListener('click', compileAll);

  runPhaseBtn.addEventListener('click', () => {
    if (state.activePhase === 'lexical') executeLexical();
    else if (state.activePhase === 'syntax') executeSyntax();
    else if (state.activePhase === 'semantic') executeSemantic();
  });

  function resetResults() {
    state.lexResult = null;
    state.synResult = null;
    state.ast = null;
    state.semResult = null;

    setPhaseStatus('lexical', 'Not Started');
    setPhaseStatus('syntax', 'Not Started');
    setPhaseStatus('semantic', 'Not Started');

    document.getElementById('lex-summary-grid').innerHTML = '';
    document.getElementById('lex-tokens-table').innerHTML = '<div class="empty-state"><div class="empty-state-tag">Ready</div><div class="empty-state-text">Click <strong>▶ Run Lexer</strong> or <strong>▶ Compile All</strong> to tokenize your code.</div></div>';
    document.getElementById('lex-errors-list').innerHTML = '<div class="empty-state"><div class="empty-state-text">Run Lexical Analysis to inspect errors and warnings.</div></div>';
    document.getElementById('lex-symbols-table').innerHTML = '<div class="empty-state"><div class="empty-state-text">Run Lexical Analysis to preview declared symbols.</div></div>';
    dfaLineSelectEl.innerHTML = '';
    document.getElementById('lex-dfa-stage').innerHTML = '<div class="empty-state"><div class="empty-state-text">Run Lexical Analysis to view the linewise DFA.</div></div>';

    document.getElementById('syn-status-banner').innerHTML = '';
    document.getElementById('syn-grammar-pane').innerHTML = '<div class="empty-state"><div class="empty-state-tag">Ready</div><div class="empty-state-text">Click <strong>▶ Run Parser</strong> or <strong>▶ Compile All</strong> to run Syntax Analysis.</div></div>';
    document.getElementById('syn-dfa-pane').innerHTML = '<div class="empty-state"><div class="empty-state-text">Run Syntax Analysis to view the DFA / Automaton.</div></div>';
    document.getElementById('syn-table-pane').innerHTML = '<div class="empty-state"><div class="empty-state-text">Run Syntax Analysis to view the Parsing Table.</div></div>';
    document.getElementById('syn-stack-pane').innerHTML = '<div class="empty-state"><div class="empty-state-text">Run Syntax Analysis to view the Stack Trace.</div></div>';
    document.getElementById('syn-tree-stage').innerHTML = '<div class="empty-state"><div class="empty-state-text">Run Syntax Analysis to view the Parse Tree / AST.</div></div>';

    document.getElementById('sem-status-banner').innerHTML = '';
    document.getElementById('sem-checks-grid').innerHTML = '';
    document.getElementById('sem-symbols-pane').innerHTML = '<div class="empty-state"><div class="empty-state-tag">Ready</div><div class="empty-state-text">Click <strong>▶ Run Semantic</strong> or <strong>▶ Compile All</strong> to run Semantic Analysis.</div></div>';
    document.getElementById('sem-errors-pane').innerHTML = '<div class="empty-state"><div class="empty-state-text">Run Semantic Analysis to inspect diagnostics.</div></div>';
    document.getElementById('sem-sdd-pane').innerHTML = '<div class="empty-state"><div class="empty-state-text">Run Semantic Analysis to inspect SDD rules and Activation Records.</div></div>';
  }

  clearCodeBtn.addEventListener('click', () => {
    editorEl.value = '';
    updateLineNumbers();
    resetResults();
  });

  // Populate Quick Sample Select
  sampleSelectEl.innerHTML = EXAMPLES.map(ex => `<option value="${ex.id}">${escapeHtml(ex.title)}</option>`).join('');
  sampleSelectEl.addEventListener('change', () => {
    const id = sampleSelectEl.value;
    if (SAMPLES[id]) {
      editorEl.value = SAMPLES[id];
      updateLineNumbers();
      resetResults();
    }
  });

  // =========================================================================
  // Code Examples Library Modal
  // =========================================================================
  function renderExamplesLibrary() {
    const query = (exampleSearchEl.value || '').toLowerCase().trim();
    const cat = exampleCategoryEl.value;
    const filtered = EXAMPLES.filter(ex => {
      const catOk = cat === 'ALL' || ex.category === cat;
      const text = `${ex.title} ${ex.description} ${ex.concepts.join(' ')} ${ex.category}`.toLowerCase();
      return catOk && (!query || text.includes(query));
    });

    examplesGridEl.innerHTML = filtered.map(ex => `
      <div class="example-card">
        <div>
          <div class="example-card-title">${escapeHtml(ex.title)}</div>
          <div class="example-card-meta">
            <span class="badge badge-keyword">${escapeHtml(ex.category)}</span>
            <span class="badge badge-id">${escapeHtml(ex.level)}</span>
          </div>
          <div class="example-card-desc">${escapeHtml(ex.description)}</div>
          <div class="example-card-meta" style="margin-top:6px;">
            ${ex.concepts.map(c => `<span class="badge badge-delim">${escapeHtml(c)}</span>`).join('')}
          </div>
        </div>
        <div class="example-card-actions">
          <button type="button" class="btn btn-sm" data-load-ex="${ex.id}">Load</button>
          <button type="button" class="btn btn-primary btn-sm" data-compile-ex="${ex.id}">Load &amp; Compile</button>
        </div>
      </div>
    `).join('') || `<div class="empty-state"><div class="empty-state-text">No matching examples found.</div></div>`;
  }

  const categories = Array.from(new Set(EXAMPLES.map(e => e.category)));
  exampleCategoryEl.innerHTML = `<option value="ALL">All Categories (${EXAMPLES.length})</option>` +
    categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');

  openExamplesBtn.addEventListener('click', () => {
    renderExamplesLibrary();
    examplesModalEl.classList.add('open');
  });
  closeExamplesBtn.addEventListener('click', () => examplesModalEl.classList.remove('open'));
  examplesModalEl.addEventListener('click', (e) => {
    if (e.target === examplesModalEl) examplesModalEl.classList.remove('open');
  });
  exampleSearchEl.addEventListener('input', renderExamplesLibrary);
  exampleCategoryEl.addEventListener('change', renderExamplesLibrary);

  examplesGridEl.addEventListener('click', (e) => {
    const loadBtn = e.target.closest('[data-load-ex]');
    const compBtn = e.target.closest('[data-compile-ex]');
    const id = loadBtn ? loadBtn.getAttribute('data-load-ex') : compBtn ? compBtn.getAttribute('data-compile-ex') : null;
    if (!id || !SAMPLES[id]) return;
    editorEl.value = SAMPLES[id];
    sampleSelectEl.value = id;
    updateLineNumbers();
    examplesModalEl.classList.remove('open');
    if (compBtn) compileAll();
    else resetResults();
  });

  // Theme Toggle
  themeToggleBtn.addEventListener('click', () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'light' : 'dark');
    themeToggleBtn.textContent = isDark ? '☾ Dark' : '☀ Light';
  });

  // Initialize (wait for user to press Run / Compile All)
  populateParserMethods();
  editorEl.value = SAMPLES.basic;
  updateLineNumbers();
  resetResults();
})();
