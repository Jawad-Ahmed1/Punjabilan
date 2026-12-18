/**
 * PunjabiLang Phase 3: Semantic Analyzer
 * Implements SDD-driven Symbol Table management, Scope Management,
 * Type Checking, Activation Record layout, and Semantic Error Reporting.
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
    if (!targetType || !exprType || exprType === 'error') return true;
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
      case 'BinaryExpr':
      case 'RelExpr':
      case 'LogicalExpr':
        return `${exprToString(node.left)} ${node.op} ${exprToString(node.right)}`;
      default: return node.kind || '';
    }
  }

  function runSemanticAnalyzer(ast) {
    const errors = [];
    const symbolTable = [];
    const sddTrace = [];
    const scopeStack = [{ name: 'global', symbols: new Map(), nextOffset: 0 }];
    const activationRecords = {
      global: { frameName: 'global', totalBytes: 0, entries: [] }
    };

    let inFunction = null;
    let undeclaredCount = 0;
    let duplicateCount = 0;
    let typeMismatchCount = 0;
    let arrayErrorCount = 0;

    function currentScope() {
      return scopeStack[scopeStack.length - 1];
    }

    function lookupSymbol(name) {
      for (let i = scopeStack.length - 1; i >= 0; i--) {
        if (scopeStack[i].symbols.has(name)) {
          return scopeStack[i].symbols.get(name);
        }
      }
      return null;
    }

    function addSymbol(entry) {
      const sc = currentScope();
      if (sc.symbols.has(entry.name)) {
        duplicateCount++;
        errors.push({
          severity: 'error',
          errorType: 'Duplicate Declaration',
          line: entry.lineDeclared,
          target: entry.name,
          message: `Identifier '${entry.name}' is already declared in scope '${sc.name}' (first declared at line ${sc.symbols.get(entry.name).lineDeclared}).`,
          fix: `Rename '${entry.name}' or remove the duplicate declaration.`
        });
        return null;
      }

      const frameKey = inFunction ? `kamm:${inFunction}` : 'global';
      if (!activationRecords[frameKey]) {
        activationRecords[frameKey] = { frameName: frameKey, totalBytes: 0, entries: [] };
      }
      const offset = activationRecords[frameKey].totalBytes;
      activationRecords[frameKey].totalBytes += entry.sizeBytes;

      const fullEntry = {
        ...entry,
        scope: sc.name,
        offset,
        frame: frameKey
      };
      sc.symbols.set(entry.name, fullEntry);
      symbolTable.push(fullEntry);
      activationRecords[frameKey].entries.push({
        name: entry.name,
        type: entry.type,
        kind: entry.kind,
        offset,
        sizeBytes: entry.sizeBytes
      });
      return fullEntry;
    }

    function checkExpr(node) {
      if (!node) return 'error';
      switch (node.kind) {
        case 'Literal':
          node.inferredType = node.literalType;
          return node.literalType;

        case 'Identifier': {
          const sym = lookupSymbol(node.name);
          if (!sym) {
            undeclaredCount++;
            errors.push({
              severity: 'error',
              errorType: 'Undeclared Variable',
              line: node.line,
              target: node.name,
              message: `Variable '${node.name}' used before declaration.`,
              fix: `Declare '${node.name}' with a type (e.g., 'ank ${node.name} = 0 mukya') before using it.`
            });
            node.inferredType = 'error';
            return 'error';
          }
          if (!sym.initialized && sym.kind === 'variable') {
            errors.push({
              severity: 'warning',
              errorType: 'Uninitialized Variable',
              line: node.line,
              target: node.name,
              message: `Variable '${node.name}' may be uninitialized when read.`,
              fix: `Assign an initial value to '${node.name}' before reading it.`
            });
          }
          node.inferredType = sym.type;
          return sym.type;
        }

        case 'ArrayAccess': {
          const sym = lookupSymbol(node.name);
          const idxType = checkExpr(node.index);
          if (!sym) {
            undeclaredCount++;
            errors.push({
              severity: 'error',
              errorType: 'Undeclared Array',
              line: node.line,
              target: node.name,
              message: `Array '${node.name}' used before declaration.`,
              fix: `Declare array '${node.name}' first (e.g., 'ank ${node.name}[10] mukya').`
            });
            node.inferredType = 'error';
            return 'error';
          }
          if (sym.kind !== 'array') {
            arrayErrorCount++;
            errors.push({
              severity: 'error',
              errorType: 'Invalid Array Indexing',
              line: node.line,
              target: `${node.name}[...]`,
              message: `'${node.name}' is of kind '${sym.kind}', not an array.`,
              fix: `Remove '[...]' or declare '${node.name}' as an array.`
            });
          }
          if (idxType !== 'error' && idxType !== 'ank') {
            typeMismatchCount++;
            errors.push({
              severity: 'error',
              errorType: 'Type Mismatch (Array Index)',
              line: node.line,
              target: exprToString(node),
              message: `Array index for '${node.name}' must be 'ank' (integer), found '${idxType}'.`,
              fix: `Use an integer ('ank') expression as the array index.`
            });
          }
          if (node.index.kind === 'Literal' && node.index.literalType === 'ank' && sym.kind === 'array') {
            if (node.index.value < 0 || node.index.value >= sym.arraySize) {
              arrayErrorCount++;
              errors.push({
                severity: 'error',
                errorType: 'Array Index Out of Bounds',
                line: node.line,
                target: exprToString(node),
                message: `Index ${node.index.value} is out of bounds for array '${node.name}[${sym.arraySize}]' (valid 0..${sym.arraySize - 1}).`,
                fix: `Use an index between 0 and ${sym.arraySize - 1}.`
              });
            }
          }
          node.inferredType = sym.type;
          return sym.type;
        }

        case 'BinaryExpr': {
          const lt = checkExpr(node.left);
          const rt = checkExpr(node.right);
          if (lt === 'error' || rt === 'error') {
            node.inferredType = 'error';
            return 'error';
          }
          if (node.op === '+' && lt === 'likhat' && rt === 'likhat') {
            node.inferredType = 'likhat';
            return 'likhat';
          }
          if (node.op === '%' && (lt !== 'ank' || rt !== 'ank')) {
            typeMismatchCount++;
            errors.push({
              severity: 'error',
              errorType: 'Type Mismatch (Modulo)',
              line: node.line,
              target: exprToString(node),
              message: `Modulo '%' requires 'ank' operands, got '${lt}' and '${rt}'.`,
              fix: `Use integer ('ank') operands with '%'.`
            });
            node.inferredType = 'error';
            return 'error';
          }
          if (!isNumeric(lt) || !isNumeric(rt)) {
            typeMismatchCount++;
            errors.push({
              severity: 'error',
              errorType: 'Incompatible Operand Types',
              line: node.line,
              target: exprToString(node),
              message: `Operator '${node.op}' cannot be applied to '${lt}' and '${rt}'.`,
              fix: `Ensure both operands of '${node.op}' are numeric ('ank' or 'dasham').`
            });
            node.inferredType = 'error';
            return 'error';
          }
          if ((node.op === '/' || node.op === '%') && node.right.kind === 'Literal' && Number(node.right.value) === 0) {
            errors.push({
              severity: 'warning',
              errorType: 'Division By Zero',
              line: node.line,
              target: exprToString(node),
              message: `Possible division/modulo by zero detected in '${exprToString(node)}'.`,
              fix: `Ensure the divisor is non-zero.`
            });
          }
          const resType = (lt === 'dasham' || rt === 'dasham') ? 'dasham' : 'ank';
          node.inferredType = resType;
          return resType;
        }

        case 'RelExpr': {
          const lt = checkExpr(node.left);
          const rt = checkExpr(node.right);
          if (lt !== 'error' && rt !== 'error') {
            const compatible = (isNumeric(lt) && isNumeric(rt)) || lt === rt;
            if (!compatible) {
              typeMismatchCount++;
              errors.push({
                severity: 'error',
                errorType: 'Incompatible Relational Comparison',
                line: node.line,
                target: exprToString(node),
                message: `Cannot compare '${lt}' with '${rt}' using '${node.op}'.`,
                fix: `Compare values of compatible types.`
              });
            }
          }
          node.inferredType = 'sach_jhooth';
          return 'sach_jhooth';
        }

        case 'LogicalExpr': {
          const lt = checkExpr(node.left);
          const rt = checkExpr(node.right);
          if (lt !== 'error' && lt !== 'sach_jhooth') {
            typeMismatchCount++;
            errors.push({
              severity: 'error',
              errorType: 'Type Mismatch (Logical)',
              line: node.line,
              target: exprToString(node),
              message: `Logical operator '${node.op}' expects boolean condition, got '${lt}'.`,
              fix: `Use a relational or boolean expression.`
            });
          }
          if (rt !== 'error' && rt !== 'sach_jhooth') {
            typeMismatchCount++;
            errors.push({
              severity: 'error',
              errorType: 'Type Mismatch (Logical)',
              line: node.line,
              target: exprToString(node),
              message: `Logical operator '${node.op}' expects boolean condition, got '${rt}'.`,
              fix: `Use a relational or boolean expression.`
            });
          }
          node.inferredType = 'sach_jhooth';
          return 'sach_jhooth';
        }

        default:
          return 'error';
      }
    }

    function visitStmts(stmts) {
      for (const stmt of stmts) {
        visitStmt(stmt);
      }
    }

    function visitStmt(stmt) {
      if (!stmt) return;
      switch (stmt.kind) {
        case 'VarDecl': {
          let initType = null;
          if (stmt.init) {
            initType = checkExpr(stmt.init);
            if (!isAssignable(stmt.dataType, initType)) {
              typeMismatchCount++;
              errors.push({
                severity: 'error',
                errorType: 'Type Mismatch (Initialization)',
                line: stmt.line,
                target: `${stmt.dataType} ${stmt.name} = ${exprToString(stmt.init)}`,
                message: `Cannot assign '${initType}' value to variable '${stmt.name}' of type '${stmt.dataType}'.`,
                fix: `Change the expression to type '${stmt.dataType}' or change the variable type.`
              });
            }
          }
          addSymbol({
            name: stmt.name,
            type: stmt.dataType,
            kind: 'variable',
            lineDeclared: stmt.line,
            initialized: Boolean(stmt.init),
            arraySize: '—',
            sizeBytes: TYPE_BYTES[stmt.dataType] || 4,
            mutable: stmt.isMutable || true,
            valuePreview: stmt.init ? exprToString(stmt.init) : 'uninitialized'
          });
          sddTrace.push({
            line: stmt.line,
            production: `S -> ${stmt.isMutable ? 'chal ' : ''}T id${stmt.init ? ' = E' : ''} mukya`,
            rule: `enter(${stmt.name}, ${stmt.dataType}, offset);${stmt.init ? ` check(${stmt.dataType}, ${initType})` : ''}`
          });
          break;
        }

        case 'ArrayDecl': {
          if (!Number.isInteger(stmt.size) || stmt.size <= 0) {
            arrayErrorCount++;
            errors.push({
              severity: 'error',
              errorType: 'Invalid Array Size',
              line: stmt.line,
              target: `${stmt.name}[${stmt.size}]`,
              message: `Array '${stmt.name}' must have a positive integer size (> 0).`,
              fix: `Specify a positive integer size, e.g., '${stmt.dataType} ${stmt.name}[5] mukya'.`
            });
          }
          const elemSize = TYPE_BYTES[stmt.dataType] || 4;
          addSymbol({
            name: stmt.name,
            type: stmt.dataType,
            kind: 'array',
            lineDeclared: stmt.line,
            initialized: true,
            arraySize: stmt.size,
            sizeBytes: Math.max(1, stmt.size) * elemSize,
            mutable: true,
            valuePreview: `array[${stmt.size}]`
          });
          sddTrace.push({
            line: stmt.line,
            production: `S -> T id [ num ] mukya`,
            rule: `enterArray(${stmt.name}, ${stmt.dataType}, len=${stmt.size}, width=${elemSize})`
          });
          break;
        }

        case 'AssignStmt': {
          const sym = lookupSymbol(stmt.name);
          const valType = checkExpr(stmt.value);
          if (!sym) {
            undeclaredCount++;
            errors.push({
              severity: 'error',
              errorType: 'Undeclared Variable',
              line: stmt.line,
              target: stmt.name,
              message: `Cannot assign to undeclared variable '${stmt.name}'.`,
              fix: `Declare '${stmt.name}' first (e.g., 'ank ${stmt.name} = 0 mukya').`
            });
          } else {
            if (sym.kind === 'array') {
              arrayErrorCount++;
              errors.push({
                severity: 'error',
                errorType: 'Invalid Array Assignment',
                line: stmt.line,
                target: stmt.name,
                message: `Cannot assign scalar value directly to array '${stmt.name}'. Use '${stmt.name}[index] = ...'.`,
                fix: `Specify an array index: '${stmt.name}[0] = ${exprToString(stmt.value)} mukya'.`
              });
            } else if (!isAssignable(sym.type, valType)) {
              typeMismatchCount++;
              errors.push({
                severity: 'error',
                errorType: 'Type Mismatch (Assignment)',
                line: stmt.line,
                target: `${stmt.name} = ${exprToString(stmt.value)}`,
                message: `Cannot assign '${valType}' to '${stmt.name}' of type '${sym.type}'.`,
                fix: `Ensure the right-hand expression evaluates to '${sym.type}'.`
              });
            }
            sym.initialized = true;
          }
          sddTrace.push({
            line: stmt.line,
            production: 'S -> id = E mukya',
            rule: `p = lookup(${stmt.name}); check(p.type, ${valType})`
          });
          break;
        }

        case 'ArrayAssign': {
          const sym = lookupSymbol(stmt.name);
          const idxType = checkExpr(stmt.index);
          const valType = checkExpr(stmt.value);
          if (!sym) {
            undeclaredCount++;
            errors.push({
              severity: 'error',
              errorType: 'Undeclared Array',
              line: stmt.line,
              target: stmt.name,
              message: `Array '${stmt.name}' is not declared.`,
              fix: `Declare '${stmt.name}' as an array before assigning elements.`
            });
          } else {
            if (sym.kind !== 'array') {
              arrayErrorCount++;
              errors.push({
                severity: 'error',
                errorType: 'Invalid Array Indexing',
                line: stmt.line,
                target: `${stmt.name}[...]`,
                message: `'${stmt.name}' is not an array.`,
                fix: `Declare '${stmt.name}' as an array or remove '[...]'.`
              });
            }
            if (idxType !== 'error' && idxType !== 'ank') {
              typeMismatchCount++;
              errors.push({
                severity: 'error',
                errorType: 'Type Mismatch (Array Index)',
                line: stmt.line,
                target: exprToString(stmt.index),
                message: `Array index must be 'ank', found '${idxType}'.`,
                fix: `Use an integer ('ank') index.`
              });
            }
            if (stmt.index.kind === 'Literal' && stmt.index.literalType === 'ank' && sym.kind === 'array') {
              if (stmt.index.value < 0 || stmt.index.value >= sym.arraySize) {
                arrayErrorCount++;
                errors.push({
                  severity: 'error',
                  errorType: 'Array Index Out of Bounds',
                  line: stmt.line,
                  target: `${stmt.name}[${stmt.index.value}]`,
                  message: `Index ${stmt.index.value} out of bounds for '${stmt.name}[${sym.arraySize}]'.`,
                  fix: `Use index in range 0..${sym.arraySize - 1}.`
                });
              }
            }
            if (!isAssignable(sym.type, valType)) {
              typeMismatchCount++;
              errors.push({
                severity: 'error',
                errorType: 'Type Mismatch (Array Element)',
                line: stmt.line,
                target: `${stmt.name}[...] = ${exprToString(stmt.value)}`,
                message: `Cannot store '${valType}' into '${sym.type}' array '${stmt.name}'.`,
                fix: `Assign a '${sym.type}' value.`
              });
            }
          }
          sddTrace.push({
            line: stmt.line,
            production: 'S -> id [ E1 ] = E2 mukya',
            rule: `checkIndex(${idxType}, ank); checkElem(${sym ? sym.type : '?'}, ${valType})`
          });
          break;
        }

        case 'PrintStmt': {
          const et = checkExpr(stmt.expr);
          sddTrace.push({
            line: stmt.line,
            production: 'S -> chhapo E mukya',
            rule: `emitPrint(E.place, type=${et})`
          });
          break;
        }

        case 'InputStmt': {
          const sym = lookupSymbol(stmt.name);
          if (!sym) {
            undeclaredCount++;
            errors.push({
              severity: 'error',
              errorType: 'Undeclared Variable (Input)',
              line: stmt.line,
              target: stmt.name,
              message: `Cannot read input into undeclared variable '${stmt.name}'.`,
              fix: `Declare '${stmt.name}' before 'pucho ${stmt.name} mukya'.`
            });
          } else {
            sym.initialized = true;
          }
          sddTrace.push({
            line: stmt.line,
            production: 'S -> pucho id mukya',
            rule: `p = lookup(${stmt.name}); p.initialized = true`
          });
          break;
        }

        case 'ReturnStmt': {
          const rt = checkExpr(stmt.expr);
          if (!inFunction) {
            errors.push({
              severity: 'warning',
              errorType: 'Return Outside Function',
              line: stmt.line,
              target: 'vapasi',
              message: `'vapasi' statement appears outside a 'kamm' function body.`,
              fix: `Move 'vapasi' inside a 'kamm' function definition.`
            });
          }
          sddTrace.push({
            line: stmt.line,
            production: 'S -> vapasi E mukya',
            rule: `checkReturnScope(inFunc=${inFunction || 'none'}); type=${rt}`
          });
          break;
        }

        case 'IfStmt': {
          checkExpr(stmt.condition);
          sddTrace.push({
            line: stmt.line,
            production: 'S -> je ( C ) :',
            rule: `checkBool(C.type == sach_jhooth); pushScope(block_${stmt.line})`
          });
          scopeStack.push({ name: `block:je@${stmt.line}`, symbols: new Map(), nextOffset: 0 });
          visitStmts(stmt.thenBody);
          scopeStack.pop();

          for (const eb of stmt.elifBranches) {
            checkExpr(eb.condition);
            scopeStack.push({ name: `block:nahin_ta_je@${eb.line}`, symbols: new Map(), nextOffset: 0 });
            visitStmts(eb.body);
            scopeStack.pop();
          }

          if (stmt.elseBody.length > 0) {
            scopeStack.push({ name: `block:nahin_ta@${stmt.line}`, symbols: new Map(), nextOffset: 0 });
            visitStmts(stmt.elseBody);
            scopeStack.pop();
          }
          break;
        }

        case 'WhileStmt': {
          checkExpr(stmt.condition);
          sddTrace.push({
            line: stmt.line,
            production: 'S -> jadon_tak ( C ) :',
            rule: `checkBool(C.type == sach_jhooth); pushScope(loop_${stmt.line})`
          });
          scopeStack.push({ name: `block:jadon_tak@${stmt.line}`, symbols: new Map(), nextOffset: 0 });
          visitStmts(stmt.body);
          scopeStack.pop();
          break;
        }

        case 'FuncDecl': {
          addSymbol({
            name: stmt.name,
            type: 'kamm',
            kind: 'function',
            lineDeclared: stmt.line,
            initialized: true,
            arraySize: '—',
            sizeBytes: 0,
            mutable: false,
            valuePreview: `(${stmt.params.map(p => `${p.dataType} ${p.name}`).join(', ')})`
          });

          const prevFunc = inFunction;
          inFunction = stmt.name;
          scopeStack.push({ name: `local:${stmt.name}`, symbols: new Map(), nextOffset: 0 });
          for (const p of stmt.params) {
            addSymbol({
              name: p.name,
              type: p.dataType,
              kind: 'parameter',
              lineDeclared: p.line,
              initialized: true,
              arraySize: '—',
              sizeBytes: TYPE_BYTES[p.dataType] || 4,
              mutable: true,
              valuePreview: 'param'
            });
          }
          sddTrace.push({
            line: stmt.line,
            production: `S -> kamm ${stmt.name}(PL) :`,
            rule: `enterFunc(${stmt.name}); newActivationRecord(local:${stmt.name})`
          });
          visitStmts(stmt.body);
          scopeStack.pop();
          inFunction = prevFunc;
          break;
        }
      }
    }

    visitStmts(ast.body || []);

    const errorOnlyCount = errors.filter(e => e.severity === 'error').length;
    const warningCount = errors.filter(e => e.severity === 'warning').length;
    const passed = errorOnlyCount === 0;
    const status = !passed ? 'Failed' : (warningCount > 0 ? 'Warning' : 'Successful');

    const checks = [
      {
        name: 'Variable Declaration & Lookup',
        status: undeclaredCount === 0 ? 'Pass' : 'Fail',
        detail: undeclaredCount === 0 ? 'All identifiers declared before use' : `${undeclaredCount} undeclared identifier(s)`
      },
      {
        name: 'Duplicate Declaration Check',
        status: duplicateCount === 0 ? 'Pass' : 'Fail',
        detail: duplicateCount === 0 ? 'No duplicate declarations in same scope' : `${duplicateCount} duplicate(s) found`
      },
      {
        name: 'Data Type Compatibility',
        status: typeMismatchCount === 0 ? 'Pass' : 'Fail',
        detail: typeMismatchCount === 0 ? 'All assignments & expressions type-safe' : `${typeMismatchCount} type mismatch(es)`
      },
      {
        name: 'Array Bounds & Index Types',
        status: arrayErrorCount === 0 ? 'Pass' : 'Fail',
        detail: arrayErrorCount === 0 ? 'Array declarations & accesses valid' : `${arrayErrorCount} array semantic error(s)`
      }
    ];

    return {
      passed,
      status,
      symbolTable,
      activationRecords: Object.values(activationRecords),
      sddTrace,
      errors,
      checks,
      summary: {
        symbols: symbolTable.length,
        errors: errorOnlyCount,
        warnings: warningCount,
        frames: Object.keys(activationRecords).length
      }
    };
  }

  return {
    TYPE_BYTES,
    runSemanticAnalyzer
  };
});
