/**
 * PunjabiLang Phase 2: Syntax Analyzer & AST Builder
 * Preserves all Top-Down (Recursive Descent, LL(1)) and Bottom-Up
 * (Operator Precedence, LR(0), SLR(1), CLR(1), LALR(1)) parsers,
 * covering functions and calls, all loops (jadon_tak, karo, har), chuno,
 * roko/agla, arrays, and full expressions (arithmetic, relational, ate/jan/na).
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
      'P', 'SL', 'S', 'B', 'S_decl', 'S_id', 'S_ret', 'S_else', 'S_range', 'S_tak', 'CASE', 'CL',
      'K', 'T', 'PL', 'PL2', 'AL', 'AL2', 'E', 'E2', 'A', 'A2', 'N', 'C',
      'C2', 'X', 'X2', 'M', 'M2', 'U', 'F', 'F_id', 'R'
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
      { lhs: 'S', rhs: ['vapasi', 'S_ret'] },
      { lhs: 'S', rhs: ['roko', 'mukya'] },
      { lhs: 'S', rhs: ['agla', 'mukya'] },
      { lhs: 'S', rhs: ['je', '(', 'E', ')', ':', 'B', 'S_else'] },
      { lhs: 'S', rhs: ['jadon_tak', '(', 'E', ')', ':', 'B'] },
      { lhs: 'S', rhs: ['karo', ':', 'B', 'jadon_tak', '(', 'E', ')', 'mukya'] },
      { lhs: 'S', rhs: ['har', 'id', 'vich', 'E', 'S_range', ':', 'B'] },
      { lhs: 'S', rhs: ['chuno', '(', 'E', ')', ':', 'INDENT', 'CASE', 'CL', 'DEDENT'] },
      { lhs: 'S', rhs: ['kamm', 'id', '(', 'PL', ')', ':', 'B'] },

      { lhs: 'B', rhs: ['INDENT', 'S', 'SL', 'DEDENT'] },

      { lhs: 'S_decl', rhs: ['=', 'E', 'mukya'] },
      { lhs: 'S_decl', rhs: ['[', 'num', ']', 'mukya'] },
      { lhs: 'S_decl', rhs: ['mukya'] },

      { lhs: 'S_id', rhs: ['=', 'E', 'mukya'] },
      { lhs: 'S_id', rhs: ['[', 'E', ']', '=', 'E', 'mukya'] },
      { lhs: 'S_id', rhs: ['(', 'AL', ')', 'mukya'] },

      { lhs: 'S_ret', rhs: ['E', 'mukya'] },
      { lhs: 'S_ret', rhs: ['mukya'] },

      { lhs: 'S_else', rhs: ['nahin_ta_je', '(', 'E', ')', ':', 'B', 'S_else'] },
      { lhs: 'S_else', rhs: ['nahin_ta', ':', 'B'] },
      { lhs: 'S_else', rhs: [EPS] },

      { lhs: 'S_range', rhs: ['ton', 'E', 'S_tak'] },
      { lhs: 'S_range', rhs: ['tak', 'E'] },
      { lhs: 'S_range', rhs: [EPS] },
      { lhs: 'S_tak', rhs: ['tak'] },
      { lhs: 'S_tak', rhs: [EPS] },

      { lhs: 'CASE', rhs: ['surat', 'K', ':', 'B'] },
      { lhs: 'CL', rhs: ['CASE', 'CL'] },
      { lhs: 'CL', rhs: ['hor', ':', 'B'] },
      { lhs: 'CL', rhs: [EPS] },
      { lhs: 'K', rhs: ['num'] },
      { lhs: 'K', rhs: ['-', 'num'] },
      { lhs: 'K', rhs: ['chr'] },

      { lhs: 'T', rhs: ['ank'] },
      { lhs: 'T', rhs: ['dasham'] },
      { lhs: 'T', rhs: ['likhat'] },
      { lhs: 'T', rhs: ['akhar'] },
      { lhs: 'T', rhs: ['sach_jhooth'] },

      { lhs: 'PL', rhs: ['T', 'id', 'PL2'] },
      { lhs: 'PL', rhs: [EPS] },
      { lhs: 'PL2', rhs: [',', 'T', 'id', 'PL2'] },
      { lhs: 'PL2', rhs: [EPS] },

      { lhs: 'AL', rhs: ['E', 'AL2'] },
      { lhs: 'AL', rhs: [EPS] },
      { lhs: 'AL2', rhs: [',', 'E', 'AL2'] },
      { lhs: 'AL2', rhs: [EPS] },

      { lhs: 'E', rhs: ['A', 'E2'] },
      { lhs: 'E2', rhs: ['jan', 'A', 'E2'] },
      { lhs: 'E2', rhs: [EPS] },
      { lhs: 'A', rhs: ['N', 'A2'] },
      { lhs: 'A2', rhs: ['ate', 'N', 'A2'] },
      { lhs: 'A2', rhs: [EPS] },
      { lhs: 'N', rhs: ['na', 'N'] },
      { lhs: 'N', rhs: ['C'] },
      { lhs: 'C', rhs: ['X', 'C2'] },
      { lhs: 'C2', rhs: ['R', 'X'] },
      { lhs: 'C2', rhs: [EPS] },

      { lhs: 'X', rhs: ['M', 'X2'] },
      { lhs: 'X2', rhs: ['+', 'M', 'X2'] },
      { lhs: 'X2', rhs: ['-', 'M', 'X2'] },
      { lhs: 'X2', rhs: [EPS] },
      { lhs: 'M', rhs: ['U', 'M2'] },
      { lhs: 'M2', rhs: ['*', 'U', 'M2'] },
      { lhs: 'M2', rhs: ['/', 'U', 'M2'] },
      { lhs: 'M2', rhs: ['%', 'U', 'M2'] },
      { lhs: 'M2', rhs: [EPS] },
      { lhs: 'U', rhs: ['-', 'U'] },
      { lhs: 'U', rhs: ['F'] },

      { lhs: 'F', rhs: ['(', 'E', ')'] },
      { lhs: 'F', rhs: ['id', 'F_id'] },
      { lhs: 'F', rhs: ['num'] },
      { lhs: 'F', rhs: ['str'] },
      { lhs: 'F', rhs: ['chr'] },
      { lhs: 'F', rhs: ['sach'] },
      { lhs: 'F', rhs: ['jhooth'] },
      { lhs: 'F_id', rhs: ['[', 'E', ']'] },
      { lhs: 'F_id', rhs: ['(', 'AL', ')'] },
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
    nonTerminals: [
      "P'", 'P', 'SL', 'S', 'IF', 'B', 'RG', 'CL', 'CASE', 'K', 'T', 'PL',
      'AL', 'E', 'A', 'N', 'C', 'X', 'M', 'U', 'F', 'R'
    ],
    productions: [
      { lhs: "P'", rhs: ['P'] },
      { lhs: 'P', rhs: ['shuru', 'SL', 'khatam'] },
      { lhs: 'P', rhs: ['shuru', 'khatam'] },
      { lhs: 'P', rhs: ['S'] },
      { lhs: 'SL', rhs: ['SL', 'S'] },
      { lhs: 'SL', rhs: ['S'] },

      { lhs: 'S', rhs: ['T', 'id', '=', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['T', 'id', '[', 'num', ']', 'mukya'] },
      { lhs: 'S', rhs: ['T', 'id', 'mukya'] },
      { lhs: 'S', rhs: ['chal', 'T', 'id', '=', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['chal', 'T', 'id', '[', 'num', ']', 'mukya'] },
      { lhs: 'S', rhs: ['chal', 'T', 'id', 'mukya'] },
      { lhs: 'S', rhs: ['id', '=', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['id', '[', 'E', ']', '=', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['id', '(', 'AL', ')', 'mukya'] },
      { lhs: 'S', rhs: ['id', '(', ')', 'mukya'] },
      { lhs: 'S', rhs: ['chhapo', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['pucho', 'id', 'mukya'] },
      { lhs: 'S', rhs: ['vapasi', 'E', 'mukya'] },
      { lhs: 'S', rhs: ['vapasi', 'mukya'] },
      { lhs: 'S', rhs: ['roko', 'mukya'] },
      { lhs: 'S', rhs: ['agla', 'mukya'] },
      { lhs: 'S', rhs: ['IF'] },
      { lhs: 'S', rhs: ['IF', 'nahin_ta', ':', 'B'] },
      { lhs: 'S', rhs: ['jadon_tak', '(', 'E', ')', ':', 'B'] },
      { lhs: 'S', rhs: ['karo', ':', 'B', 'jadon_tak', '(', 'E', ')', 'mukya'] },
      { lhs: 'S', rhs: ['har', 'id', 'vich', 'RG', ':', 'B'] },
      { lhs: 'S', rhs: ['chuno', '(', 'E', ')', ':', 'INDENT', 'CL', 'DEDENT'] },
      { lhs: 'S', rhs: ['chuno', '(', 'E', ')', ':', 'INDENT', 'CL', 'hor', ':', 'B', 'DEDENT'] },
      { lhs: 'S', rhs: ['kamm', 'id', '(', 'PL', ')', ':', 'B'] },
      { lhs: 'S', rhs: ['kamm', 'id', '(', ')', ':', 'B'] },

      { lhs: 'IF', rhs: ['je', '(', 'E', ')', ':', 'B'] },
      { lhs: 'IF', rhs: ['IF', 'nahin_ta_je', '(', 'E', ')', ':', 'B'] },
      { lhs: 'B', rhs: ['INDENT', 'SL', 'DEDENT'] },
      { lhs: 'RG', rhs: ['E'] },
      { lhs: 'RG', rhs: ['E', 'ton', 'E'] },
      { lhs: 'RG', rhs: ['E', 'ton', 'E', 'tak'] },
      { lhs: 'RG', rhs: ['E', 'tak', 'E'] },
      { lhs: 'CL', rhs: ['CL', 'CASE'] },
      { lhs: 'CL', rhs: ['CASE'] },
      { lhs: 'CASE', rhs: ['surat', 'K', ':', 'B'] },
      { lhs: 'K', rhs: ['num'] },
      { lhs: 'K', rhs: ['-', 'num'] },
      { lhs: 'K', rhs: ['chr'] },

      { lhs: 'T', rhs: ['ank'] },
      { lhs: 'T', rhs: ['dasham'] },
      { lhs: 'T', rhs: ['likhat'] },
      { lhs: 'T', rhs: ['akhar'] },
      { lhs: 'T', rhs: ['sach_jhooth'] },

      { lhs: 'PL', rhs: ['PL', ',', 'T', 'id'] },
      { lhs: 'PL', rhs: ['T', 'id'] },
      { lhs: 'AL', rhs: ['AL', ',', 'E'] },
      { lhs: 'AL', rhs: ['E'] },

      { lhs: 'E', rhs: ['E', 'jan', 'A'] },
      { lhs: 'E', rhs: ['A'] },
      { lhs: 'A', rhs: ['A', 'ate', 'N'] },
      { lhs: 'A', rhs: ['N'] },
      { lhs: 'N', rhs: ['na', 'N'] },
      { lhs: 'N', rhs: ['C'] },
      { lhs: 'C', rhs: ['X', 'R', 'X'] },
      { lhs: 'C', rhs: ['X'] },

      { lhs: 'X', rhs: ['X', '+', 'M'] },
      { lhs: 'X', rhs: ['X', '-', 'M'] },
      { lhs: 'X', rhs: ['M'] },
      { lhs: 'M', rhs: ['M', '*', 'U'] },
      { lhs: 'M', rhs: ['M', '/', 'U'] },
      { lhs: 'M', rhs: ['M', '%', 'U'] },
      { lhs: 'M', rhs: ['U'] },
      { lhs: 'U', rhs: ['-', 'U'] },
      { lhs: 'U', rhs: ['F'] },

      { lhs: 'F', rhs: ['(', 'E', ')'] },
      { lhs: 'F', rhs: ['id'] },
      { lhs: 'F', rhs: ['id', '[', 'E', ']'] },
      { lhs: 'F', rhs: ['id', '(', 'AL', ')'] },
      { lhs: 'F', rhs: ['id', '(', ')'] },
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

  // INDENT / DEDENT are layout tokens: PunjabiLang blocks are marked by
  // indentation, so mapTokensForParser() inserts them before parsing. Every
  // parser therefore sees real block structure.
  function insertLayoutTokens(mapped) {
    const out = [];
    let levels = null; // stack of open indentation columns; levels[0] is the program level
    let prev = null;
    const layout = (terminal, tok) => out.push({
      terminal, lexeme: terminal, type: 'LAYOUT', line: tok.line, column: tok.column
    });

    for (const tok of mapped) {
      const startsStatement = !prev ||
        (tok.line !== prev.line && ['shuru', 'mukya', ':'].includes(prev.terminal));
      if (tok.terminal === 'khatam') {
        while (levels && levels.length > 1) { levels.pop(); layout('DEDENT', tok); }
      } else if (startsStatement && tok.terminal !== 'shuru') {
        if (!levels) {
          levels = [tok.column];
        } else if (tok.column > levels[levels.length - 1]) {
          levels.push(tok.column);
          layout('INDENT', tok);
        } else {
          while (levels.length > 1 && tok.column < levels[levels.length - 1]) {
            levels.pop();
            layout('DEDENT', tok);
          }
          if (tok.column !== levels[levels.length - 1]) layout('BAD_INDENT', tok);
        }
      }
      out.push(tok);
      prev = tok;
    }
    while (levels && levels.length > 1) { levels.pop(); layout('DEDENT', prev); }
    return out;
  }

  function mapTokensForParser(tokens) {
    return insertLayoutTokens(tokens.map((tok) => {
      let terminal = tok.lexeme;
      if (tok.type === 'IDENTIFIER') terminal = 'id';
      else if (tok.type === 'NUMBER') terminal = 'num';
      else if (tok.type === 'STRING') terminal = 'str';
      else if (tok.type === 'CHAR') terminal = 'chr';
      return { terminal, lexeme: tok.lexeme, type: tok.type, line: tok.line, column: tok.column };
    }));
  }

  // One readable message shared by all parsers.
  function describeSyntaxError(input, ip, expected) {
    const cur = input[ip];
    const prev = input[ip - 1];
    const where = cur.line || (prev && prev.line) || 1;
    if (cur.terminal === 'BAD_INDENT') return `Line ${where}: indentation does not match any open block`;
    if (expected.length === 1 && expected[0] === 'INDENT') {
      return `Line ${prev ? prev.line : where}: expected an indented block on the next line after ':'`;
    }
    if (cur.terminal === 'INDENT') return `Line ${where}: unexpected indentation`;
    if (expected.includes('mukya') && prev && cur.line !== prev.line) {
      return `Line ${prev.line}: missing 'mukya' at the end of the statement`;
    }
    const found = cur.terminal === EOF ? 'end of program'
      : cur.terminal === 'DEDENT' ? 'end of block' : `'${cur.lexeme}'`;
    const names = { id: 'identifier', num: 'number', str: 'string', chr: 'character', INDENT: 'indented block', DEDENT: 'end of block', [EOF]: 'end of program' };
    const list = expected.slice(0, 8).map(t => names[t] || `'${t}'`).join(', ');
    return `Line ${where}: unexpected ${found}${list ? `; expected ${list}${expected.length > 8 ? ', ...' : ''}` : ''}`;
  }

  const MAX_PARSE_STEPS = 50000;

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

    while (stack.length > 0 && guard++ < MAX_PARSE_STEPS) {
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
          errorMsg = describeSyntaxError(input, ip, Object.keys(table[top] || {}));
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
        errorMsg = describeSyntaxError(input, ip, [top]);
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
        errorMsg = describeSyntaxError(input, ip, Object.keys(table[nt] || {}));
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
            errorMsg = describeSyntaxError(input, ip, [sym]);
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
      errorMsg = describeSyntaxError(input, ip, [EOF]);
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
      { lhs: 'E', rhs: ['E', '%', 'E'] },
      { lhs: 'E', rhs: ['(', 'E', ')'] },
      { lhs: 'E', rhs: ['id'] }
    ]
  };

  const OP_PREC_SYMBOLS = ['id', '+', '-', '*', '/', '%', '(', ')', '$'];
  const OP_PREC_TABLE = {
    id:  { id: '—',  '+': '·>', '-': '·>', '*': '·>', '/': '·>', '%': '·>', '(': '—',  ')': '·>', '$': '·>' },
    '+': { id: '<·', '+': '·>', '-': '·>', '*': '<·', '/': '<·', '%': '<·', '(': '<·', ')': '·>', '$': '·>' },
    '-': { id: '<·', '+': '·>', '-': '·>', '*': '<·', '/': '<·', '%': '<·', '(': '<·', ')': '·>', '$': '·>' },
    '*': { id: '<·', '+': '·>', '-': '·>', '*': '·>', '/': '·>', '%': '·>', '(': '<·', ')': '·>', '$': '·>' },
    '/': { id: '<·', '+': '·>', '-': '·>', '*': '·>', '/': '·>', '%': '·>', '(': '<·', ')': '·>', '$': '·>' },
    '%': { id: '<·', '+': '·>', '-': '·>', '*': '·>', '/': '·>', '%': '·>', '(': '<·', ')': '·>', '$': '·>' },
    '(': { id: '<·', '+': '<·', '-': '<·', '*': '<·', '/': '<·', '%': '<·', '(': '<·', ')': '=',  '$': '—' },
    ')': { id: '—',  '+': '·>', '-': '·>', '*': '·>', '/': '·>', '%': '·>', '(': '—',  ')': '·>', '$': '·>' },
    '$': { id: '<·', '+': '<·', '-': '<·', '*': '<·', '/': '<·', '%': '<·', '(': '<·', ')': '—',  '$': 'ACC' }
  };

  // This parser handles arithmetic only, so it demonstrates the first
  // assignment whose right-hand side is made entirely of supported tokens.
  function extractExpressionTokens(mappedTokens) {
    const opTerms = new Set(['id', 'num', '+', '-', '*', '/', '%', '(', ')']);
    for (let i = 0; i < mappedTokens.length; i++) {
      if (mappedTokens[i].terminal !== '=') continue;
      const expr = [];
      let j = i + 1;
      while (j < mappedTokens.length && mappedTokens[j].terminal !== 'mukya') expr.push(mappedTokens[j++]);
      const supported = expr.length > 0 && expr.every((t, k) => {
        const before = k > 0 ? expr[k - 1].terminal : null;
        const isCall = t.terminal === '(' && before === 'id';
        const isUnary = t.terminal === '-' && !['id', 'num', ')'].includes(before);
        return opTerms.has(t.terminal) && !isCall && !isUnary;
      });
      if (supported) {
        return expr.map(t => ({ terminal: t.terminal === 'num' ? 'id' : t.terminal, lexeme: t.lexeme }));
      }
    }
    return [{ terminal: 'id', lexeme: 'x' }, { terminal: '+', lexeme: '+' }, { terminal: 'id', lexeme: '10' }];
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
          ['+', '-', '*', '/', '%'].includes(stack[stack.length - 2].sym) &&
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

  // The grammar never changes, so each LR table is built once.
  const lrTableCache = {};

  function runLRParser(method, mappedTokens) {
    const grammar = LR_GRAMMAR;
    const ff = computeFirstAndFollow(grammar);
    if (!lrTableCache[method]) lrTableCache[method] = buildLRTable(method, grammar, ff);
    const lrData = lrTableCache[method];

    const input = [...mappedTokens, { terminal: EOF, lexeme: EOF }];
    const stateStack = [0];
    const nodeStack = [];
    const steps = [];
    let ip = 0;
    let accepted = false;
    let errorMsg = null;
    let guard = 0;

    while (guard++ < MAX_PARSE_STEPS) {
      const curState = stateStack[stateStack.length - 1];
      const cur = input[ip];
      const cell = lrData.action[curState][cur.terminal];
      const stackStr = stateStack.map((s, idx) => idx === 0 ? `${s}` : `${nodeStack[idx - 1].sym} ${s}`).join(' ');
      const inputStr = input.slice(ip).map(x => x.terminal).join(' ');

      if (!cell) {
        errorMsg = describeSyntaxError(input, ip, Object.keys(lrData.action[curState]));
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
  // Structured AST Builder (recursive descent over the same layout tokens)
  // =========================================================================
  const DATA_TYPES_SET = new Set(['ank', 'dasham', 'likhat', 'akhar', 'sach_jhooth']);
  const REL_OPS_SET = new Set(['>', '<', '>=', '<=', '!=', '==']);

  // Call this only after a parser has accepted the program; it throws on
  // source that does not match the grammar.
  function buildAST(tokens) {
    const toks = mapTokensForParser(tokens);
    let pos = 0;

    const at = (terminal, ahead) => {
      const t = toks[pos + (ahead || 0)];
      return Boolean(t) && t.terminal === terminal;
    };
    function next() { return toks[pos++]; }
    function accept(terminal) { return at(terminal) ? next() : null; }
    function expect(terminal) {
      if (at(terminal)) return next();
      throw new Error(describeSyntaxError([...toks, { terminal: EOF, lexeme: EOF }], Math.min(pos, toks.length), [terminal]));
    }

    // Expressions, lowest to highest precedence:
    // jan < ate < na < relational < + - < * / % < unary -
    function leftAssoc(ops, kind, operand) {
      let left = operand();
      while (toks[pos] && ops.includes(toks[pos].terminal)) {
        const op = next();
        left = { kind, op: op.lexeme, left, right: operand(), line: op.line };
      }
      return left;
    }
    function parseExpr() { return leftAssoc(['jan'], 'LogicalExpr', parseAnd); }
    function parseAnd() { return leftAssoc(['ate'], 'LogicalExpr', parseNot); }
    function parseNot() {
      const op = accept('na');
      return op ? { kind: 'UnaryExpr', op: 'na', operand: parseNot(), line: op.line } : parseRelation();
    }
    function parseRelation() {
      const left = parseSum();
      if (!toks[pos] || !REL_OPS_SET.has(toks[pos].terminal)) return left;
      const op = next();
      return { kind: 'RelExpr', op: op.lexeme, left, right: parseSum(), line: op.line };
    }
    function parseSum() { return leftAssoc(['+', '-'], 'BinaryExpr', parseProduct); }
    function parseProduct() { return leftAssoc(['*', '/', '%'], 'BinaryExpr', parseUnary); }
    function parseUnary() {
      const op = accept('-');
      if (!op) return parseFactor();
      if (at('num')) return numberLiteral(next(), '-');
      return { kind: 'UnaryExpr', op: '-', operand: parseUnary(), line: op.line };
    }
    function numberLiteral(tok, sign) {
      const raw = (sign || '') + tok.lexeme;
      return { kind: 'Literal', literalType: raw.includes('.') ? 'dasham' : 'ank', value: Number(raw), raw, line: tok.line };
    }
    function parseFactor() {
      if (accept('(')) {
        const inner = parseExpr();
        expect(')');
        return inner;
      }
      if (at('num')) return numberLiteral(next());
      if (at('str')) { const t = next(); return { kind: 'Literal', literalType: 'likhat', value: t.lexeme, raw: t.lexeme, line: t.line }; }
      if (at('chr')) { const t = next(); return { kind: 'Literal', literalType: 'akhar', value: t.lexeme, raw: t.lexeme, line: t.line }; }
      if (at('sach') || at('jhooth')) {
        const t = next();
        return { kind: 'Literal', literalType: 'sach_jhooth', value: t.lexeme === 'sach', raw: t.lexeme, line: t.line };
      }
      const id = expect('id');
      if (at('(')) return parseCall(id);
      if (accept('[')) {
        const index = parseExpr();
        expect(']');
        return { kind: 'ArrayAccess', name: id.lexeme, index, line: id.line };
      }
      return { kind: 'Identifier', name: id.lexeme, line: id.line };
    }
    function parseCall(id) {
      const args = [];
      expect('(');
      if (!at(')')) {
        do { args.push(parseExpr()); } while (accept(','));
      }
      expect(')');
      return { kind: 'CallExpr', name: id.lexeme, args, line: id.line };
    }

    function parseCondition() {
      expect('(');
      const cond = parseExpr();
      expect(')');
      return cond;
    }
    function parseBlock() {
      expect(':');
      expect('INDENT');
      const stmts = [];
      do { stmts.push(parseStatement()); } while (pos < toks.length && !at('DEDENT'));
      expect('DEDENT');
      return stmts;
    }
    function endStatement(node) {
      expect('mukya');
      return node;
    }

    function parseDeclaration() {
      const line = toks[pos].line;
      const isMutable = Boolean(accept('chal'));
      const typeTok = next();
      if (!typeTok || !DATA_TYPES_SET.has(typeTok.terminal)) {
        pos--;
        expect('ank');
      }
      const dataType = typeTok.lexeme;
      const name = expect('id').lexeme;
      if (accept('[')) {
        const size = Number(expect('num').lexeme);
        expect(']');
        return endStatement({ kind: 'ArrayDecl', dataType, isMutable, name, size, line });
      }
      const init = accept('=') ? parseExpr() : null;
      return endStatement({ kind: 'VarDecl', dataType, isMutable, name, init, line });
    }

    function parseStatement() {
      const first = toks[pos] || expect('id');
      const line = first.line;
      if (first.terminal === 'chal' || DATA_TYPES_SET.has(first.terminal)) return parseDeclaration();
      if (first.terminal === 'id') {
        next();
        if (at('(')) return endStatement({ kind: 'CallStmt', call: parseCall(first), line });
        if (accept('[')) {
          const index = parseExpr();
          expect(']');
          expect('=');
          return endStatement({ kind: 'ArrayAssign', name: first.lexeme, index, value: parseExpr(), line });
        }
        expect('=');
        return endStatement({ kind: 'AssignStmt', name: first.lexeme, value: parseExpr(), line });
      }

      next();
      switch (first.terminal) {
        case 'chhapo': return endStatement({ kind: 'PrintStmt', expr: parseExpr(), line });
        case 'pucho': return endStatement({ kind: 'InputStmt', name: expect('id').lexeme, line });
        case 'vapasi': return endStatement({ kind: 'ReturnStmt', expr: at('mukya') ? null : parseExpr(), line });
        case 'roko': return endStatement({ kind: 'BreakStmt', line });
        case 'agla': return endStatement({ kind: 'ContinueStmt', line });
        case 'je': {
          const node = { kind: 'IfStmt', condition: parseCondition(), thenBody: parseBlock(), elifBranches: [], elseBody: [], line };
          while (at('nahin_ta_je')) {
            const branchLine = next().line;
            node.elifBranches.push({ condition: parseCondition(), body: parseBlock(), line: branchLine });
          }
          if (accept('nahin_ta')) node.elseBody = parseBlock();
          return node;
        }
        case 'jadon_tak': return { kind: 'WhileStmt', condition: parseCondition(), body: parseBlock(), line };
        case 'karo': {
          const body = parseBlock();
          expect('jadon_tak');
          return endStatement({ kind: 'DoWhileStmt', body, condition: parseCondition(), line });
        }
        case 'har': {
          const name = expect('id').lexeme;
          expect('vich');
          const from = parseExpr();
          if (accept('ton')) {
            const to = parseExpr();
            accept('tak');
            return { kind: 'ForStmt', name, start: from, end: to, iterable: null, body: parseBlock(), line };
          }
          if (accept('tak')) return { kind: 'ForStmt', name, start: from, end: parseExpr(), iterable: null, body: parseBlock(), line };
          return { kind: 'ForStmt', name, start: null, end: null, iterable: from, body: parseBlock(), line };
        }
        case 'chuno': {
          const node = { kind: 'SwitchStmt', expr: parseCondition(), cases: [], defaultBody: null, line };
          expect(':');
          expect('INDENT');
          do {
            const caseLine = expect('surat').line;
            const sign = accept('-') ? '-' : '';
            const value = at('chr') ? parseFactor() : numberLiteral(expect('num'), sign);
            node.cases.push({ value, body: parseBlock(), line: caseLine });
          } while (at('surat'));
          if (accept('hor')) node.defaultBody = parseBlock();
          expect('DEDENT');
          return node;
        }
        case 'kamm': {
          const name = expect('id').lexeme;
          const params = [];
          expect('(');
          if (!at(')')) {
            do {
              const typeTok = next();
              params.push({ dataType: typeTok.lexeme, name: expect('id').lexeme, line: typeTok.line });
            } while (accept(','));
          }
          expect(')');
          return { kind: 'FuncDecl', name, params, body: parseBlock(), line };
        }
        default:
          pos--;
          throw new Error(describeSyntaxError([...toks, { terminal: EOF, lexeme: EOF }], pos, []));
      }
    }

    const body = [];
    if (accept('shuru')) {
      while (pos < toks.length && !at('khatam')) body.push(parseStatement());
      expect('khatam');
    } else if (toks.length > 0) {
      body.push(parseStatement());
    }
    return { kind: 'Program', body };
  }

  // Short display label for an AST node (shared by the AST and annotated trees).
  function astLabel(n) {
    switch (n.kind) {
      case 'Program': return 'Program (shuru..khatam)';
      case 'VarDecl': return `VarDecl: ${n.dataType} ${n.name}`;
      case 'ArrayDecl': return `ArrayDecl: ${n.dataType} ${n.name}[${n.size}]`;
      case 'AssignStmt': return `Assign: ${n.name} =`;
      case 'ArrayAssign': return `ArrayAssign: ${n.name}[] =`;
      case 'PrintStmt': return 'Print (chhapo)';
      case 'InputStmt': return `Input (pucho ${n.name})`;
      case 'ReturnStmt': return 'Return (vapasi)';
      case 'BreakStmt': return 'Break (roko)';
      case 'ContinueStmt': return 'Continue (agla)';
      case 'CallStmt': return 'Call statement';
      case 'IfStmt': return 'If (je)';
      case 'WhileStmt': return 'While (jadon_tak)';
      case 'DoWhileStmt': return 'Do-While (karo)';
      case 'ForStmt': return `For (har ${n.name})`;
      case 'SwitchStmt': return 'Switch (chuno)';
      case 'FuncDecl': return `Func: ${n.name}(${n.params.map(p => `${p.dataType} ${p.name}`).join(', ')})`;
      case 'CallExpr': return `Call: ${n.name}()`;
      case 'ArrayAccess': return `${n.name}[]`;
      case 'Identifier': return n.name;
      case 'Literal': return String(n.raw);
      case 'Group': return n.label;
      default: return n.op || n.kind || 'Node';
    }
  }

  // Ordered children; multi-part statements use 'Group' nodes as headings.
  function astChildren(n) {
    const group = (label, children) => ({ kind: 'Group', label, children });
    switch (n.kind) {
      case 'Group': return n.children;
      case 'Program':
      case 'FuncDecl': return n.body;
      case 'VarDecl': return n.init ? [n.init] : [];
      case 'AssignStmt': return [n.value];
      case 'ArrayAssign': return [n.index, n.value];
      case 'PrintStmt':
      case 'ReturnStmt': return n.expr ? [n.expr] : [];
      case 'CallStmt': return [n.call];
      case 'CallExpr': return n.args;
      case 'ArrayAccess': return [n.index];
      case 'UnaryExpr': return [n.operand];
      case 'BinaryExpr':
      case 'RelExpr':
      case 'LogicalExpr': return [n.left, n.right];
      case 'IfStmt': return [
        group('Condition', [n.condition]),
        group('Then', n.thenBody),
        ...n.elifBranches.map(b => group('Elif', [b.condition, ...b.body])),
        ...(n.elseBody.length > 0 ? [group('Else', n.elseBody)] : [])
      ];
      case 'WhileStmt': return [group('Condition', [n.condition]), group('Body', n.body)];
      case 'DoWhileStmt': return [group('Body', n.body), group('Condition', [n.condition])];
      case 'ForStmt': return [
        group(n.iterable ? 'Array' : 'Range', n.iterable ? [n.iterable] : [n.start, n.end]),
        group('Body', n.body)
      ];
      case 'SwitchStmt': return [
        group('Value', [n.expr]),
        ...n.cases.map(c => group(`Case ${c.value.raw}`, c.body)),
        ...(n.defaultBody ? [group('Default (hor)', n.defaultBody)] : [])
      ];
      default: return [];
    }
  }

  function astToVisualTree(node) {
    return { label: astLabel(node), children: astChildren(node).map(astToVisualTree) };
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
    astToVisualTree,
    astLabel,
    astChildren
  };
});
