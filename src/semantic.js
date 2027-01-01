/**
 * PunjabiLang Phase 3: Semantic Analyzer
 * Implements SDD-driven Symbol Table management, Scope Management,
 * Type Checking, function signature checks, Activation Record layout,
 * and Semantic Error Reporting.
 *
 * It also annotates the AST for Phase 4: expressions get `inferredType`, and
 * nodes that name a variable get `sym` (the resolved symbol table entry).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PunjabiSemantic = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TYPE_BYTES = {
    ank: 4,
    dasham: 8,
    likhat: 8,
    akhar: 1,
    sach_jhooth: 1,
    kamm: 0
  };

  function isNumeric(t) {
    return t === 'ank' || t === 'dasham';
  }

  function isAssignable(targetType, exprType) {
    if (!targetType || !exprType || targetType === 'error' || exprType === 'error') return true;
    if (targetType === exprType) return true;
    if (targetType === 'dasham' && exprType === 'ank') return true; // widening int -> float
    return false;
  }

  function exprToString(node) {
    if (!node) return '';
    switch (node.kind) {
      case 'Literal': return String(node.raw);
      case 'Identifier': return node.name;
      case 'ArrayAccess': return `${node.name}[${exprToString(node.index)}]`;
      case 'CallExpr': return `${node.name}(${node.args.map(exprToString).join(', ')})`;
      case 'UnaryExpr': return node.op === 'na' ? `na ${exprToString(node.operand)}` : `-${exprToString(node.operand)}`;
      case 'BinaryExpr':
      case 'RelExpr':
      case 'LogicalExpr':
        return `${exprToString(node.left)} ${node.op} ${exprToString(node.right)}`;
      default: return node.kind || '';
    }
  }

  // True when control can never run past the end of these statements.
  function alwaysReturns(stmts) {
    for (const s of stmts) {
      switch (s.kind) {
        case 'ReturnStmt': return true;
        case 'BreakStmt':
        case 'ContinueStmt': return false;
        case 'IfStmt':
          if (s.elseBody.length > 0 && [s.thenBody, s.elseBody, ...s.elifBranches.map(b => b.body)].every(alwaysReturns)) return true;
          if (hasBreak([s]) || hasContinue([s])) return false;
          break;
        case 'SwitchStmt': {
          const bodies = s.cases.map(c => c.body);
          if (s.defaultBody && [...bodies, s.defaultBody].every(b => alwaysReturns(b) && !hasBreak(b))) return true;
          break;
        }
        case 'DoWhileStmt':
          if (alwaysReturns(s.body) && !hasBreak(s.body)) return true;
          break;
      }
    }
    return false;
  }

  // 'roko' / 'agla' that leaves these statements (not one owned by an inner loop).
  function hasBreak(stmts) { return hasJump(stmts, 'BreakStmt', false); }
  function hasContinue(stmts) { return hasJump(stmts, 'ContinueStmt', true); }
  function hasJump(stmts, kind, throughSwitch) {
    return stmts.some(s => {
      if (s.kind === kind) return true;
      if (s.kind === 'IfStmt') return [s.thenBody, s.elseBody, ...s.elifBranches.map(b => b.body)].some(b => hasJump(b, kind, throughSwitch));
      if (s.kind === 'SwitchStmt' && throughSwitch) return [...s.cases.map(c => c.body), s.defaultBody || []].some(b => hasJump(b, kind, throughSwitch));
      return false;
    });
  }

  // A 'kamm' has no written return type, so it is inferred from its 'vapasi'
  // statements. Functions may call each other (or themselves) before their type
  // is known, so the analysis repeats until the types stop changing.
  function runSemanticAnalyzer(ast) {
    const returnTypes = new Map();
    let result = analyze(ast, returnTypes);
    for (let round = 0; round < 50; round++) {
      let changed = false;
      for (const [name, type] of result.inferredReturns) {
        if (type !== null && returnTypes.get(name) !== type) { returnTypes.set(name, type); changed = true; }
      }
      if (!changed) {
        // Only endlessly recursive functions are still unknown here.
        for (const [name, type] of result.inferredReturns) {
          if (type === null && !returnTypes.has(name)) { returnTypes.set(name, 'ank'); changed = true; }
        }
      }
      if (!changed) break;
      result = analyze(ast, returnTypes);
    }
    delete result.inferredReturns;
    return result;
  }

  function analyze(ast, returnTypes) {
    const errors = [];
    const symbolTable = [];
    const sddTrace = [];
    const scopeStack = [{ name: 'global', symbols: new Map() }];
    const activationRecords = {
      global: { frameName: 'global', totalBytes: 0, entries: [] }
    };
    const functions = new Map(); // name -> FuncDecl, known before any body is checked
    const inferredReturns = new Map();
    const irNames = new Set();
    const counts = { undeclared: 0, duplicate: 0, type: 0, array: 0, call: 0, control: 0 };

    let currentFunction = null;
    const jumpTargets = []; // enclosing 'loop' / 'switch' constructs

    function report(counter, errorType, line, target, message, fix) {
      counts[counter]++;
      errors.push({ severity: 'error', errorType, line, target, message, fix });
    }
    function warn(errorType, line, target, message, fix) {
      errors.push({ severity: 'warning', errorType, line, target, message, fix });
    }
    function trace(line, production, rule) {
      sddTrace.push({ line, production, rule });
    }

    function lookupSymbol(name) {
      for (let i = scopeStack.length - 1; i >= 0; i--) {
        if (scopeStack[i].symbols.has(name)) return scopeStack[i].symbols.get(name);
      }
      return null;
    }

    function addSymbol(entry) {
      const sc = scopeStack[scopeStack.length - 1];
      const clash = sc.symbols.get(entry.name);
      if (clash) {
        report('duplicate', 'Duplicate Declaration', entry.lineDeclared, entry.name,
          `Identifier '${entry.name}' is already declared in scope '${sc.name}' (first declared at line ${clash.lineDeclared}).`,
          `Rename '${entry.name}' or remove the duplicate declaration.`);
        return clash;
      }

      const frameKey = currentFunction ? `kamm:${currentFunction.name}` : 'global';
      if (!activationRecords[frameKey]) {
        activationRecords[frameKey] = { frameName: frameKey, totalBytes: 0, entries: [] };
      }
      const frame = activationRecords[frameKey];

      // Intermediate code has no scopes, so a name that is declared again in
      // another scope gets a unique suffix ('$' cannot appear in source names).
      let irName = entry.name;
      for (let n = 2; irNames.has(irName); n++) irName = `${entry.name}$${n}`;
      irNames.add(irName);

      const symbol = { arraySize: '—', ...entry, scope: sc.name, offset: frame.totalBytes, frame: frameKey, irName };
      frame.totalBytes += symbol.sizeBytes;
      frame.entries.push({ name: symbol.name, type: symbol.type, kind: symbol.kind, offset: symbol.offset, sizeBytes: symbol.sizeBytes });
      sc.symbols.set(symbol.name, symbol);
      symbolTable.push(symbol);
      return symbol;
    }

    function withScope(name, body) {
      scopeStack.push({ name, symbols: new Map() });
      body();
      scopeStack.pop();
    }

    // ---------------------------------------------------------------------
    // Expressions
    // ---------------------------------------------------------------------
    function checkExpr(node) {
      node.inferredType = typeOfExpr(node);
      return node.inferredType;
    }

    function typeOfExpr(node) {
      switch (node.kind) {
        case 'Literal':
          return node.literalType;

        case 'Identifier': {
          const sym = lookupSymbol(node.name);
          node.sym = sym;
          if (!sym) {
            if (functions.has(node.name)) return functionAsValue(node);
            report('undeclared', 'Undeclared Variable', node.line, node.name,
              `Variable '${node.name}' used before declaration.`,
              `Declare '${node.name}' with a type (e.g., 'ank ${node.name} = 0 mukya') before using it.`);
            return 'error';
          }
          if (sym.kind === 'function') return functionAsValue(node);
          if (sym.kind === 'array') {
            report('array', 'Array Used As Value', node.line, node.name,
              `'${node.name}' is a whole array and cannot be used as a single value.`,
              `Use one element, e.g. '${node.name}[0]'.`);
            return 'error';
          }
          if (!sym.initialized) {
            warn('Uninitialized Variable', node.line, node.name,
              `Variable '${node.name}' may be uninitialized when read.`,
              `Assign an initial value to '${node.name}' before reading it.`);
          }
          return sym.type;
        }

        case 'ArrayAccess': {
          const idxType = checkExpr(node.index);
          return checkElement(node, idxType);
        }

        case 'CallExpr':
          return checkCall(node, true);

        case 'UnaryExpr': {
          const t = checkExpr(node.operand);
          if (node.op === 'na') {
            expectBoolean(t, node, `Operator 'na'`);
            return 'sach_jhooth';
          }
          if (t === 'error') return 'error';
          if (!isNumeric(t)) {
            report('type', 'Incompatible Operand Types', node.line, exprToString(node),
              `Unary '-' cannot be applied to '${t}'.`, `Use a numeric ('ank' or 'dasham') operand.`);
            return 'error';
          }
          return t;
        }

        case 'BinaryExpr': {
          const lt = checkExpr(node.left);
          const rt = checkExpr(node.right);
          if (lt === 'error' || rt === 'error') return 'error';
          if (node.op === '+' && lt === 'likhat' && rt === 'likhat') return 'likhat';
          if (node.op === '%' && (lt !== 'ank' || rt !== 'ank')) {
            report('type', 'Type Mismatch (Modulo)', node.line, exprToString(node),
              `Modulo '%' requires 'ank' operands, got '${lt}' and '${rt}'.`,
              `Use integer ('ank') operands with '%'.`);
            return 'error';
          }
          if (!isNumeric(lt) || !isNumeric(rt)) {
            report('type', 'Incompatible Operand Types', node.line, exprToString(node),
              `Operator '${node.op}' cannot be applied to '${lt}' and '${rt}'.`,
              `Ensure both operands of '${node.op}' are numeric ('ank' or 'dasham').`);
            return 'error';
          }
          if ((node.op === '/' || node.op === '%') && node.right.kind === 'Literal' && Number(node.right.value) === 0) {
            warn('Division By Zero', node.line, exprToString(node),
              `Possible division/modulo by zero detected in '${exprToString(node)}'.`,
              `Ensure the divisor is non-zero.`);
          }
          return (lt === 'dasham' || rt === 'dasham') ? 'dasham' : 'ank';
        }

        case 'RelExpr': {
          const lt = checkExpr(node.left);
          const rt = checkExpr(node.right);
          if (lt !== 'error' && rt !== 'error' && lt !== rt && !(isNumeric(lt) && isNumeric(rt))) {
            report('type', 'Incompatible Relational Comparison', node.line, exprToString(node),
              `Cannot compare '${lt}' with '${rt}' using '${node.op}'.`,
              `Compare values of compatible types.`);
          }
          return 'sach_jhooth';
        }

        case 'LogicalExpr':
          expectBoolean(checkExpr(node.left), node, `Logical operator '${node.op}'`);
          expectBoolean(checkExpr(node.right), node, `Logical operator '${node.op}'`);
          return 'sach_jhooth';

        default:
          return 'error';
      }
    }

    function functionAsValue(node) {
      report('call', 'Function Used As Value', node.line, node.name,
        `'${node.name}' is a function, not a variable.`, `Call it with brackets: '${node.name}(...)'.`);
      return 'error';
    }

    function expectBoolean(type, node, what) {
      if (type === 'error' || type === 'sach_jhooth') return;
      report('type', 'Type Mismatch (Logical)', node.line, exprToString(node),
        `${what} expects a boolean condition, got '${type}'.`,
        `Use a relational expression (e.g. 'x > 0') or a 'sach_jhooth' value.`);
    }

    function checkCondition(cond, keyword) {
      expectBoolean(checkExpr(cond), cond, `'${keyword}'`);
    }

    // Shared by array reads and writes. Returns the element type.
    function checkElement(node, idxType) {
      const sym = lookupSymbol(node.name);
      node.sym = sym;
      const text = `${node.name}[${exprToString(node.index)}]`;
      if (!sym) {
        report('undeclared', 'Undeclared Array', node.line, node.name,
          `Array '${node.name}' used before declaration.`,
          `Declare array '${node.name}' first (e.g., 'ank ${node.name}[10] mukya').`);
        return 'error';
      }
      if (sym.kind !== 'array') {
        report('array', 'Invalid Array Indexing', node.line, `${node.name}[...]`,
          `'${node.name}' is of kind '${sym.kind}', not an array.`,
          `Remove '[...]' or declare '${node.name}' as an array.`);
        return 'error';
      }
      if (idxType !== 'error' && idxType !== 'ank') {
        report('type', 'Type Mismatch (Array Index)', node.line, text,
          `Array index for '${node.name}' must be 'ank' (integer), found '${idxType}'.`,
          `Use an integer ('ank') expression as the array index.`);
      }
      const index = node.index;
      if (index.kind === 'Literal' && index.literalType === 'ank' && (index.value < 0 || index.value >= sym.arraySize)) {
        report('array', 'Array Index Out of Bounds', node.line, text,
          `Index ${index.value} is out of bounds for array '${node.name}[${sym.arraySize}]' (valid 0..${sym.arraySize - 1}).`,
          `Use an index between 0 and ${sym.arraySize - 1}.`);
      }
      return sym.type;
    }

    function checkCall(node, needsValue) {
      const argTypes = node.args.map(checkExpr);
      const shadow = lookupSymbol(node.name);
      const fn = functions.get(node.name);
      if (!fn || (shadow && shadow.kind !== 'function')) {
        report('call', 'Undeclared Function', node.line, node.name,
          shadow ? `'${node.name}' is a ${shadow.kind}, not a function.` : `Function '${node.name}' is not defined.`,
          `Define it with 'kamm ${node.name}(...):'.`);
        return 'error';
      }
      node.fn = fn;
      if (argTypes.length !== fn.params.length) {
        report('call', 'Wrong Number Of Arguments', node.line, exprToString(node),
          `'${node.name}' expects ${fn.params.length} argument(s), got ${argTypes.length}.`,
          `Call it as '${node.name}(${fn.params.map(p => `${p.dataType} ${p.name}`).join(', ')})'.`);
      } else {
        fn.params.forEach((p, i) => {
          if (isAssignable(p.dataType, argTypes[i])) return;
          report('call', 'Argument Type Mismatch', node.line, exprToString(node),
            `Argument ${i + 1} of '${node.name}' must be '${p.dataType}', got '${argTypes[i]}'.`,
            `Pass a '${p.dataType}' value for '${p.name}'.`);
        });
      }
      const type = returnTypes.get(node.name) || 'error';
      if (type !== 'void') return type;
      if (!needsValue) return 'void';
      report('call', 'Function Returns No Value', node.line, exprToString(node),
        `'${node.name}' has no 'vapasi' value, so its result cannot be used.`,
        `Add 'vapasi <value> mukya' to '${node.name}', or call it as a separate statement.`);
      return 'error';
    }

    // ---------------------------------------------------------------------
    // Statements
    // ---------------------------------------------------------------------
    function visitStmts(stmts) {
      for (const stmt of stmts) visitStmt(stmt);
    }

    function visitLoopBody(name, body) {
      jumpTargets.push('loop');
      withScope(name, body);
      jumpTargets.pop();
    }

    function visitStmt(stmt) {
      switch (stmt.kind) {
        case 'VarDecl': {
          const initType = stmt.init ? checkExpr(stmt.init) : null;
          if (stmt.init && !isAssignable(stmt.dataType, initType)) {
            report('type', 'Type Mismatch (Initialization)', stmt.line,
              `${stmt.dataType} ${stmt.name} = ${exprToString(stmt.init)}`,
              `Cannot assign '${initType}' value to variable '${stmt.name}' of type '${stmt.dataType}'.`,
              `Change the expression to type '${stmt.dataType}' or change the variable type.`);
          }
          stmt.sym = addSymbol({
            name: stmt.name,
            type: stmt.dataType,
            kind: 'variable',
            lineDeclared: stmt.line,
            initialized: Boolean(stmt.init),
            sizeBytes: TYPE_BYTES[stmt.dataType],
            mutable: true, // plain and 'chal' variables can both be reassigned
            valuePreview: stmt.init ? exprToString(stmt.init) : 'uninitialized'
          });
          trace(stmt.line, `S -> ${stmt.isMutable ? 'chal ' : ''}T id${stmt.init ? ' = E' : ''} mukya`,
            `enter(${stmt.name}, ${stmt.dataType}, offset);${stmt.init ? ` check(${stmt.dataType}, ${initType})` : ''}`);
          break;
        }

        case 'ArrayDecl': {
          if (!Number.isInteger(stmt.size) || stmt.size <= 0) {
            report('array', 'Invalid Array Size', stmt.line, `${stmt.name}[${stmt.size}]`,
              `Array '${stmt.name}' must have a positive integer size (> 0).`,
              `Specify a positive integer size, e.g., '${stmt.dataType} ${stmt.name}[5] mukya'.`);
          }
          const elemSize = TYPE_BYTES[stmt.dataType];
          stmt.sym = addSymbol({
            name: stmt.name,
            type: stmt.dataType,
            kind: 'array',
            lineDeclared: stmt.line,
            initialized: true,
            arraySize: stmt.size,
            sizeBytes: Math.max(1, Math.trunc(stmt.size)) * elemSize,
            mutable: true,
            valuePreview: `array[${stmt.size}]`
          });
          trace(stmt.line, `S -> T id [ num ] mukya`,
            `enterArray(${stmt.name}, ${stmt.dataType}, len=${stmt.size}, width=${elemSize})`);
          break;
        }

        case 'AssignStmt': {
          const valType = checkExpr(stmt.value);
          const sym = lookupSymbol(stmt.name);
          stmt.sym = sym;
          if (!sym) {
            report('undeclared', 'Undeclared Variable', stmt.line, stmt.name,
              `Cannot assign to undeclared variable '${stmt.name}'.`,
              `Declare '${stmt.name}' first (e.g., 'ank ${stmt.name} = 0 mukya').`);
          } else if (sym.kind === 'array') {
            report('array', 'Invalid Array Assignment', stmt.line, stmt.name,
              `Cannot assign scalar value directly to array '${stmt.name}'. Use '${stmt.name}[index] = ...'.`,
              `Specify an array index: '${stmt.name}[0] = ${exprToString(stmt.value)} mukya'.`);
          } else if (sym.kind === 'function') {
            report('call', 'Assignment To Function', stmt.line, stmt.name,
              `'${stmt.name}' is a function and cannot be assigned a value.`,
              `Use a different variable name.`);
          } else {
            if (!isAssignable(sym.type, valType)) {
              report('type', 'Type Mismatch (Assignment)', stmt.line, `${stmt.name} = ${exprToString(stmt.value)}`,
                `Cannot assign '${valType}' to '${stmt.name}' of type '${sym.type}'.`,
                `Ensure the right-hand expression evaluates to '${sym.type}'.`);
            }
            sym.initialized = true;
          }
          trace(stmt.line, 'S -> id = E mukya', `p = lookup(${stmt.name}); check(p.type, ${valType})`);
          break;
        }

        case 'ArrayAssign': {
          const idxType = checkExpr(stmt.index);
          const valType = checkExpr(stmt.value);
          const elemType = checkElement(stmt, idxType);
          if (!isAssignable(elemType, valType)) {
            report('type', 'Type Mismatch (Array Element)', stmt.line, `${stmt.name}[...] = ${exprToString(stmt.value)}`,
              `Cannot store '${valType}' into '${elemType}' array '${stmt.name}'.`,
              `Assign a '${elemType}' value.`);
          }
          trace(stmt.line, 'S -> id [ E1 ] = E2 mukya', `checkIndex(${idxType}, ank); checkElem(${elemType}, ${valType})`);
          break;
        }

        case 'PrintStmt':
          trace(stmt.line, 'S -> chhapo E mukya', `emitPrint(E.place, type=${checkExpr(stmt.expr)})`);
          break;

        case 'InputStmt': {
          const sym = lookupSymbol(stmt.name);
          stmt.sym = sym;
          if (!sym) {
            report('undeclared', 'Undeclared Variable (Input)', stmt.line, stmt.name,
              `Cannot read input into undeclared variable '${stmt.name}'.`,
              `Declare '${stmt.name}' before 'pucho ${stmt.name} mukya'.`);
          } else if (sym.kind === 'array' || sym.kind === 'function') {
            report('type', 'Invalid Input Target', stmt.line, stmt.name,
              `'pucho' needs a variable, but '${stmt.name}' is ${sym.kind === 'array' ? 'an array' : 'a function'}.`,
              `Read into a variable first.`);
          } else {
            sym.initialized = true;
          }
          trace(stmt.line, 'S -> pucho id mukya', `p = lookup(${stmt.name}); p.initialized = true`);
          break;
        }

        case 'CallStmt': {
          stmt.call.inferredType = checkCall(stmt.call, false);
          trace(stmt.line, 'S -> id ( AL ) mukya', `checkCall(${stmt.call.name}, args=${stmt.call.args.length}); type=${stmt.call.inferredType}`);
          break;
        }

        case 'ReturnStmt': {
          const type = stmt.expr ? checkExpr(stmt.expr) : 'void';
          if (!currentFunction) {
            warn('Return Outside Function', stmt.line, 'vapasi',
              `'vapasi' statement appears outside a 'kamm' function body.`,
              `Move 'vapasi' inside a 'kamm' function definition.`);
          } else {
            currentFunction.returns.push({ type, line: stmt.line });
          }
          trace(stmt.line, `S -> vapasi ${stmt.expr ? 'E ' : ''}mukya`,
            `checkReturnScope(inFunc=${currentFunction ? currentFunction.name : 'none'}); type=${type}`);
          break;
        }

        case 'BreakStmt':
        case 'ContinueStmt': {
          const isBreak = stmt.kind === 'BreakStmt';
          const word = isBreak ? 'roko' : 'agla';
          const valid = isBreak ? jumpTargets.length > 0 : jumpTargets.includes('loop');
          if (!valid) {
            report('control', isBreak ? 'Break Outside Loop' : 'Continue Outside Loop', stmt.line, word,
              `'${word}' can only be used inside a loop${isBreak ? " or 'chuno'" : ''}.`,
              `Move '${word}' inside a loop or remove it.`);
          }
          trace(stmt.line, `S -> ${word} mukya`, `check(insideLoop); S.${isBreak ? 'breaklist' : 'continuelist'} = makelist(nextinstr)`);
          break;
        }

        case 'IfStmt': {
          checkCondition(stmt.condition, 'je');
          trace(stmt.line, 'S -> je ( E ) : B', `checkBool(E.type == sach_jhooth); pushScope(block_${stmt.line})`);
          withScope(`block:je@${stmt.line}`, () => visitStmts(stmt.thenBody));
          for (const eb of stmt.elifBranches) {
            checkCondition(eb.condition, 'nahin_ta_je');
            withScope(`block:nahin_ta_je@${eb.line}`, () => visitStmts(eb.body));
          }
          if (stmt.elseBody.length > 0) {
            withScope(`block:nahin_ta@${stmt.line}`, () => visitStmts(stmt.elseBody));
          }
          break;
        }

        case 'WhileStmt':
          checkCondition(stmt.condition, 'jadon_tak');
          trace(stmt.line, 'S -> jadon_tak ( E ) : B', `checkBool(E.type == sach_jhooth); pushScope(loop_${stmt.line})`);
          visitLoopBody(`block:jadon_tak@${stmt.line}`, () => visitStmts(stmt.body));
          break;

        case 'DoWhileStmt':
          visitLoopBody(`block:karo@${stmt.line}`, () => visitStmts(stmt.body));
          checkCondition(stmt.condition, 'jadon_tak');
          trace(stmt.line, 'S -> karo : B jadon_tak ( E ) mukya', `pushScope(loop_${stmt.line}); checkBool(E.type == sach_jhooth)`);
          break;

        case 'ForStmt': {
          let elemType = 'ank';
          if (stmt.iterable) {
            const source = stmt.iterable;
            const sym = source.kind === 'Identifier' ? lookupSymbol(source.name) : null;
            source.sym = sym;
            if (source.kind === 'Identifier' && !sym) {
              checkExpr(source);
              elemType = 'error';
            } else if (!sym || sym.kind !== 'array') {
              report('control', 'Invalid Loop Range', stmt.line, exprToString(source),
                `'har ${stmt.name} vich ...' needs an array or a range.`,
                `Use 'har ${stmt.name} vich 1 ton 10:' or give the name of an array.`);
              elemType = 'error';
            } else {
              elemType = sym.type;
              source.inferredType = `${sym.type}[]`;
            }
          } else {
            for (const bound of [stmt.start, stmt.end]) {
              const t = checkExpr(bound);
              if (t !== 'ank' && t !== 'error') {
                report('control', 'Invalid Loop Range', stmt.line, exprToString(bound),
                  `Range limits must be 'ank' (integer), found '${t}'.`, `Use integer limits.`);
              }
            }
          }
          trace(stmt.line, `S -> har id vich ${stmt.iterable ? 'id' : 'E1 ton E2'} : B`,
            stmt.iterable ? `checkArray(${exprToString(stmt.iterable)}); enter(${stmt.name}, ${elemType})` : `checkRange(ank, ank); enter(${stmt.name}, ank)`);
          visitLoopBody(`block:har@${stmt.line}`, () => {
            stmt.sym = addSymbol({
              name: stmt.name,
              type: elemType,
              kind: 'variable',
              lineDeclared: stmt.line,
              initialized: true,
              sizeBytes: TYPE_BYTES[elemType] || 0,
              mutable: true,
              valuePreview: 'loop variable'
            });
            visitStmts(stmt.body);
          });
          break;
        }

        case 'SwitchStmt': {
          const type = checkExpr(stmt.expr);
          if (type !== 'error' && type !== 'ank' && type !== 'akhar') {
            report('control', 'Invalid Switch Value', stmt.line, exprToString(stmt.expr),
              `'chuno' needs an 'ank' or 'akhar' value, found '${type}'.`, `Use an integer or a character.`);
          }
          trace(stmt.line, 'S -> chuno ( E ) : CL', `checkSwitch(${type}); cases=${stmt.cases.length}`);
          const seen = new Map();
          jumpTargets.push('switch');
          for (const c of stmt.cases) {
            const caseType = checkExpr(c.value);
            if ((type === 'ank' || type === 'akhar') && caseType !== type) {
              report('type', 'Type Mismatch (Case)', c.line, `surat ${c.value.raw}`,
                `Case value '${c.value.raw}' is '${caseType}', but 'chuno' compares '${type}'.`, `Use '${type}' case values.`);
            }
            if (seen.has(c.value.value)) {
              report('duplicate', 'Duplicate Case', c.line, `surat ${c.value.raw}`,
                `Case '${c.value.raw}' already appears at line ${seen.get(c.value.value)}.`, `Remove or change one of them.`);
            }
            seen.set(c.value.value, c.line);
            withScope(`block:surat@${c.line}`, () => visitStmts(c.body));
          }
          if (stmt.defaultBody) withScope(`block:hor@${stmt.line}`, () => visitStmts(stmt.defaultBody));
          jumpTargets.pop();
          break;
        }

        case 'FuncDecl':
          visitFunction(stmt);
          break;
      }
    }

    function visitFunction(stmt) {
      if (scopeStack.length > 1) {
        report('control', 'Nested Function', stmt.line, stmt.name,
          `'kamm ${stmt.name}' is defined inside another block.`, `Move the function to the top level of the program.`);
        return;
      }
      addSymbol({
        name: stmt.name,
        type: 'kamm',
        kind: 'function',
        lineDeclared: stmt.line,
        initialized: true,
        sizeBytes: 0,
        mutable: false,
        valuePreview: `(${stmt.params.map(p => `${p.dataType} ${p.name}`).join(', ')})`
      });
      if (functions.get(stmt.name) !== stmt) return; // duplicate, already reported

      currentFunction = { name: stmt.name, returns: [] };
      activationRecords[`kamm:${stmt.name}`] = { frameName: `kamm:${stmt.name}`, totalBytes: 0, entries: [] };
      trace(stmt.line, `S -> kamm ${stmt.name}(PL) : B`, `enterFunc(${stmt.name}); newActivationRecord(local:${stmt.name})`);
      withScope(`local:${stmt.name}`, () => {
        for (const p of stmt.params) {
          p.sym = addSymbol({
            name: p.name,
            type: p.dataType,
            kind: 'parameter',
            lineDeclared: p.line,
            initialized: true,
            sizeBytes: TYPE_BYTES[p.dataType],
            mutable: true,
            valuePreview: 'param'
          });
        }
        visitStmts(stmt.body);
      });
      stmt.returnType = inferReturnType(stmt, currentFunction.returns);
      inferredReturns.set(stmt.name, stmt.returnType);
      currentFunction = null;
    }

    // 'void' when nothing is returned, null when not known yet.
    function inferReturnType(stmt, returns) {
      const withValue = returns.filter(r => r.type !== 'void');
      if (withValue.length === 0) {
        warn('Function Without Return', stmt.line, stmt.name,
          `'${stmt.name}' has no 'vapasi' value, so it returns nothing.`,
          `This is fine if you only call it as a statement. Otherwise add 'vapasi <value> mukya'.`);
        return 'void';
      }
      let type = null;
      for (const r of withValue) {
        if (r.type === 'error' || r.type === type) continue;
        if (type === null) type = r.type;
        else if (isNumeric(type) && isNumeric(r.type)) type = 'dasham';
        else {
          report('call', 'Inconsistent Return Types', r.line, stmt.name,
            `'${stmt.name}' returns both '${type}' and '${r.type}'.`, `Return the same type everywhere in '${stmt.name}'.`);
        }
      }
      if (withValue.length < returns.length || !alwaysReturns(stmt.body)) {
        warn('Missing Return', stmt.line, stmt.name,
          `'${stmt.name}' can finish without returning a value.`, `Add 'vapasi <value> mukya' on every path.`);
      }
      return type;
    }

    for (const s of ast.body) {
      if (s.kind === 'FuncDecl' && !functions.has(s.name)) functions.set(s.name, s);
    }
    visitStmts(ast.body);

    const errorCount = errors.filter(e => e.severity === 'error').length;
    const warningCount = errors.length - errorCount;
    const passed = errorCount === 0;
    const status = !passed ? 'Failed' : (warningCount > 0 ? 'Warning' : 'Successful');

    const check = (name, count, ok, bad) => ({
      name,
      status: count === 0 ? 'Pass' : 'Fail',
      detail: count === 0 ? ok : `${count} ${bad}`
    });
    const checks = [
      check('Variable Declaration & Lookup', counts.undeclared, 'All identifiers declared before use', 'undeclared identifier(s)'),
      check('Duplicate Declaration Check', counts.duplicate, 'No duplicate declarations in same scope', 'duplicate(s) found'),
      check('Data Type Compatibility', counts.type, 'All assignments & expressions type-safe', 'type mismatch(es)'),
      check('Array Bounds & Index Types', counts.array, 'Array declarations & accesses valid', 'array semantic error(s)'),
      check('Function Calls & Returns', counts.call, 'Calls match their definitions', 'function error(s)'),
      check('Loop & Switch Control', counts.control, 'roko, agla, har and chuno used correctly', 'control-flow error(s)')
    ];

    return {
      passed,
      status,
      symbolTable,
      activationRecords: Object.values(activationRecords),
      sddTrace,
      errors,
      checks,
      inferredReturns,
      summary: {
        symbols: symbolTable.length,
        errors: errorCount,
        warnings: warningCount,
        frames: Object.keys(activationRecords).length
      }
    };
  }

  return {
    TYPE_BYTES,
    exprToString,
    runSemanticAnalyzer
  };
});
