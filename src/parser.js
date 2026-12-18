/**
 * PunjabiLang Phase 2: Syntax Analyzer & AST Builder
 * Preserves all Top-Down (Recursive Descent, LL(1)) and Bottom-Up
 * (Operator Precedence, LR(0), SLR(1), CLR(1), LALR(1)) parsers,
 * extended cleanly for arrays, >=/<=, %, akhar/sach_jhooth, nahin_ta_je,
 * pucho, and compound conditions (ate / jan).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PunjabiParser = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EPS = 'ε';
  const EOF = '$';

  // Grammar 1: Top-Down LL(1) Grammar (left-factored, no left recursion)
  const LL1_GRAMMAR = {
    start: 'P',
    nonTerminals: [
      'P', 'SL', 'S', 'S_decl', 'S_id', 'T', 'PL', 'PL2',
      'C', 'C2', 'E', 'E2', 'M', 'M2', 'F', 'F_id', 'R'
    ],
    productions: [
      { lhs: 'P', rhs: ['shuru', 'SL', 'khatam'] },
      { lhs: 'P', rhs: ['S'] },
      { lhs: 'SL', rhs: ['S', 'SL'] },
      { lhs: 'SL', rhs: [EPS] },

      { lhs: 'S', rhs: ['T', 'id', 'S_decl'] },
      { lhs: 'S', rhs: ['chal', 'T', 'id', 'S_decl'] },
      { lhs: 'S', rhs: ['id', 'S_id'] },
      { lhs: 'S', rhs: ['chhapo', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['pucho', 'id', 'mukya'] },
      { lhs: 'S', rhs: ['vapasi', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['je', '(', 'C', ')', ':'] },
      { lhs: 'S', rhs: ['nahin_ta_je', '(', 'C', ')', ':'] },
      { lhs: 'S', rhs: ['nahin_ta', ':'] },
      { lhs: 'S', rhs: ['jadon_tak', '(', 'C', ')', ':'] },
      { lhs: 'S', rhs: ['kamm', 'id', '(', 'PL', ')', ':'] },

      { lhs: 'S_decl', rhs: ['=', 'E', 'mukya'] },
      { lhs: 'S_decl', rhs: ['[', 'num', ']', 'mukya'] },
      { lhs: 'S_decl', rhs: ['mukya'] },

      { lhs: 'S_id', rhs: ['=', 'E', 'mukya'] },
      { lhs: 'S_id', rhs: ['[', 'E', ']', '=', 'E', 'mukya'] },

      { lhs: 'T', rhs: ['ank'] },
      { lhs: 'T', rhs: ['dasham'] },
      { lhs: 'T', rhs: ['likhat'] },
      { lhs: 'T', rhs: ['akhar'] },
      { lhs: 'T', rhs: ['sach_jhooth'] },

      { lhs: 'PL', rhs: ['T', 'id', 'PL2'] },
      { lhs: 'PL', rhs: [EPS] },
      { lhs: 'PL2', rhs: [',', 'T', 'id', 'PL2'] },
      { lhs: 'PL2', rhs: [EPS] },

      { lhs: 'C', rhs: ['E', 'R', 'E', 'C2'] },
      { lhs: 'C2', rhs: ['ate', 'E', 'R', 'E', 'C2'] },
      { lhs: 'C2', rhs: ['jan', 'E', 'R', 'E', 'C2'] },
      { lhs: 'C2', rhs: [EPS] },

      { lhs: 'E', rhs: ['M', 'E2'] },
      { lhs: 'E2', rhs: ['+', 'M', 'E2'] },
      { lhs: 'E2', rhs: ['-', 'M', 'E2'] },
      { lhs: 'E2', rhs: [EPS] },

      { lhs: 'M', rhs: ['F', 'M2'] },
      { lhs: 'M2', rhs: ['*', 'F', 'M2'] },
      { lhs: 'M2', rhs: ['/', 'F', 'M2'] },
      { lhs: 'M2', rhs: ['%', 'F', 'M2'] },
      { lhs: 'M2', rhs: [EPS] },

      { lhs: 'F', rhs: ['(', 'E', ')'] },
      { lhs: 'F', rhs: ['id', 'F_id'] },
      { lhs: 'F', rhs: ['num'] },
      { lhs: 'F', rhs: ['str'] },
      { lhs: 'F', rhs: ['chr'] },
      { lhs: 'F', rhs: ['sach'] },
      { lhs: 'F', rhs: ['jhooth'] },

      { lhs: 'F_id', rhs: ['[', 'E', ']'] },
      { lhs: 'F_id', rhs: [EPS] },

      { lhs: 'R', rhs: ['>'] },
      { lhs: 'R', rhs: ['<'] },
      { lhs: 'R', rhs: ['>='] },
      { lhs: 'R', rhs: ['<='] },
      { lhs: 'R', rhs: ['!='] },
      { lhs: 'R', rhs: ['=='] }
    ]
  };

  // Grammar 2: Bottom-Up LR Grammar (left-recursive, clean for LR(0)/SLR(1)/CLR(1)/LALR(1))
  const LR_GRAMMAR = {
    start: "P'",
    nonTerminals: ["P'", 'P', 'SL', 'S', 'T', 'PL', 'C', 'B', 'E', 'M', 'F', 'R'],
    productions: [
      { lhs: "P'", rhs: ['P'] },
      { lhs: 'P', rhs: ['shuru', 'SL', 'khatam'] },
      { lhs: 'P', rhs: ['S'] },
      { lhs: 'SL', rhs: ['SL', 'S'] },
      { lhs: 'SL', rhs: ['S'] },

      { lhs: 'S', rhs: ['T', 'id', '=', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['T', 'id', '[', 'num', ']', 'mukya'] },
      { lhs: 'S', rhs: ['T', 'id', 'mukya'] },
      { lhs: 'S', rhs: ['chal', 'T', 'id', '=', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['chal', 'T', 'id', '[', 'num', ']', 'mukya'] },
      { lhs: 'S', rhs: ['chal', 'T', 'id', 'mukya'] },
      { lhs: 'S', rhs: ['chhapo', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['pucho', 'id', 'mukya'] },
      { lhs: 'S', rhs: ['id', '=', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['id', '[', 'E', ']', '=', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['vapasi', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['je', '(', 'C', ')', ':'] },
      { lhs: 'S', rhs: ['nahin_ta_je', '(', 'C', ')', ':'] },
      { lhs: 'S', rhs: ['nahin_ta', ':'] },
      { lhs: 'S', rhs: ['jadon_tak', '(', 'C', ')', ':'] },
      { lhs: 'S', rhs: ['kamm', 'id', '(', 'PL', ')', ':'] },

      { lhs: 'T', rhs: ['ank'] },
      { lhs: 'T', rhs: ['dasham'] },
      { lhs: 'T', rhs: ['likhat'] },
      { lhs: 'T', rhs: ['akhar'] },
      { lhs: 'T', rhs: ['sach_jhooth'] },

      { lhs: 'PL', rhs: ['PL', ',', 'T', 'id'] },
      { lhs: 'PL', rhs: ['T', 'id'] },

      { lhs: 'C', rhs: ['C', 'ate', 'B'] },
      { lhs: 'C', rhs: ['C', 'jan', 'B'] },
      { lhs: 'C', rhs: ['B'] },
      { lhs: 'B', rhs: ['E', 'R', 'E'] },

      { lhs: 'E', rhs: ['E', '+', 'M'] },
      { lhs: 'E', rhs: ['E', '-', 'M'] },
      { lhs: 'E', rhs: ['M'] },

      { lhs: 'M', rhs: ['M', '*', 'F'] },
      { lhs: 'M', rhs: ['M', '/', 'F'] },
      { lhs: 'M', rhs: ['M', '%', 'F'] },
      { lhs: 'M', rhs: ['F'] },

      { lhs: 'F', rhs: ['(', 'E', ')'] },
      { lhs: 'F', rhs: ['id'] },
      { lhs: 'F', rhs: ['id', '[', 'E', ']'] },
      { lhs: 'F', rhs: ['num'] },
      { lhs: 'F', rhs: ['str'] },
      { lhs: 'F', rhs: ['chr'] },
      { lhs: 'F', rhs: ['sach'] },
      { lhs: 'F', rhs: ['jhooth'] },

      { lhs: 'R', rhs: ['>'] },
      { lhs: 'R', rhs: ['<'] },
      { lhs: 'R', rhs: ['>='] },
      { lhs: 'R', rhs: ['<='] },
      { lhs: 'R', rhs: ['!='] },
      { lhs: 'R', rhs: ['=='] }
    ]
  };

  function mapTokensForParser(tokens) {
    return tokens.map((tok) => {
      let terminal = tok.lexeme;
      if (tok.type === 'IDENTIFIER') terminal = 'id';
      else if (tok.type === 'NUMBER') terminal = 'num';
      else if (tok.type === 'STRING') terminal = 'str';
      else if (tok.type === 'CHAR') terminal = 'chr';
      return { terminal, lexeme: tok.lexeme, type: tok.type, line: tok.line, column: tok.column };
    });
  }

  function computeFirstAndFollow(grammar) {
    const ntSet = new Set(grammar.nonTerminals);
    const first = {};
    const follow = {};
    const terminals = new Set();

    for (const nt of ntSet) {
      first[nt] = new Set();
      follow[nt] = new Set();
    }
    follow[grammar.start].add(EOF);

    for (const prod of grammar.productions) {
      for (const sym of prod.rhs) {
        if (sym !== EPS && !ntSet.has(sym)) {
          terminals.add(sym);
          first[sym] = new Set([sym]);
        }
      }
    }

    function firstOfSeq(seq) {
      const out = new Set();
      let allNullable = true;
      for (const sym of seq) {
        if (sym === EPS) continue;
        const sFirst = first[sym] || new Set([sym]);
        for (const x of sFirst) {
          if (x !== EPS) out.add(x);
        }
        if (!sFirst.has(EPS)) {
          allNullable = false;
          break;
        }
      }
      if (allNullable) out.add(EPS);
      return out;
    }

    let changed = true;
    while (changed) {
      changed = false;
      for (const prod of grammar.productions) {
        const seqFirst = firstOfSeq(prod.rhs);
        for (const x of seqFirst) {
          if (!first[prod.lhs].has(x)) {
            first[prod.lhs].add(x);
            changed = true;
          }
        }
      }
    }

    changed = true;
    while (changed) {
      changed = false;
      for (const prod of grammar.productions) {
        for (let i = 0; i < prod.rhs.length; i++) {
          const B = prod.rhs[i];
          if (!ntSet.has(B)) continue;
          const beta = prod.rhs.slice(i + 1);
          const betaFirst = firstOfSeq(beta);
          for (const x of betaFirst) {
            if (x !== EPS && !follow[B].has(x)) {
              follow[B].add(x);
              changed = true;
            }
          }
          if (beta.length === 0 || betaFirst.has(EPS)) {
            for (const x of follow[prod.lhs]) {
              if (!follow[B].has(x)) {
                follow[B].add(x);
                changed = true;
              }
            }
          }
        }
      }
    }

    return { first, follow, firstOfSeq, terminals: Array.from(terminals), ntSet };
  }

  function buildLL1Table(grammar, ff) {
    const table = {};
    const conflicts = [];
    for (const nt of grammar.nonTerminals) table[nt] = {};

    grammar.productions.forEach((prod, pIdx) => {
      const rhsFirst = ff.firstOfSeq(prod.rhs);
      for (const t of rhsFirst) {
        if (t !== EPS) {
          if (table[prod.lhs][t] !== undefined) conflicts.push(`${prod.lhs}, ${t}`);
          table[prod.lhs][t] = pIdx;
        }
      }
      if (rhsFirst.has(EPS)) {
        for (const f of ff.follow[prod.lhs]) {
          if (table[prod.lhs][f] !== undefined) conflicts.push(`${prod.lhs}, ${f}`);
          table[prod.lhs][f] = pIdx;
        }
      }
    });
    return { table, conflicts };
  }

  function runLL1Parser(mappedTokens) {
    const grammar = LL1_GRAMMAR;
    const ff = computeFirstAndFollow(grammar);
    const { table, conflicts } = buildLL1Table(grammar, ff);

    const input = [...mappedTokens, { terminal: EOF, lexeme: EOF }];
    const stack = [EOF, grammar.start];
    const steps = [];
    let ip = 0;

    const root = { label: grammar.start, children: [] };
    const nodeStack = [{ label: EOF, children: [] }, root];

    let accepted = false;
    let errorMsg = null;
    let guard = 0;

    while (stack.length > 0 && guard++ < 4000) {
      const top = stack[stack.length - 1];
      const topNode = nodeStack[nodeStack.length - 1];
      const cur = input[ip];
      const stackStr = stack.slice().reverse().join(' ');
      const inputStr = input.slice(ip).map(x => x.terminal).join(' ');

      if (top === EOF && cur.terminal === EOF) {
        steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: 'ACCEPT (Leftmost Derivation complete)' });
        accepted = true;
        break;
      }

      if (top === cur.terminal) {
        steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: `Match '${cur.lexeme}'` });
        if (cur.lexeme !== cur.terminal) topNode.label = `${cur.terminal} (${cur.lexeme})`;
        stack.pop();
        nodeStack.pop();
        ip++;
      } else if (ff.ntSet.has(top)) {
        const pIdx = table[top] ? table[top][cur.terminal] : undefined;
        if (pIdx === undefined) {
          errorMsg = `Unexpected token '${cur.lexeme}' (${cur.terminal}) at line ${cur.line || '?'} while expanding ${top}`;
          steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: `ERROR: ${errorMsg}` });
          break;
        }
        const prod = grammar.productions[pIdx];
        steps.push({
          step: steps.length + 1,
          stack: stackStr,
          input: inputStr,
          action: `Expand ${prod.lhs} -> ${prod.rhs.join(' ')}`
        });
        stack.pop();
        nodeStack.pop();

        if (prod.rhs[0] === EPS) {
          topNode.children.push({ label: EPS, children: [] });
        } else {
          const childNodes = prod.rhs.map(sym => ({ label: sym, children: [] }));
          topNode.children.push(...childNodes);
          for (let k = prod.rhs.length - 1; k >= 0; k--) {
            stack.push(prod.rhs[k]);
            nodeStack.push(childNodes[k]);
          }
        }
      } else {
        errorMsg = `Syntax error at line ${cur.line || '?'}: expected '${top}', found '${cur.lexeme}'`;
        steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: `ERROR: ${errorMsg}` });
        break;
      }
    }

    return {
      grammar,
      ff,
      ll1Table: table,
      conflicts,
      steps,
      tree: root,
      accepted,
      errorMsg,
      modeLabel: 'Leftmost Derivation • Non-Recursive LL(1)'
    };
  }

  function runRecursiveDescent(mappedTokens) {
    const grammar = LL1_GRAMMAR;
    const ff = computeFirstAndFollow(grammar);
    const { table, conflicts } = buildLL1Table(grammar, ff);

    const input = [...mappedTokens, { terminal: EOF, lexeme: EOF }];
    let ip = 0;
    const steps = [];
    const callEdges = [];
    let accepted = true;
    let errorMsg = null;

    function peek() { return input[ip] || { terminal: EOF, lexeme: EOF }; }

    function parseNT(nt, parentName) {
      if (!accepted) return { label: nt, children: [] };
      const cur = peek();
      if (parentName) callEdges.push(`${parentName}->${nt}`);
      const pIdx = table[nt] ? table[nt][cur.terminal] : undefined;
      const restStr = input.slice(ip).map(x => x.terminal).join(' ');

      if (pIdx === undefined) {
        accepted = false;
        errorMsg = `Recursive Descent failed in ${nt}() on '${cur.lexeme}' (${cur.terminal}) at line ${cur.line || '?'}`;
        steps.push({ step: steps.length + 1, stack: `${nt}()`, input: restStr, action: `ERROR: ${errorMsg}` });
        return { label: nt, children: [] };
      }

      const prod = grammar.productions[pIdx];
      steps.push({
        step: steps.length + 1,
        stack: `${nt}()`,
        input: restStr,
        action: `${prod.lhs} -> ${prod.rhs.join(' ')}`
      });

      const node = { label: nt, children: [] };
      if (prod.rhs[0] === EPS) {
        node.children.push({ label: EPS, children: [] });
        return node;
      }

      for (const sym of prod.rhs) {
        if (!accepted) break;
        if (ff.ntSet.has(sym)) {
          node.children.push(parseNT(sym, nt));
        } else {
          const tok = peek();
          if (tok.terminal === sym) {
            steps.push({
              step: steps.length + 1,
              stack: `${nt}() match`,
              input: input.slice(ip).map(x => x.terminal).join(' '),
              action: `Consume '${tok.lexeme}'`
            });
            node.children.push({ label: tok.lexeme === sym ? sym : `${sym} (${tok.lexeme})`, children: [] });
            ip++;
          } else {
            accepted = false;
            errorMsg = `Expected '${sym}' in ${nt}(), found '${tok.lexeme}' at line ${tok.line || '?'}`;
            steps.push({ step: steps.length + 1, stack: `${nt}()`, input: input.slice(ip).map(x => x.terminal).join(' '), action: `ERROR: ${errorMsg}` });
            break;
          }
        }
      }
      return node;
    }

    const tree = parseNT(grammar.start, null);
    if (accepted && peek().terminal !== EOF) {
      accepted = false;
      errorMsg = `Trailing unparsed token '${peek().lexeme}' at line ${peek().line || '?'}`;
    } else if (accepted) {
      steps.push({ step: steps.length + 1, stack: 'return', input: EOF, action: 'ACCEPT (Leftmost Derivation complete)' });
    }

    return {
      grammar,
      ff,
      ll1Table: table,
      conflicts,
      steps,
      tree,
      accepted,
      errorMsg,
      callEdges: Array.from(new Set(callEdges)),
      modeLabel: 'Leftmost Derivation • Recursive Descent'
    };
  }

  // Operator Precedence (SR Parser)
  const OP_GRAMMAR = {
    start: 'E',
    nonTerminals: ['E'],
    productions: [
      { lhs: 'E', rhs: ['E', '+', 'E'] },
      { lhs: 'E', rhs: ['E', '-', 'E'] },
      { lhs: 'E', rhs: ['E', '*', 'E'] },
      { lhs: 'E', rhs: ['E', '/', 'E'] },
      { lhs: 'E', rhs: ['(', 'E', ')'] },
      { lhs: 'E', rhs: ['id'] }
    ]
  };

  const OP_PREC_SYMBOLS = ['id', '+', '-', '*', '/', '(', ')', '$'];
  const OP_PREC_TABLE = {
    id:  { id: '—',  '+': '·>', '-': '·>', '*': '·>', '/': '·>', '(': '—',  ')': '·>', '$': '·>' },
    '+': { id: '<·', '+': '·>', '-': '·>', '*': '<·', '/': '<·', '(': '<·', ')': '·>', '$': '·>' },
    '-': { id: '<·', '+': '·>', '-': '·>', '*': '<·', '/': '<·', '(': '<·', ')': '·>', '$': '·>' },
    '*': { id: '<·', '+': '·>', '-': '·>', '*': '·>', '/': '·>', '(': '<·', ')': '·>', '$': '·>' },
    '/': { id: '<·', '+': '·>', '-': '·>', '*': '·>', '/': '·>', '(': '<·', ')': '·>', '$': '·>' },
    '(': { id: '<·', '+': '<·', '-': '<·', '*': '<·', '/': '<·', '(': '<·', ')': '=',  '$': '—' },
    ')': { id: '—',  '+': '·>', '-': '·>', '*': '·>', '/': '·>', '(': '—',  ')': '·>', '$': '·>' },
    '$': { id: '<·', '+': '<·', '-': '<·', '*': '<·', '/': '<·', '(': '<·', ')': '—',  '$': 'ACC' }
  };

  function extractExpressionTokens(mappedTokens) {
    const opTerms = new Set(['id', 'num', '+', '-', '*', '/', '(', ')']);
    const eqIdx = mappedTokens.findIndex(t => t.terminal === '=');
    const startIdx = eqIdx !== -1 ? eqIdx + 1 : 0;
    const expr = [];
    for (let i = startIdx; i < mappedTokens.length; i++) {
      const t = mappedTokens[i];
      if (t.terminal === 'mukya' || t.terminal === 'khatam' || t.terminal === ':') break;
      if (opTerms.has(t.terminal)) {
        expr.push({
          terminal: t.terminal === 'num' ? 'id' : t.terminal,
          lexeme: t.lexeme
        });
      }
    }
    if (expr.length === 0) {
      return [{ terminal: 'id', lexeme: 'x' }, { terminal: '+', lexeme: '+' }, { terminal: 'id', lexeme: '10' }];
    }
    return expr;
  }

  function runOperatorPrecedence(mappedTokens) {
    const ff = computeFirstAndFollow(OP_GRAMMAR);
    const expr = extractExpressionTokens(mappedTokens);
    const input = [...expr, { terminal: '$', lexeme: '$' }];
    const stack = [{ sym: '$', node: null }];
    const steps = [];
    let ip = 0;
    let accepted = false;
    let errorMsg = null;
    let guard = 0;

    function topTerminal() {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].sym !== 'E') return stack[i].sym;
      }
      return '$';
    }

    while (guard++ < 300) {
      const a = topTerminal();
      const b = input[ip].terminal;
      const rel = OP_PREC_TABLE[a] ? OP_PREC_TABLE[a][b] : '—';
      const stackStr = stack.map(s => s.sym).join(' ');
      const inputStr = input.slice(ip).map(x => x.terminal).join(' ');

      if (a === '$' && b === '$') {
        steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: 'ACCEPT (Rightmost Derivation in reverse)' });
        accepted = true;
        break;
      }

      if (rel === '<·' || rel === '=') {
        steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: `Shift '${input[ip].lexeme}' (${a} ${rel} ${b})` });
        stack.push({ sym: b, node: { label: input[ip].lexeme === b ? b : `${b} (${input[ip].lexeme})`, children: [] } });
        ip++;
      } else if (rel === '·>') {
        const topItem = stack[stack.length - 1];
        if (topItem.sym === 'id') {
          const popped = stack.pop();
          stack.push({ sym: 'E', node: { label: 'E', children: [popped.node] } });
          steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: `Reduce E -> id (${a} ·> ${b})` });
        } else if (topItem.sym === ')' && stack.length >= 4 && stack[stack.length - 2].sym === 'E' && stack[stack.length - 3].sym === '(') {
          const rPar = stack.pop();
          const eNode = stack.pop();
          const lPar = stack.pop();
          stack.push({ sym: 'E', node: { label: 'E', children: [lPar.node, eNode.node, rPar.node] } });
          steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: `Reduce E -> ( E ) (${a} ·> ${b})` });
        } else if (
          stack.length >= 4 &&
          stack[stack.length - 1].sym === 'E' &&
          ['+', '-', '*', '/'].includes(stack[stack.length - 2].sym) &&
          stack[stack.length - 3].sym === 'E'
        ) {
          const right = stack.pop();
          const op = stack.pop();
          const left = stack.pop();
          stack.push({ sym: 'E', node: { label: 'E', children: [left.node, op.node, right.node] } });
          steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: `Reduce E -> E ${op.sym} E (${a} ·> ${b})` });
        } else {
          errorMsg = `No matching handle to reduce near '${a}'`;
          steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: `ERROR: ${errorMsg}` });
          break;
        }
      } else {
        errorMsg = `Operator precedence error between '${a}' and '${b}'`;
        steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: `ERROR: ${errorMsg}` });
        break;
      }
    }

    const tree = stack.find(s => s.sym === 'E')?.node || { label: 'E', children: [] };
    return {
      grammar: OP_GRAMMAR,
      ff,
      opPrec: { symbols: OP_PREC_SYMBOLS, table: OP_PREC_TABLE, exprText: expr.map(e => e.lexeme).join(' ') },
      steps,
      tree,
      accepted,
      errorMsg,
      modeLabel: 'Rightmost Derivation (Reverse) • Operator Precedence (SR)'
    };
  }

  function buildLR0Automaton(grammar, ff) {
    function itemKey(item) { return `${item.prod}:${item.dot}`; }

    function closure(items) {
      const map = new Map();
      const queue = [];
      for (const it of items) {
        const k = itemKey(it);
        if (!map.has(k)) { map.set(k, it); queue.push(it); }
      }
      while (queue.length > 0) {
        const it = queue.shift();
        const prod = grammar.productions[it.prod];
        const sym = prod.rhs[it.dot];
        if (sym && ff.ntSet.has(sym)) {
          grammar.productions.forEach((p, idx) => {
            if (p.lhs === sym) {
              const nextIt = { prod: idx, dot: 0 };
              const k = itemKey(nextIt);
              if (!map.has(k)) { map.set(k, nextIt); queue.push(nextIt); }
            }
          });
        }
      }
      return Array.from(map.values()).sort((a, b) => (a.prod - b.prod) || (a.dot - b.dot));
    }

    function stateKey(items) { return items.map(itemKey).join('|'); }

    const startState = closure([{ prod: 0, dot: 0 }]);
    const states = [startState];
    const stateMap = new Map([[stateKey(startState), 0]]);
    const transitions = [];
    const gotoMap = [];

    for (let i = 0; i < states.length; i++) {
      const items = states[i];
      gotoMap[i] = {};
      const bySym = new Map();
      for (const it of items) {
        const sym = grammar.productions[it.prod].rhs[it.dot];
        if (sym) {
          if (!bySym.has(sym)) bySym.set(sym, []);
          bySym.get(sym).push({ prod: it.prod, dot: it.dot + 1 });
        }
      }
      for (const [sym, moved] of bySym.entries()) {
        const nextItems = closure(moved);
        const k = stateKey(nextItems);
        let targetIdx = stateMap.get(k);
        if (targetIdx === undefined) {
          targetIdx = states.length;
          states.push(nextItems);
          stateMap.set(k, targetIdx);
        }
        gotoMap[i][sym] = targetIdx;
        transitions.push({ from: i, sym, to: targetIdx });
      }
    }

    return { states, transitions, gotoMap };
  }

  function buildLR1Automaton(grammar, ff, mergeLALR) {
    function itemKey(it) { return `${it.prod}:${it.dot}:${it.la}`; }

    function closure(items) {
      const map = new Map();
      const queue = [];
      for (const it of items) {
        const k = itemKey(it);
        if (!map.has(k)) { map.set(k, it); queue.push(it); }
      }
      while (queue.length > 0) {
        const it = queue.shift();
        const prod = grammar.productions[it.prod];
        const B = prod.rhs[it.dot];
        if (B && ff.ntSet.has(B)) {
          const betaA = prod.rhs.slice(it.dot + 1).concat(it.la);
          const laSet = ff.firstOfSeq(betaA);
          grammar.productions.forEach((p, idx) => {
            if (p.lhs === B) {
              for (const b of laSet) {
                if (b === EPS) continue;
                const nextIt = { prod: idx, dot: 0, la: b };
                const k = itemKey(nextIt);
                if (!map.has(k)) { map.set(k, nextIt); queue.push(nextIt); }
              }
            }
          });
        }
      }
      return Array.from(map.values()).sort((a, b) => (a.prod - b.prod) || (a.dot - b.dot) || a.la.localeCompare(b.la));
    }

    function stateKey(items) { return items.map(itemKey).join('|'); }

    const startState = closure([{ prod: 0, dot: 0, la: EOF }]);
    let states = [startState];
    const stateMap = new Map([[stateKey(startState), 0]]);
    let transitions = [];
    let gotoMap = [];

    for (let i = 0; i < states.length; i++) {
      const items = states[i];
      gotoMap[i] = {};
      const bySym = new Map();
      for (const it of items) {
        const sym = grammar.productions[it.prod].rhs[it.dot];
        if (sym) {
          if (!bySym.has(sym)) bySym.set(sym, []);
          bySym.get(sym).push({ prod: it.prod, dot: it.dot + 1, la: it.la });
        }
      }
      for (const [sym, moved] of bySym.entries()) {
        const nextItems = closure(moved);
        const k = stateKey(nextItems);
        let targetIdx = stateMap.get(k);
        if (targetIdx === undefined) {
          targetIdx = states.length;
          states.push(nextItems);
          stateMap.set(k, targetIdx);
        }
        gotoMap[i][sym] = targetIdx;
        transitions.push({ from: i, sym, to: targetIdx });
      }
    }

    if (mergeLALR) {
      const coreGroups = new Map();
      const stateToMerged = new Array(states.length);
      const mergedStates = [];

      states.forEach((items, sIdx) => {
        const coreSet = Array.from(new Set(items.map(it => `${it.prod}:${it.dot}`))).sort();
        const coreKey = coreSet.join('|');
        let mIdx = coreGroups.get(coreKey);
        if (mIdx === undefined) {
          mIdx = mergedStates.length;
          coreGroups.set(coreKey, mIdx);
          mergedStates.push(new Map());
        }
        stateToMerged[sIdx] = mIdx;
        for (const it of items) {
          mergedStates[mIdx].set(itemKey(it), it);
        }
      });

      const newStates = mergedStates.map(m => Array.from(m.values()).sort((a, b) => (a.prod - b.prod) || (a.dot - b.dot) || a.la.localeCompare(b.la)));
      const newGoto = Array.from({ length: newStates.length }, () => ({}));
      const transSet = new Set();
      const newTransitions = [];

      for (const tr of transitions) {
        const f = stateToMerged[tr.from];
        const t = stateToMerged[tr.to];
        newGoto[f][tr.sym] = t;
        const tk = `${f}:${tr.sym}:${t}`;
        if (!transSet.has(tk)) {
          transSet.add(tk);
          newTransitions.push({ from: f, sym: tr.sym, to: t });
        }
      }

      states = newStates;
      gotoMap = newGoto;
      transitions = newTransitions;
    }

    return { states, transitions, gotoMap };
  }

  function buildLRTable(method, grammar, ff) {
    const isLR1 = method === 'clr1' || method === 'lalr';
    const automaton = isLR1
      ? buildLR1Automaton(grammar, ff, method === 'lalr')
      : buildLR0Automaton(grammar, ff);

    const allTerminals = [...ff.terminals, EOF];
    const action = Array.from({ length: automaton.states.length }, () => ({}));
    const gotoTable = Array.from({ length: automaton.states.length }, () => ({}));
    const conflicts = [];

    function setAction(sIdx, term, val) {
      const prev = action[sIdx][term];
      if (!prev) {
        action[sIdx][term] = val;
      } else if (prev !== val && !prev.split('/').includes(val)) {
        action[sIdx][term] = `${prev}/${val}`;
        conflicts.push(`State I${sIdx}, '${term}': ${action[sIdx][term]}`);
      }
    }

    automaton.states.forEach((items, sIdx) => {
      for (const [sym, target] of Object.entries(automaton.gotoMap[sIdx])) {
        if (ff.ntSet.has(sym)) {
          gotoTable[sIdx][sym] = target;
        } else {
          setAction(sIdx, sym, `s${target}`);
        }
      }

      for (const it of items) {
        const prod = grammar.productions[it.prod];
        if (it.dot === prod.rhs.length) {
          if (it.prod === 0) {
            setAction(sIdx, EOF, 'acc');
          } else if (method === 'lr0') {
            for (const t of allTerminals) setAction(sIdx, t, `r${it.prod}`);
          } else if (method === 'slr1') {
            for (const t of ff.follow[prod.lhs]) setAction(sIdx, t, `r${it.prod}`);
          } else {
            setAction(sIdx, it.la, `r${it.prod}`);
          }
        }
      }
    });

    return { automaton, action, gotoTable, allTerminals, conflicts };
  }

  function runLRParser(method, mappedTokens) {
    const grammar = LR_GRAMMAR;
    const ff = computeFirstAndFollow(grammar);
    const lrData = buildLRTable(method, grammar, ff);

    const input = [...mappedTokens, { terminal: EOF, lexeme: EOF }];
    const stateStack = [0];
    const nodeStack = [];
    const steps = [];
    let ip = 0;
    let accepted = false;
    let errorMsg = null;
    let guard = 0;

    while (guard++ < 4000) {
      const curState = stateStack[stateStack.length - 1];
      const cur = input[ip];
      const cell = lrData.action[curState][cur.terminal];
      const stackStr = stateStack.map((s, idx) => idx === 0 ? `${s}` : `${nodeStack[idx - 1].sym} ${s}`).join(' ');
      const inputStr = input.slice(ip).map(x => x.terminal).join(' ');

      if (!cell) {
        errorMsg = `Unexpected token '${cur.lexeme}' (${cur.terminal}) at line ${cur.line || '?'} in state I${curState}`;
        steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: `ERROR: ${errorMsg}` });
        break;
      }

      const chosen = cell.includes('/') ? cell.split('/')[0] : cell;

      if (chosen === 'acc') {
        steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: 'ACCEPT (Rightmost Derivation in reverse)' });
        accepted = true;
        break;
      } else if (chosen.startsWith('s')) {
        const nextState = parseInt(chosen.slice(1), 10);
        steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: `Shift '${cur.lexeme}' -> I${nextState}` });
        nodeStack.push({
          sym: cur.terminal,
          node: { label: cur.lexeme === cur.terminal ? cur.terminal : `${cur.terminal} (${cur.lexeme})`, children: [] }
        });
        stateStack.push(nextState);
        ip++;
      } else if (chosen.startsWith('r')) {
        const pIdx = parseInt(chosen.slice(1), 10);
        const prod = grammar.productions[pIdx];
        const poppedNodes = [];
        for (let k = 0; k < prod.rhs.length; k++) {
          stateStack.pop();
          poppedNodes.unshift(nodeStack.pop().node);
        }
        const topState = stateStack[stateStack.length - 1];
        const nextState = lrData.gotoTable[topState][prod.lhs];
        if (nextState === undefined) {
          errorMsg = `Missing GOTO[${topState}, ${prod.lhs}]`;
          steps.push({ step: steps.length + 1, stack: stackStr, input: inputStr, action: `ERROR: ${errorMsg}` });
          break;
        }
        steps.push({
          step: steps.length + 1,
          stack: stackStr,
          input: inputStr,
          action: `Reduce (${pIdx}) ${prod.lhs} -> ${prod.rhs.join(' ')}`
        });
        nodeStack.push({ sym: prod.lhs, node: { label: prod.lhs, children: poppedNodes } });
        stateStack.push(nextState);
      }
    }

    const tree = nodeStack[0]?.node || { label: 'P', children: [] };
    const names = { lr0: 'LR(0)', slr1: 'SLR(1)', clr1: 'CLR(1)', lalr: 'LALR(1)' };
    return {
      grammar,
      ff,
      lrData,
      steps,
      tree,
      accepted,
      errorMsg,
      modeLabel: `Rightmost Derivation (Reverse) • ${names[method]} Parser`
    };
  }

  // =========================================================================
  // Structured AST Builder (with indentation-based block nesting)
  // =========================================================================
  const DATA_TYPES_SET = new Set(['ank', 'dasham', 'likhat', 'akhar', 'sach_jhooth']);

  function parseExpressionTokens(toks) {
    let idx = 0;
    function peek() { return toks[idx]; }
    function consume() { return toks[idx++]; }

    function parseExpr() {
      let left = parseTerm();
      while (peek() && (peek().lexeme === '+' || peek().lexeme === '-')) {
        const op = consume();
        const right = parseTerm();
        left = { kind: 'BinaryExpr', op: op.lexeme, left, right, line: op.line };
      }
      return left;
    }

    function parseTerm() {
      let left = parseFactor();
      while (peek() && (peek().lexeme === '*' || peek().lexeme === '/' || peek().lexeme === '%')) {
        const op = consume();
        const right = parseFactor();
        left = { kind: 'BinaryExpr', op: op.lexeme, left, right, line: op.line };
      }
      return left;
    }

    function parseFactor() {
      const tok = peek();
      if (!tok) return { kind: 'Literal', literalType: 'ank', value: 0, raw: '0', line: 0 };
      if (tok.lexeme === '(') {
        consume();
        const inner = parseExpr();
        if (peek() && peek().lexeme === ')') consume();
        return inner;
      }
      if (tok.type === 'NUMBER') {
        consume();
        const isFloat = tok.lexeme.includes('.');
        return {
          kind: 'Literal',
          literalType: isFloat ? 'dasham' : 'ank',
          value: isFloat ? parseFloat(tok.lexeme) : parseInt(tok.lexeme, 10),
          raw: tok.lexeme,
          line: tok.line
        };
      }
      if (tok.type === 'STRING') {
        consume();
        return { kind: 'Literal', literalType: 'likhat', value: tok.lexeme, raw: tok.lexeme, line: tok.line };
      }
      if (tok.type === 'CHAR') {
        consume();
        return { kind: 'Literal', literalType: 'akhar', value: tok.lexeme, raw: tok.lexeme, line: tok.line };
      }
      if (tok.lexeme === 'sach' || tok.lexeme === 'jhooth') {
        consume();
        return { kind: 'Literal', literalType: 'sach_jhooth', value: tok.lexeme === 'sach', raw: tok.lexeme, line: tok.line };
      }
      if (tok.type === 'IDENTIFIER') {
        consume();
        if (peek() && peek().lexeme === '[') {
          consume();
          const indexExpr = parseExpr();
          if (peek() && peek().lexeme === ']') consume();
          return { kind: 'ArrayAccess', name: tok.lexeme, index: indexExpr, line: tok.line };
        }
        return { kind: 'Identifier', name: tok.lexeme, line: tok.line };
      }
      consume();
      return { kind: 'Literal', literalType: 'ank', value: 0, raw: tok.lexeme, line: tok.line };
    }

    return parseExpr();
  }

  function parseConditionTokens(toks) {
    // Split by 'ate' and 'jan' at top paren level
    const clauses = [];
    const ops = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < toks.length; i++) {
      const l = toks[i].lexeme;
      if (l === '(') depth++;
      else if (l === ')') depth--;
      else if (depth === 0 && (l === 'ate' || l === 'jan')) {
        clauses.push(toks.slice(start, i));
        ops.push(l);
        start = i + 1;
      }
    }
    clauses.push(toks.slice(start));

    function parseRel(clauseToks) {
      let d = 0;
      let relIdx = -1;
      const relOps = new Set(['>', '<', '>=', '<=', '!=', '==']);
      for (let i = 0; i < clauseToks.length; i++) {
        const l = clauseToks[i].lexeme;
        if (l === '(') d++;
        else if (l === ')') d--;
        else if (d === 0 && relOps.has(l)) {
          relIdx = i;
          break;
        }
      }
      if (relIdx === -1) {
        const expr = parseExpressionTokens(clauseToks);
        return { kind: 'RelExpr', op: '!=', left: expr, right: { kind: 'Literal', literalType: 'ank', value: 0, raw: '0', line: expr.line }, line: expr.line };
      }
      const left = parseExpressionTokens(clauseToks.slice(0, relIdx));
      const right = parseExpressionTokens(clauseToks.slice(relIdx + 1));
      return { kind: 'RelExpr', op: clauseToks[relIdx].lexeme, left, right, line: clauseToks[relIdx].line };
    }

    let node = parseRel(clauses[0]);
    for (let i = 0; i < ops.length; i++) {
      const right = parseRel(clauses[i + 1]);
      node = { kind: 'LogicalExpr', op: ops[i], left: node, right, line: right.line };
    }
    return node;
  }

  function buildAST(tokens, lines) {
    const tokensByLine = new Map();
    for (const tok of tokens) {
      if (!tokensByLine.has(tok.line)) tokensByLine.set(tok.line, []);
      tokensByLine.get(tok.line).push(tok);
    }

    const lineRecords = [];
    for (let idx = 0; idx < lines.length; idx++) {
      const lineNum = idx + 1;
      const lineToks = tokensByLine.get(lineNum);
      if (!lineToks || lineToks.length === 0) continue;
      const raw = lines[idx];
      const indent = raw.search(/\S/);
      lineRecords.push({ lineNum, indent: indent < 0 ? 0 : indent, tokens: lineToks });
    }

    function stripTerminator(toks) {
      if (toks.length > 0 && toks[toks.length - 1].type === 'TERMINATOR') {
        return toks.slice(0, -1);
      }
      return toks;
    }

    function parseStatement(rec) {
      const toks = stripTerminator(rec.tokens);
      const line = rec.lineNum;
      if (toks.length === 0) return null;
      const first = toks[0];

      // Variable or Array Declaration: [chal] T id [= E | [num]]
      if (first.lexeme === 'chal' || DATA_TYPES_SET.has(first.lexeme)) {
        let idx = 0;
        let isMutable = false;
        if (toks[idx].lexeme === 'chal') { isMutable = true; idx++; }
        const dataType = toks[idx] ? toks[idx].lexeme : 'ank';
        idx++;
        const name = toks[idx] ? toks[idx].lexeme : 'unknown';
        idx++;
        if (toks[idx] && toks[idx].lexeme === '[') {
          const sizeTok = toks[idx + 1];
          const size = sizeTok ? parseInt(sizeTok.lexeme, 10) : 0;
          return { kind: 'ArrayDecl', dataType, isMutable, name, size, line };
        }
        let init = null;
        if (toks[idx] && toks[idx].lexeme === '=') {
          init = parseExpressionTokens(toks.slice(idx + 1));
        }
        return { kind: 'VarDecl', dataType, isMutable, name, init, line };
      }

      if (first.lexeme === 'chhapo') {
        return { kind: 'PrintStmt', expr: parseExpressionTokens(toks.slice(1)), line };
      }

      if (first.lexeme === 'pucho') {
        return { kind: 'InputStmt', name: toks[1] ? toks[1].lexeme : 'unknown', line };
      }

      if (first.lexeme === 'vapasi') {
        return { kind: 'ReturnStmt', expr: parseExpressionTokens(toks.slice(1)), line };
      }

      if (first.type === 'IDENTIFIER') {
        if (toks[1] && toks[1].lexeme === '[') {
          const closeIdx = toks.findIndex((t, i) => i > 1 && t.lexeme === ']');
          const eqIdx = toks.findIndex((t, i) => i > closeIdx && t.lexeme === '=');
          const indexExpr = parseExpressionTokens(toks.slice(2, closeIdx));
          const valueExpr = parseExpressionTokens(toks.slice(eqIdx + 1));
          return { kind: 'ArrayAssign', name: first.lexeme, index: indexExpr, value: valueExpr, line };
        }
        if (toks[1] && toks[1].lexeme === '=') {
          return { kind: 'AssignStmt', name: first.lexeme, value: parseExpressionTokens(toks.slice(2)), line };
        }
      }

      return { kind: 'UnknownStmt', raw: toks.map(t => t.lexeme).join(' '), line };
    }

    function extractParenContent(toks) {
      const open = toks.findIndex(t => t.lexeme === '(');
      let close = -1;
      for (let i = toks.length - 1; i >= 0; i--) {
        if (toks[i].lexeme === ')') { close = i; break; }
      }
      if (open !== -1 && close > open) return toks.slice(open + 1, close);
      return [];
    }

    function parseBlock(startIdx, minIndent) {
      const stmts = [];
      let i = startIdx;

      while (i < lineRecords.length) {
        const rec = lineRecords[i];
        const first = rec.tokens[0].lexeme;

        if (first === 'shuru') { i++; continue; }
        if (first === 'khatam') { i++; break; }
        if (rec.indent < minIndent) break;

        if (first === 'je') {
          const condToks = extractParenContent(rec.tokens);
          const cond = parseConditionTokens(condToks);
          const headerIndent = rec.indent;
          const bodyRes = parseIndentedBody(i + 1, headerIndent);
          i = bodyRes.nextIdx;

          const elifBranches = [];
          let elseBody = [];

          while (i < lineRecords.length && lineRecords[i].indent === headerIndent && lineRecords[i].tokens[0].lexeme === 'nahin_ta_je') {
            const elifCond = parseConditionTokens(extractParenContent(lineRecords[i].tokens));
            const elifBodyRes = parseIndentedBody(i + 1, headerIndent);
            elifBranches.push({ condition: elifCond, body: elifBodyRes.stmts, line: lineRecords[i].lineNum });
            i = elifBodyRes.nextIdx;
          }

          if (i < lineRecords.length && lineRecords[i].indent === headerIndent && lineRecords[i].tokens[0].lexeme === 'nahin_ta') {
            const elseRes = parseIndentedBody(i + 1, headerIndent);
            elseBody = elseRes.stmts;
            i = elseRes.nextIdx;
          }

          stmts.push({ kind: 'IfStmt', condition: cond, thenBody: bodyRes.stmts, elifBranches, elseBody, line: rec.lineNum });
          continue;
        }

        if (first === 'jadon_tak') {
          const cond = parseConditionTokens(extractParenContent(rec.tokens));
          const bodyRes = parseIndentedBody(i + 1, rec.indent);
          i = bodyRes.nextIdx;
          stmts.push({ kind: 'WhileStmt', condition: cond, body: bodyRes.stmts, line: rec.lineNum });
          continue;
        }

        if (first === 'kamm') {
          const fnName = rec.tokens[1] ? rec.tokens[1].lexeme : 'fn';
          const paramToks = extractParenContent(rec.tokens);
          const params = [];
          for (let p = 0; p < paramToks.length; p++) {
            if (DATA_TYPES_SET.has(paramToks[p].lexeme) && paramToks[p + 1]) {
              params.push({ dataType: paramToks[p].lexeme, name: paramToks[p + 1].lexeme, line: rec.lineNum });
              p++;
            }
          }
          const bodyRes = parseIndentedBody(i + 1, rec.indent);
          i = bodyRes.nextIdx;
          stmts.push({ kind: 'FuncDecl', name: fnName, params, body: bodyRes.stmts, line: rec.lineNum });
          continue;
        }

        const stmt = parseStatement(rec);
        if (stmt) stmts.push(stmt);
        i++;
      }

      return { stmts, nextIdx: i };
    }

    function parseIndentedBody(startIdx, headerIndent) {
      if (startIdx >= lineRecords.length) return { stmts: [], nextIdx: startIdx };
      const firstRec = lineRecords[startIdx];
      if (firstRec.indent <= headerIndent || firstRec.tokens[0].lexeme === 'khatam') {
        return { stmts: [], nextIdx: startIdx };
      }
      return parseBlock(startIdx, firstRec.indent);
    }

    const bodyRes = parseBlock(0, 0);
    return { kind: 'Program', body: bodyRes.stmts };
  }

  function astToVisualTree(ast) {
    function nodeToTree(n) {
      if (!n) return { label: 'null', children: [] };
      switch (n.kind) {
        case 'Program':
          return { label: 'Program (shuru..khatam)', children: n.body.map(nodeToTree) };
        case 'VarDecl':
          return {
            label: `VarDecl: ${n.dataType} ${n.name}`,
            children: n.init ? [nodeToTree(n.init)] : []
          };
        case 'ArrayDecl':
          return { label: `ArrayDecl: ${n.dataType} ${n.name}[${n.size}]`, children: [] };
        case 'AssignStmt':
          return { label: `Assign: ${n.name} =`, children: [nodeToTree(n.value)] };
        case 'ArrayAssign':
          return { label: `ArrayAssign: ${n.name}[] =`, children: [nodeToTree(n.index), nodeToTree(n.value)] };
        case 'PrintStmt':
          return { label: 'Print (chhapo)', children: [nodeToTree(n.expr)] };
        case 'InputStmt':
          return { label: `Input (pucho ${n.name})`, children: [] };
        case 'ReturnStmt':
          return { label: 'Return (vapasi)', children: [nodeToTree(n.expr)] };
        case 'IfStmt': {
          const ch = [{ label: 'Condition', children: [nodeToTree(n.condition)] }, { label: 'Then', children: n.thenBody.map(nodeToTree) }];
          n.elifBranches.forEach(eb => ch.push({ label: 'Elif', children: [nodeToTree(eb.condition), ...eb.body.map(nodeToTree)] }));
          if (n.elseBody.length > 0) ch.push({ label: 'Else', children: n.elseBody.map(nodeToTree) });
          return { label: 'If (je)', children: ch };
        }
        case 'WhileStmt':
          return {
            label: 'While (jadon_tak)',
            children: [{ label: 'Condition', children: [nodeToTree(n.condition)] }, { label: 'Body', children: n.body.map(nodeToTree) }]
          };
        case 'FuncDecl':
          return {
            label: `Func: ${n.name}(${n.params.map(p => `${p.dataType} ${p.name}`).join(', ')})`,
            children: n.body.map(nodeToTree)
          };
        case 'BinaryExpr':
        case 'RelExpr':
        case 'LogicalExpr':
          return { label: n.op, children: [nodeToTree(n.left), nodeToTree(n.right)] };
        case 'ArrayAccess':
          return { label: `${n.name}[]`, children: [nodeToTree(n.index)] };
        case 'Identifier':
          return { label: n.name, children: [] };
        case 'Literal':
          return { label: String(n.raw), children: [] };
        default:
          return { label: n.kind || 'Node', children: [] };
      }
    }
    return nodeToTree(ast);
  }

  return {
    EPS,
    EOF,
    LL1_GRAMMAR,
    LR_GRAMMAR,
    OP_GRAMMAR,
    OP_PREC_SYMBOLS,
    OP_PREC_TABLE,
    mapTokensForParser,
    computeFirstAndFollow,
    buildLL1Table,
    runLL1Parser,
    runRecursiveDescent,
    runOperatorPrecedence,
    buildLR0Automaton,
    buildLR1Automaton,
    buildLRTable,
    runLRParser,
    buildAST,
    astToVisualTree
  };
});
