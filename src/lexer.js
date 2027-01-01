/**
 * PunjabiLang Phase 1: Lexical Analyzer
 * Preserves existing PunjabiLang token types, error/warning rules, and symbol pre-pass,
 * and adds dynamic token summary statistics and character-literal support.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PunjabiLexer = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RESERVED_WORDS = new Set([
    'je', 'nahin_ta_je', 'nahin_ta', 'chuno', 'surat', 'hor',
    'jadon_tak', 'har', 'vich', 'ton', 'tak', 'karo', 'roko',
    'agla', 'kamm', 'vapasi', 'chhapo', 'pucho', 'sach', 'jhooth',
    'ate', 'jan', 'na', 'ank', 'dasham', 'likhat', 'akhar',
    'sach_jhooth', 'chal', 'shuru', 'khatam', 'mukya'
  ]);

  const DATA_TYPES = new Set(['ank', 'dasham', 'likhat', 'akhar', 'sach_jhooth']);
  const MULTI_CHAR_OPERATORS = ['>=', '<=', '==', '!='];
  const SINGLE_CHAR_OPERATORS = new Set(['+', '-', '*', '/', '%', '>', '<', '=']);
  const DELIMITERS = new Set(['(', ')', '[', ']', '{', '}', ',', ':', '"', "'"]);
  const NO_TERMINATOR_KEYWORDS = new Set([
    'shuru', 'khatam', 'je', 'nahin_ta_je', 'nahin_ta',
    'chuno', 'surat', 'hor', 'jadon_tak', 'har', 'kamm'
  ]);

  const KEYWORD_DOCS = [
    { kw: 'shuru', cat: 'Program', meaning: 'Start of program', example: 'shuru' },
    { kw: 'khatam', cat: 'Program', meaning: 'End of program', example: 'khatam' },
    { kw: 'mukya', cat: 'Terminator', meaning: 'End of statement (semicolon)', example: 'chal ank x = 10 mukya' },
    { kw: 'chal', cat: 'Modifier', meaning: 'Optional marker for a variable that will change', example: 'chal ank x = 10 mukya' },
    { kw: 'ank', cat: 'Data Type', meaning: 'Integer number (C++: int)', example: 'ank x = 10 mukya' },
    { kw: 'dasham', cat: 'Data Type', meaning: 'Decimal / float number (C++: float)', example: 'dasham r = 0.0 mukya' },
    { kw: 'likhat', cat: 'Data Type', meaning: 'Text / string (C++: string)', example: 'likhat s = "hi" mukya' },
    { kw: 'akhar', cat: 'Data Type', meaning: 'Single character (C++: char)', example: "akhar c = 'a' mukya" },
    { kw: 'sach_jhooth', cat: 'Data Type', meaning: 'Boolean (C++: bool)', example: 'sach_jhooth ok = sach mukya' },
    { kw: 'sach', cat: 'Literal', meaning: 'Boolean true', example: 'ok = sach mukya' },
    { kw: 'jhooth', cat: 'Literal', meaning: 'Boolean false', example: 'ok = jhooth mukya' },
    { kw: 'je', cat: 'Control Flow', meaning: 'if condition', example: 'je (x > y):' },
    { kw: 'nahin_ta_je', cat: 'Control Flow', meaning: 'else if condition', example: 'nahin_ta_je (x == y):' },
    { kw: 'nahin_ta', cat: 'Control Flow', meaning: 'else branch', example: 'nahin_ta:' },
    { kw: 'chuno', cat: 'Control Flow', meaning: 'switch statement', example: 'chuno (choice):' },
    { kw: 'surat', cat: 'Control Flow', meaning: 'switch case branch', example: 'surat 1:' },
    { kw: 'hor', cat: 'Control Flow', meaning: 'switch default branch', example: 'hor:' },
    { kw: 'jadon_tak', cat: 'Loop', meaning: 'while loop', example: 'jadon_tak (x != 0):' },
    { kw: 'har', cat: 'Loop', meaning: 'for-each / for loop', example: 'har i vich 1 ton 10:' },
    { kw: 'vich', cat: 'Loop', meaning: 'in (iteration target)', example: 'har i vich list:' },
    { kw: 'ton', cat: 'Loop', meaning: 'from ... to (range, both ends included)', example: 'har i vich 1 ton 10:' },
    { kw: 'tak', cat: 'Loop', meaning: 'up to (range end, included)', example: 'har i vich 1 tak 10:' },
    { kw: 'karo', cat: 'Loop', meaning: 'do-while; closed by jadon_tak (...) mukya', example: 'karo:' },
    { kw: 'roko', cat: 'Loop', meaning: 'break out of loop or chuno', example: 'roko mukya' },
    { kw: 'agla', cat: 'Loop', meaning: 'continue to next iteration', example: 'agla mukya' },
    { kw: 'kamm', cat: 'Function', meaning: 'Define a function', example: 'kamm jodo(ank a, ank b):' },
    { kw: 'vapasi', cat: 'Function', meaning: 'return value from function', example: 'vapasi a + b mukya' },
    { kw: 'chhapo', cat: 'I/O', meaning: 'print output', example: 'chhapo "hello" mukya' },
    { kw: 'pucho', cat: 'I/O', meaning: 'read user input', example: 'pucho x mukya' },
    { kw: 'ate', cat: 'Logic', meaning: 'Logical AND', example: 'je (a > 0 ate b > 0):' },
    { kw: 'jan', cat: 'Logic', meaning: 'Logical OR', example: 'je (a == 0 jan b == 0):' },
    { kw: 'na', cat: 'Logic', meaning: 'Logical NOT', example: 'je (na ok):' }
  ];

  function levenshtein(a, b) {
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    }
    return dp[m][n];
  }

  function findClosestKeyword(word) {
    let bestWord = null, bestDist = Infinity;
    for (const kw of RESERVED_WORDS) {
      const dist = levenshtein(word, kw);
      const maxAllowed = kw.length <= 4 ? 1 : 2;
      if (dist <= maxAllowed && dist < bestDist) {
        bestDist = dist;
        bestWord = kw;
      }
    }
    return bestWord;
  }

  function computeTokenSummary(tokens, errors) {
    const summary = {
      total: tokens.length,
      keywords: 0,
      identifiers: 0,
      operators: 0,
      constants: 0,
      numbers: 0,
      strings: 0,
      chars: 0,
      booleans: 0,
      delimiters: 0,
      terminators: 0,
      errors: 0,
      warnings: 0
    };

    for (const tok of tokens) {
      if (tok.type === 'KEYWORD') {
        summary.keywords++;
        if (tok.lexeme === 'sach' || tok.lexeme === 'jhooth') {
          summary.booleans++;
        }
      } else if (tok.type === 'IDENTIFIER') {
        summary.identifiers++;
      } else if (tok.type === 'OPERATOR') {
        summary.operators++;
      } else if (tok.type === 'NUMBER') {
        summary.numbers++;
        summary.constants++;
      } else if (tok.type === 'STRING') {
        summary.strings++;
        summary.constants++;
      } else if (tok.type === 'CHAR') {
        summary.chars++;
        summary.constants++;
      } else if (tok.type === 'DELIMITER') {
        summary.delimiters++;
      } else if (tok.type === 'TERMINATOR') {
        summary.terminators++;
      }
    }

    for (const err of errors) {
      if (err.severity === 'error') summary.errors++;
      else if (err.severity === 'warning') summary.warnings++;
    }

    return summary;
  }

  function runPunjabiLexer(source) {
    const tokens = [];
    const errors = [];
    const lines = String(source || '').split(/\r?\n/);

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const lineNum = lineIdx + 1;
      const line = lines[lineIdx];
      let col = 0;

      while (col < line.length) {
        const ch = line[col];
        if (ch === ' ' || ch === '\t') { col++; continue; }
        if (ch === '#') break; // Single-line comment
        const startCol = col + 1;

        // String literal
        if (ch === '"') {
          let endCol = col + 1, closed = false;
          while (endCol < line.length) {
            if (line[endCol] === '\\' && endCol + 1 < line.length) { endCol += 2; continue; }
            if (line[endCol] === '"') { closed = true; endCol++; break; }
            endCol++;
          }
          const lexeme = line.slice(col, endCol);
          if (!closed) {
            errors.push({
              severity: 'error',
              message: `Unterminated string literal: ${lexeme}`,
              line: lineNum,
              column: startCol,
              fix: 'Add a closing double quote (") at the end of the string literal.'
            });
          } else {
            tokens.push({ lexeme, type: 'STRING', line: lineNum, column: startCol });
          }
          col = endCol;
          continue;
        }

        // Character literal ('a' or '\n')
        if (ch === "'") {
          let endCol = col + 1, closed = false;
          while (endCol < line.length) {
            if (line[endCol] === '\\' && endCol + 1 < line.length) { endCol += 2; continue; }
            if (line[endCol] === "'") { closed = true; endCol++; break; }
            endCol++;
          }
          const lexeme = line.slice(col, endCol);
          if (!closed) {
            errors.push({
              severity: 'error',
              message: `Unterminated character literal: ${lexeme}`,
              line: lineNum,
              column: startCol,
              fix: "Add a closing single quote (') at the end of the character literal."
            });
          } else {
            const inner = lexeme.slice(1, -1);
            if (inner.length === 0 || (inner.length > 1 && !(inner.length === 2 && inner[0] === '\\'))) {
              errors.push({
                severity: 'error',
                message: `Invalid character literal: ${lexeme}`,
                line: lineNum,
                column: startCol,
                fix: "Character literal must contain exactly one character, e.g. 'a'."
              });
            } else {
              tokens.push({ lexeme, type: 'CHAR', line: lineNum, column: startCol });
            }
          }
          col = endCol;
          continue;
        }

        // Multi-character operators
        const twoChar = line.slice(col, col + 2);
        if (MULTI_CHAR_OPERATORS.includes(twoChar)) {
          tokens.push({ lexeme: twoChar, type: 'OPERATOR', line: lineNum, column: startCol });
          col += 2;
          continue;
        }

        // Single-character operators
        if (SINGLE_CHAR_OPERATORS.has(ch)) {
          tokens.push({ lexeme: ch, type: 'OPERATOR', line: lineNum, column: startCol });
          col++;
          continue;
        }

        // Delimiters
        if (DELIMITERS.has(ch)) {
          tokens.push({ lexeme: ch, type: 'DELIMITER', line: lineNum, column: startCol });
          col++;
          continue;
        }

        // Numbers (int / float)
        if (/[0-9]/.test(ch)) {
          let endCol = col, hasDot = false;
          while (endCol < line.length) {
            const c = line[endCol];
            if (/[0-9]/.test(c)) endCol++;
            else if (c === '.' && !hasDot && endCol + 1 < line.length && /[0-9]/.test(line[endCol + 1])) {
              hasDot = true; endCol++;
            } else break;
          }
          if (endCol < line.length && /[a-zA-Z_]/.test(line[endCol])) {
            while (endCol < line.length && /[a-zA-Z0-9_]/.test(line[endCol])) endCol++;
            const badLexeme = line.slice(col, endCol);
            errors.push({
              severity: 'error',
              message: `Invalid numeric/identifier token '${badLexeme}'`,
              line: lineNum,
              column: startCol,
              fix: 'Identifiers cannot start with a digit.'
            });
            col = endCol;
            continue;
          }
          tokens.push({ lexeme: line.slice(col, endCol), type: 'NUMBER', line: lineNum, column: startCol });
          col = endCol;
          continue;
        }

        // Identifiers & Reserved Words (maximal munch)
        if (/[a-zA-Z_]/.test(ch)) {
          let endCol = col + 1;
          while (endCol < line.length && /[a-zA-Z0-9_]/.test(line[endCol])) endCol++;
          const lexeme = line.slice(col, endCol);
          let type = 'IDENTIFIER';
          if (lexeme === 'mukya') type = 'TERMINATOR';
          else if (RESERVED_WORDS.has(lexeme)) type = 'KEYWORD';
          tokens.push({ lexeme, type, line: lineNum, column: startCol });
          col = endCol;
          continue;
        }

        // Unknown character
        errors.push({
          severity: 'error',
          message: `Invalid/unknown character '${ch}'`,
          line: lineNum,
          column: startCol,
          fix: `Remove '${ch}' or replace it with a valid PunjabiLang operator or delimiter.`
        });
        col++;
      }
    }

    // Pass 2: Lexical Symbol Preview Table (preserved for Phase 1 compatibility)
    const symbolTable = [];
    const declaredNames = new Set();
    let currentScope = 'global';
    let kammIndent = null;

    const tokensByLine = new Map();
    for (const tok of tokens) {
      if (!tokensByLine.has(tok.line)) tokensByLine.set(tok.line, []);
      tokensByLine.get(tok.line).push(tok);
    }

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const lineNum = lineIdx + 1;
      const rawLine = lines[lineIdx];
      const lineTokens = tokensByLine.get(lineNum) || [];
      if (lineTokens.length === 0) continue;
      const firstTok = lineTokens[0];
      const indent = rawLine.search(/\S/);

      if (currentScope === 'local' && kammIndent !== null && indent <= kammIndent && firstTok.lexeme !== 'kamm') {
        currentScope = 'global';
        kammIndent = null;
      }

      if (firstTok.lexeme === 'kamm' && lineTokens.length >= 2 && lineTokens[1].type === 'IDENTIFIER') {
        const fnName = lineTokens[1].lexeme;
        declaredNames.add(fnName);
        symbolTable.push({ name: fnName, type: 'kamm', scope: 'global', lineDeclared: lineNum, value: 'function' });
        currentScope = 'local';
        kammIndent = indent;

        let i = 2;
        while (i < lineTokens.length && lineTokens[i].lexeme !== ')') {
          const t = lineTokens[i];
          if (t.type === 'KEYWORD' && DATA_TYPES.has(t.lexeme) && i + 1 < lineTokens.length && lineTokens[i + 1].type === 'IDENTIFIER') {
            const paramName = lineTokens[i + 1].lexeme;
            declaredNames.add(paramName);
            symbolTable.push({ name: paramName, type: t.lexeme, scope: 'local', lineDeclared: lineNum, value: 'param' });
            i += 2;
          } else i++;
        }
        continue;
      }

      // The loop variable of 'har i vich ...' is declared by the loop itself
      if (firstTok.lexeme === 'har' && lineTokens[1] && lineTokens[1].type === 'IDENTIFIER') {
        declaredNames.add(lineTokens[1].lexeme);
        symbolTable.push({ name: lineTokens[1].lexeme, type: 'auto', scope: currentScope, lineDeclared: lineNum, value: 'loop variable' });
        continue;
      }

      if (firstTok.lexeme === 'chal' || (firstTok.type === 'KEYWORD' && DATA_TYPES.has(firstTok.lexeme))) {
        let varType = 'auto', nameIdx = 1;
        if (DATA_TYPES.has(firstTok.lexeme)) {
          varType = firstTok.lexeme;
          nameIdx = 1;
        } else if (lineTokens[1] && lineTokens[1].type === 'KEYWORD' && DATA_TYPES.has(lineTokens[1].lexeme)) {
          varType = lineTokens[1].lexeme;
          nameIdx = 2;
        }
        if (lineTokens[nameIdx] && lineTokens[nameIdx].type === 'IDENTIFIER') {
          const varName = lineTokens[nameIdx].lexeme;
          declaredNames.add(varName);
          let valStr = '—';
          const eqIdx = lineTokens.findIndex((t, idx) => idx > nameIdx && t.lexeme === '=');
          if (eqIdx !== -1) {
            const exprTokens = [];
            for (let k = eqIdx + 1; k < lineTokens.length; k++) {
              if (lineTokens[k].type === 'TERMINATOR') break;
              exprTokens.push(lineTokens[k].lexeme);
            }
            if (exprTokens.length > 0) valStr = exprTokens.join(' ');
          }
          symbolTable.push({ name: varName, type: varType, scope: currentScope, lineDeclared: lineNum, value: valStr });
        }
      }
    }

    // Pass 3: Statement-level warnings
    for (const [lineNum, lineTokens] of tokensByLine.entries()) {
      const firstTok = lineTokens[0];
      const lastTok = lineTokens[lineTokens.length - 1];
      const isBlockHeader = NO_TERMINATOR_KEYWORDS.has(firstTok.lexeme) || lastTok.lexeme === ':';
      const hasUnterminatedErrorOnLine = errors.some(e => e.line === lineNum && (e.message.startsWith('Unterminated') || e.message.startsWith('Invalid character')));
      if (!isBlockHeader && !hasUnterminatedErrorOnLine && lastTok.type !== 'TERMINATOR') {
        errors.push({
          severity: 'warning',
          message: `Missing 'mukya' terminator at end of statement`,
          line: lineNum,
          column: lastTok.column + lastTok.lexeme.length,
          fix: `Append 'mukya' to the end of line ${lineNum}.`
        });
      }

      for (const tok of lineTokens) {
        if (tok.type === 'IDENTIFIER' && !declaredNames.has(tok.lexeme)) {
          const closest = findClosestKeyword(tok.lexeme);
          if (closest) {
            errors.push({
              severity: 'warning',
              message: `Unrecognized keyword '${tok.lexeme}'`,
              line: tok.line,
              column: tok.column,
              fix: `Did you mean '${closest}'?`
            });
          }
        }
      }
    }

    errors.sort((a, b) => (a.line - b.line) || (a.column - b.column));
    const summary = computeTokenSummary(tokens, errors);
    return { tokens, errors, symbolTable, tokensByLine, lines, summary };
  }

  return {
    RESERVED_WORDS,
    DATA_TYPES,
    MULTI_CHAR_OPERATORS,
    SINGLE_CHAR_OPERATORS,
    DELIMITERS,
    NO_TERMINATOR_KEYWORDS,
    KEYWORD_DOCS,
    runPunjabiLexer,
    computeTokenSummary
  };
});
