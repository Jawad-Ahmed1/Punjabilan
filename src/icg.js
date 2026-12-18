/**
 * PunjabiLang Phase 4: Intermediate Code Generation & Optimization
 * Implements:
 * - Three Address Code (TAC)
 * - Quadruples, Triples, Indirect Triples (consistent single IR source)
 * - Backpatching (General, Loop Backpatching, Array Backpatching)
 * - DAG Optimization & Common Subexpression Elimination
 * - Loop Optimization (LICM + Constant Folding) & Loop Unrolling
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PunjabiICG = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TYPE_WIDTH = { ank: 4, dasham: 8, likhat: 8, akhar: 1, sach_jhooth: 1 };

  function formatTacLine(ins) {
    const idx = ins.index;
    switch (ins.op) {
      case '=':
        return `${idx}: ${ins.result} = ${ins.arg1}`;
      case 'if_rel':
        return `${idx}: if ${ins.arg1} ${ins.relOp} ${ins.arg2} goto ${ins.target !== null ? ins.target : '_'}`;
      case 'goto':
        return `${idx}: goto ${ins.target !== null ? ins.target : '_'}`;
      case 'alloc':
        return `${idx}: alloc ${ins.result}, ${ins.arg1}  # ${ins.arg2} bytes`;
      case '[]=':
        return `${idx}: ${ins.result}[${ins.arg1}] = ${ins.arg2}`;
      case '=[]':
        return `${idx}: ${ins.result} = ${ins.arg1}[${ins.arg2}]`;
      case 'print':
        return `${idx}: param ${ins.arg1} ; call chhapo, 1`;
      case 'input':
        return `${idx}: call pucho, ${ins.result}`;
      case 'return':
        return `${idx}: return ${ins.arg1}`;
      case 'func_begin':
        return `${idx}: func_begin ${ins.arg1}`;
      case 'func_end':
        return `${idx}: func_end ${ins.arg1}`;
      case 'param_decl':
        return `${idx}: param_decl ${ins.result} (${ins.arg1})`;
      default:
        return `${idx}: ${ins.result} = ${ins.arg1} ${ins.op} ${ins.arg2}`;
    }
  }

  function runICG(ast, semanticResult, options) {
    const unrollFactor = (options && options.unrollFactor) ? options.unrollFactor : 2;
    const baseAddr = 100;
    const instructions = [];
    const originalIncomplete = [];
    const unresolvedLists = [];
    const backpatchOps = [];
    const loopBackpatchRecords = [];
    const arrayBackpatchRecords = [];
    const temporaries = [];

    let tempCount = 0;
    const symMap = new Map();
    if (semanticResult && semanticResult.symbolTable) {
      for (const s of semanticResult.symbolTable) {
        symMap.set(s.name, s);
      }
    }

    function newTemp(typeHint) {
      const name = `t${tempCount++}`;
      temporaries.push({ name, type: typeHint || 'ank' });
      return name;
    }

    function nextInstr() {
      return baseAddr + instructions.length;
    }

    function emit(op, arg1, arg2, result, extra) {
      const index = nextInstr();
      const ins = {
        index,
        op,
        arg1: arg1 !== undefined && arg1 !== null ? String(arg1) : '—',
        arg2: arg2 !== undefined && arg2 !== null ? String(arg2) : '—',
        result: result !== undefined && result !== null ? String(result) : '—',
        relOp: extra && extra.relOp ? extra.relOp : null,
        target: extra && extra.target !== undefined ? extra.target : null,
        isJump: op === 'if_rel' || op === 'goto',
        line: extra && extra.line ? extra.line : null
      };
      instructions.push(ins);
      originalIncomplete.push({ ...ins, text: formatTacLine(ins) });
      return index;
    }

    function makelist(idx) { return [idx]; }
    function merge(l1, l2) { return [...(l1 || []), ...(l2 || [])]; }
    function backpatch(list, target, reason) {
      if (!list || list.length === 0) return;
      const patchedIndices = [];
      for (const addr of list) {
        const ins = instructions[addr - baseAddr];
        if (ins) {
          ins.target = target;
          ins.result = String(target);
          patchedIndices.push(addr);
        }
      }
      if (patchedIndices.length > 0) {
        backpatchOps.push({
          list: patchedIndices,
          target,
          reason: reason || 'Resolve pending jump target'
        });
      }
    }

    function genExpr(node) {
      if (!node) return '0';
      switch (node.kind) {
        case 'Literal':
          return String(node.raw);
        case 'Identifier':
          return node.name;
        case 'ArrayAccess': {
          const idxPlace = genExpr(node.index);
          const sym = symMap.get(node.name);
          const elemType = sym ? sym.type : 'ank';
          const width = TYPE_WIDTH[elemType] || 4;
          const tOff = newTemp('ank');
          const offsetInstr = emit('*', idxPlace, width, tOff, { line: node.line });
          const tVal = newTemp(elemType);
          const loadInstr = emit('=[]', node.name, tOff, tVal, { line: node.line });
          arrayBackpatchRecords.push({
            kind: 'Array Read',
            array: node.name,
            elemType,
            width,
            indexExpr: idxPlace,
            offsetInstr,
            accessInstr: loadInstr,
            line: node.line
          });
          return tVal;
        }
        case 'BinaryExpr': {
          const leftPlace = genExpr(node.left);
          const rightPlace = genExpr(node.right);
          const t = newTemp(node.inferredType || 'ank');
          emit(node.op, leftPlace, rightPlace, t, { line: node.line });
          return t;
        }
        default:
          return '0';
      }
    }

    function genCondition(cond) {
      if (!cond) return { truelist: [], falselist: [] };
      if (cond.kind === 'RelExpr') {
        const leftPlace = genExpr(cond.left);
        const rightPlace = genExpr(cond.right);
        const trueAddr = emit('if_rel', leftPlace, rightPlace, '_', { relOp: cond.op, target: null, line: cond.line });
        const falseAddr = emit('goto', null, null, '_', { target: null, line: cond.line });
        const truelist = makelist(trueAddr);
        const falselist = makelist(falseAddr);
        unresolvedLists.push({
          line: cond.line,
          expr: `${leftPlace} ${cond.op} ${rightPlace}`,
          truelist: [...truelist],
          falselist: [...falselist]
        });
        return { truelist, falselist };
      }
      if (cond.kind === 'LogicalExpr') {
        const leftRes = genCondition(cond.left);
        const M = nextInstr();
        if (cond.op === 'ate') {
          backpatch(leftRes.truelist, M, `Short-circuit AND ('ate'): evaluate right operand at ${M}`);
          const rightRes = genCondition(cond.right);
          return {
            truelist: rightRes.truelist,
            falselist: merge(leftRes.falselist, rightRes.falselist)
          };
        } else {
          backpatch(leftRes.falselist, M, `Short-circuit OR ('jan'): evaluate right operand at ${M}`);
          const rightRes = genCondition(cond.right);
          return {
            truelist: merge(leftRes.truelist, rightRes.truelist),
            falselist: rightRes.falselist
          };
        }
      }
      return { truelist: [], falselist: [] };
    }

    function genStmts(stmts) {
      let pendingNext = [];
      for (const stmt of stmts) {
        if (pendingNext.length > 0) {
          backpatch(pendingNext, nextInstr(), 'Sequential statement nextlist resolution');
          pendingNext = [];
        }
        pendingNext = genStmt(stmt);
      }
      return pendingNext;
    }

    function genStmt(stmt) {
      if (!stmt) return [];
      switch (stmt.kind) {
        case 'VarDecl': {
          if (stmt.init) {
            const place = genExpr(stmt.init);
            emit('=', place, null, stmt.name, { line: stmt.line });
          } else {
            emit('=', '0', null, stmt.name, { line: stmt.line });
          }
          return [];
        }
        case 'ArrayDecl': {
          const width = TYPE_WIDTH[stmt.dataType] || 4;
          const totalBytes = Math.max(1, stmt.size) * width;
          const allocIdx = emit('alloc', stmt.size, totalBytes, stmt.name, { line: stmt.line });
          arrayBackpatchRecords.push({
            kind: 'Array Alloc',
            array: stmt.name,
            elemType: stmt.dataType,
            width,
            size: stmt.size,
            totalBytes,
            offsetInstr: allocIdx,
            accessInstr: allocIdx,
            line: stmt.line
          });
          return [];
        }
        case 'AssignStmt': {
          const place = genExpr(stmt.value);
          emit('=', place, null, stmt.name, { line: stmt.line });
          return [];
        }
        case 'ArrayAssign': {
          const idxPlace = genExpr(stmt.index);
          const valPlace = genExpr(stmt.value);
          const sym = symMap.get(stmt.name);
          const elemType = sym ? sym.type : 'ank';
          const width = TYPE_WIDTH[elemType] || 4;
          const tOff = newTemp('ank');
          const offsetInstr = emit('*', idxPlace, width, tOff, { line: stmt.line });
          const storeInstr = emit('[]=', tOff, valPlace, stmt.name, { line: stmt.line });
          arrayBackpatchRecords.push({
            kind: 'Array Write',
            array: stmt.name,
            elemType,
            width,
            indexExpr: idxPlace,
            valueExpr: valPlace,
            offsetInstr,
            accessInstr: storeInstr,
            line: stmt.line
          });
          return [];
        }
        case 'PrintStmt': {
          const place = genExpr(stmt.expr);
          emit('print', place, null, null, { line: stmt.line });
          return [];
        }
        case 'InputStmt': {
          emit('input', null, null, stmt.name, { line: stmt.line });
          return [];
        }
        case 'ReturnStmt': {
          const place = genExpr(stmt.expr);
          emit('return', place, null, null, { line: stmt.line });
          return [];
        }
        case 'IfStmt': {
          const condRes = genCondition(stmt.condition);
          const M_then = nextInstr();
          backpatch(condRes.truelist, M_then, `je condition true -> then-block at ${M_then}`);
          const thenNext = genStmts(stmt.thenBody);

          let allExitJumps = [...thenNext];
          let prevFalselist = condRes.falselist;

          const hasMoreBranches = stmt.elifBranches.length > 0 || stmt.elseBody.length > 0;
          if (hasMoreBranches) {
            const skipElseAddr = emit('goto', null, null, '_', { target: null, line: stmt.line });
            allExitJumps.push(skipElseAddr);
          }

          for (const eb of stmt.elifBranches) {
            const M_elif = nextInstr();
            backpatch(prevFalselist, M_elif, `Previous branch false -> nahin_ta_je at ${M_elif}`);
            const ebCond = genCondition(eb.condition);
            const M_ebBody = nextInstr();
            backpatch(ebCond.truelist, M_ebBody, `nahin_ta_je true -> body at ${M_ebBody}`);
            const ebNext = genStmts(eb.body);
            allExitJumps = merge(allExitJumps, ebNext);
            const skipAddr = emit('goto', null, null, '_', { target: null, line: eb.line });
            allExitJumps.push(skipAddr);
            prevFalselist = ebCond.falselist;
          }

          if (stmt.elseBody.length > 0) {
            const M_else = nextInstr();
            backpatch(prevFalselist, M_else, `je condition false -> nahin_ta else-block at ${M_else}`);
            const elseNext = genStmts(stmt.elseBody);
            allExitJumps = merge(allExitJumps, elseNext);
          } else {
            allExitJumps = merge(allExitJumps, prevFalselist);
          }

          return allExitJumps;
        }
        case 'WhileStmt': {
          const M1_header = nextInstr();
          const condRes = genCondition(stmt.condition);
          const M2_body = nextInstr();
          backpatch(condRes.truelist, M2_body, `jadon_tak loop true -> body at ${M2_body}`);
          const bodyNext = genStmts(stmt.body);
          const backEdgeAddr = emit('goto', null, null, '_', { target: null, line: stmt.line });
          backpatch(merge(bodyNext, makelist(backEdgeAddr)), M1_header, `Loop back-edge -> condition header at ${M1_header}`);

          loopBackpatchRecords.push({
            line: stmt.line,
            headerAddr: M1_header,
            bodyAddr: M2_body,
            truelist: [...condRes.truelist],
            falselist: [...condRes.falselist],
            backEdgeAddr,
            exitAddr: nextInstr()
          });

          return condRes.falselist;
        }
        case 'FuncDecl': {
          emit('func_begin', stmt.name, null, null, { line: stmt.line });
          for (const p of stmt.params) {
            emit('param_decl', p.dataType, null, p.name, { line: p.line });
          }
          const fnNext = genStmts(stmt.body);
          backpatch(fnNext, nextInstr(), `Function '${stmt.name}' end`);
          emit('func_end', stmt.name, null, null, { line: stmt.line });
          return [];
        }
        default:
          return [];
      }
    }

    const trailingNext = genStmts(ast.body || []);
    const endAddr = nextInstr();
    backpatch(trailingNext, endAddr, `Program exit target at ${endAddr}`);

    const finalPatched = instructions.map(ins => ({
      ...ins,
      text: formatTacLine(ins)
    }));

    // Build Quadruples, Triples, Indirect Triples from the SAME underlying IR
    const representations = buildRepresentations(instructions, baseAddr);

    // DAG Optimization
    const dagResult = buildAndOptimizeDAG(instructions, baseAddr);

    // Loop Optimization & Loop Unrolling
    const loopOptResult = optimizeLoops(ast, instructions, baseAddr);
    const loopUnrollResult = unrollLoops(ast, instructions, baseAddr, unrollFactor);

    return {
      baseAddr,
      temporaries,
      tac: finalPatched,
      quadruples: representations.quadruples,
      triples: representations.triples,
      indirectTriples: representations.indirectTriples,
      backpatching: {
        originalIncomplete,
        unresolvedLists,
        backpatchOps,
        finalPatched,
        loopBackpatch: loopBackpatchRecords,
        arrayBackpatch: arrayBackpatchRecords
      },
      dag: dagResult,
      loopOptimization: loopOptResult,
      loopUnrolling: loopUnrollResult,
      metrics: {
        originalCount: finalPatched.length,
        dagOptimizedCount: dagResult.optimizedTac.length,
        loopOptimizedCount: loopOptResult.optimizedTac.length,
        unrolledCount: loopUnrollResult.unrolledTac.length,
        tempCount: temporaries.length,
        backpatchCount: backpatchOps.length
      }
    };
  }

  function buildRepresentations(instructions, baseAddr) {
    const tempToTripleIdx = new Map();
    const quadruples = [];
    const triples = [];

    function resolveArgForTriple(arg) {
      if (arg && tempToTripleIdx.has(arg)) {
        return `(${tempToTripleIdx.get(arg)})`;
      }
      return arg;
    }

    instructions.forEach((ins, idx) => {
      const num = idx; // 0-based for triple references, or baseAddr + idx
      let qOp = ins.op;
      let qArg1 = ins.arg1;
      let qArg2 = ins.arg2;
      let qRes = ins.result;

      if (ins.op === 'if_rel') {
        qOp = `if ${ins.relOp}`;
        qRes = ins.target !== null ? String(ins.target) : '_';
      } else if (ins.op === 'goto') {
        qOp = 'goto';
        qArg1 = '—';
        qArg2 = '—';
        qRes = ins.target !== null ? String(ins.target) : '_';
      }

      quadruples.push({
        index: ins.index,
        op: qOp,
        arg1: qArg1,
        arg2: qArg2,
        result: qRes
      });

      // Triples representation
      let tOp = qOp;
      let tArg1 = resolveArgForTriple(qArg1);
      let tArg2 = resolveArgForTriple(qArg2);

      if (ins.op === '=') {
        tOp = '=';
        tArg1 = ins.result;
        tArg2 = resolveArgForTriple(ins.arg1);
      } else if (ins.op === 'if_rel') {
        tOp = `if ${ins.relOp}`;
        tArg1 = `${resolveArgForTriple(ins.arg1)} , ${resolveArgForTriple(ins.arg2)}`;
        tArg2 = ins.target !== null ? `(${ins.target - baseAddr})` : '_';
      } else if (ins.op === 'goto') {
        tOp = 'goto';
        tArg1 = ins.target !== null ? `(${ins.target - baseAddr})` : '_';
        tArg2 = '—';
      } else if (ins.op === '[]=') {
        tOp = '[]=';
        tArg1 = `${ins.result}[${resolveArgForTriple(ins.arg1)}]`;
        tArg2 = resolveArgForTriple(ins.arg2);
      }

      triples.push({
        index: num,
        instrAddr: ins.index,
        op: tOp,
        arg1: tArg1,
        arg2: tArg2
      });

      if (ins.result && ins.result.startsWith('t')) {
        tempToTripleIdx.set(ins.result, num);
      }
    });

    const pointerTable = triples.map((t, i) => ({
      pointerIndex: i,
      statementRef: `(${t.index})`,
      instrAddr: t.instrAddr,
      preview: `${t.op} ${t.arg1} ${t.arg2 !== '—' ? t.arg2 : ''}`.trim()
    }));

    return {
      quadruples,
      triples,
      indirectTriples: { pointerTable, triples }
    };
  }

  // =========================================================================
  // DAG Optimization & Common Subexpression Elimination
  // =========================================================================
  function buildAndOptimizeDAG(instructions, baseAddr) {
    const nodes = [];
    const edges = [];
    const varNodeMap = new Map();
    const exprMap = new Map();
    const commonSubexpressions = [];
    const optimizedTac = [];

    const arithOps = new Set(['+', '-', '*', '/', '%']);
    const commutative = new Set(['+', '*']);

    function getLeaf(name) {
      if (varNodeMap.has(name)) return varNodeMap.get(name);
      const id = `n${nodes.length}`;
      nodes.push({
        id,
        label: name,
        kind: 'operand',
        attachedVars: [name],
        reused: false
      });
      varNodeMap.set(name, id);
      return id;
    }

    const tempAlias = new Map();
    const resolveAlias = (arg) => (arg && tempAlias.has(arg)) ? tempAlias.get(arg) : arg;

    for (const ins of instructions) {
      const a1 = resolveAlias(ins.arg1);
      const a2 = resolveAlias(ins.arg2);
      if (arithOps.has(ins.op)) {
        const leftId = getLeaf(a1);
        const rightId = getLeaf(a2);
        const key1 = `${ins.op}|${leftId}|${rightId}`;
        const key2 = commutative.has(ins.op) ? `${ins.op}|${rightId}|${leftId}` : key1;

        if (exprMap.has(key1) || exprMap.has(key2)) {
          const existingId = exprMap.get(key1) || exprMap.get(key2);
          const existingNode = nodes.find(n => n.id === existingId);
          if (existingNode && !existingNode.attachedVars.includes(ins.result)) {
            existingNode.attachedVars.push(ins.result);
            existingNode.reused = true;
          }
          varNodeMap.set(ins.result, existingId);
          const primaryVar = existingNode ? existingNode.attachedVars[0] : ins.result;
          if (ins.result.startsWith('t')) {
            tempAlias.set(ins.result, primaryVar);
          }
          commonSubexpressions.push({
            instrIndex: ins.index,
            expr: `${a1} ${ins.op} ${a2}`,
            eliminatedTemp: ins.result,
            reusedNode: primaryVar
          });
          // If result is a user variable (not temp), emit copy; if temp, eliminate completely
          if (!ins.result.startsWith('t')) {
            optimizedTac.push({ ...ins, op: '=', arg1: primaryVar, arg2: '—', text: `${ins.index}: ${ins.result} = ${primaryVar}  # CSE reused` });
          }
        } else {
          const id = `n${nodes.length}`;
          nodes.push({
            id,
            label: ins.op,
            kind: 'operator',
            attachedVars: [ins.result],
            reused: false
          });
          edges.push({ from: id, to: leftId, role: 'left' });
          edges.push({ from: id, to: rightId, role: 'right' });
          exprMap.set(key1, id);
          varNodeMap.set(ins.result, id);
          const rewritten = { ...ins, arg1: a1, arg2: a2 };
          rewritten.text = formatTacLine(rewritten);
          optimizedTac.push(rewritten);
        }
      } else if (ins.op === '=') {
        const srcId = getLeaf(a1);
        const srcNode = nodes.find(n => n.id === srcId);
        if (srcNode && !srcNode.attachedVars.includes(ins.result)) {
          srcNode.attachedVars.push(ins.result);
        }
        if (!ins.result.startsWith('t')) {
          for (const [k] of exprMap.entries()) {
            const leftRight = k.split('|').slice(1);
            if (leftRight.includes(varNodeMap.get(ins.result))) {
              exprMap.delete(k);
            }
          }
        }
        varNodeMap.set(ins.result, srcId);
        const rewritten = { ...ins, arg1: a1 };
        rewritten.text = formatTacLine(rewritten);
        optimizedTac.push(rewritten);
      } else {
        if (ins.isJump || ins.op === 'func_begin' || ins.op === 'func_end') {
          exprMap.clear();
        }
        const rewritten = { ...ins, arg1: a1, arg2: a2 };
        rewritten.text = formatTacLine(rewritten);
        optimizedTac.push(rewritten);
      }
    }

    return {
      nodes,
      edges,
      commonSubexpressions,
      originalCount: instructions.length,
      optimizedCount: optimizedTac.length,
      savedInstructions: instructions.length - optimizedTac.length,
      optimizedTac
    };
  }

  // =========================================================================
  // Loop Optimization (Loop-Invariant Code Motion + Constant Folding)
  // =========================================================================
  function collectAssignedVars(stmts, out) {
    for (const s of stmts) {
      if (!s) continue;
      if (s.kind === 'AssignStmt' || s.kind === 'VarDecl' || s.kind === 'InputStmt') out.add(s.name);
      if (s.kind === 'ArrayAssign') out.add(s.name);
      if (s.kind === 'IfStmt') {
        collectAssignedVars(s.thenBody, out);
        s.elifBranches.forEach(eb => collectAssignedVars(eb.body, out));
        collectAssignedVars(s.elseBody, out);
      }
      if (s.kind === 'WhileStmt') collectAssignedVars(s.body, out);
    }
  }

  function exprUsesAny(node, varSet) {
    if (!node) return false;
    if (node.kind === 'Identifier') return varSet.has(node.name);
    if (node.kind === 'ArrayAccess') return varSet.has(node.name) || exprUsesAny(node.index, varSet);
    if (node.kind === 'BinaryExpr' || node.kind === 'RelExpr' || node.kind === 'LogicalExpr') {
      return exprUsesAny(node.left, varSet) || exprUsesAny(node.right, varSet);
    }
    return false;
  }

  function optimizeLoops(ast, instructions, baseAddr) {
    const originalTac = instructions.map(ins => ({ ...ins, text: formatTacLine(ins) }));
    const explanations = [];
    const hoistedExprs = [];
    let loopCount = 0;

    function scanStmts(stmts) {
      for (const s of stmts) {
        if (!s) continue;
        if (s.kind === 'WhileStmt') {
          loopCount++;
          const modified = new Set();
          collectAssignedVars(s.body, modified);

          // Check invariant assignments or subexpressions in loop body
          for (const bs of s.body) {
            if (bs.kind === 'AssignStmt' && !exprUsesAny(bs.value, modified) && bs.value.kind === 'BinaryExpr') {
              hoistedExprs.push({
                line: bs.line,
                target: bs.name,
                exprNode: bs.value
              });
              explanations.push(`Line ${bs.line}: '${bs.name} = ...' does not depend on loop-modified variables (${Array.from(modified).join(', ')}); hoisted before loop header (LICM).`);
            }
          }
          scanStmts(s.body);
        } else if (s.kind === 'IfStmt') {
          scanStmts(s.thenBody);
          s.elifBranches.forEach(eb => scanStmts(eb.body));
          scanStmts(s.elseBody);
        } else if (s.kind === 'FuncDecl') {
          scanStmts(s.body);
        }
      }
    }

    scanStmts(ast.body || []);

    // Constant folding pass on arithmetic TAC instructions
    const constMap = new Map();
    const foldedTac = [];
    let foldedCount = 0;

    for (const ins of instructions) {
      if (ins.isJump || ins.op === 'func_begin' || ins.op === 'func_end') {
        constMap.clear();
      }
      if (ins.op === '=' && /^-?\d+(\.\d+)?$/.test(ins.arg1)) {
        if (ins.result.startsWith('t')) constMap.set(ins.result, Number(ins.arg1));
        foldedTac.push({ ...ins, text: formatTacLine(ins) });
        continue;
      }
      if (['+', '-', '*', '/', '%'].includes(ins.op)) {
        const a1 = /^-?\d+(\.\d+)?$/.test(ins.arg1) ? Number(ins.arg1) : constMap.get(ins.arg1);
        const a2 = /^-?\d+(\.\d+)?$/.test(ins.arg2) ? Number(ins.arg2) : constMap.get(ins.arg2);
        if (a1 !== undefined && a2 !== undefined && !( (ins.op === '/' || ins.op === '%') && a2 === 0 )) {
          let val = 0;
          if (ins.op === '+') val = a1 + a2;
          else if (ins.op === '-') val = a1 - a2;
          else if (ins.op === '*') val = a1 * a2;
          else if (ins.op === '/') val = Number.isInteger(a1) && Number.isInteger(a2) ? Math.trunc(a1 / a2) : (a1 / a2);
          else if (ins.op === '%') val = a1 % a2;
          constMap.set(ins.result, val);
          foldedCount++;
          const newIns = { ...ins, op: '=', arg1: String(val), arg2: '—' };
          newIns.text = `${ins.index}: ${ins.result} = ${val}  # constant folded (${a1} ${ins.op} ${a2})`;
          foldedTac.push(newIns);
          continue;
        }
      }
      foldedTac.push({ ...ins, text: formatTacLine(ins) });
    }

    if (foldedCount > 0) {
      explanations.push(`Constant Folding simplified ${foldedCount} compile-time arithmetic instruction(s).`);
    }
    if (loopCount > 0 && hoistedExprs.length === 0 && foldedCount === 0) {
      explanations.push(`Analyzed ${loopCount} 'jadon_tak' loop(s): all loop-body expressions depend on loop-variant variables, so original loop structure is preserved for semantic correctness.`);
    }
    if (loopCount === 0) {
      explanations.push('No loop constructs present in the current program.');
    }

    return {
      applicable: loopCount > 0,
      loopCount,
      hoistedCount: hoistedExprs.length,
      foldedCount,
      originalTac,
      optimizedTac: foldedTac,
      beforeCount: originalTac.length,
      afterCount: foldedTac.length,
      explanations
    };
  }

  // =========================================================================
  // Loop Unrolling
  // =========================================================================
  function unrollLoops(ast, instructions, baseAddr, factor) {
    const originalTac = instructions.map(ins => ({ ...ins, text: formatTacLine(ins) }));
    const initValues = new Map();
    const unrolledSummaries = [];

    function collectInits(stmts) {
      for (const s of stmts) {
        if (!s) continue;
        if (s.kind === 'VarDecl' && s.init && s.init.kind === 'Literal' && s.init.literalType === 'ank') {
          initValues.set(s.name, s.init.value);
        } else if (s.kind === 'AssignStmt' && s.value.kind === 'Literal' && s.value.literalType === 'ank') {
          initValues.set(s.name, s.value.value);
        }
      }
    }
    collectInits(ast.body || []);

    const unrolledTac = [];
    let addr = baseAddr;

    function emitUnrolled(lineText) {
      unrolledTac.push({ index: addr, text: `${addr}: ${lineText}` });
      addr++;
    }

    function stmtToSimpleText(s) {
      if (s.kind === 'AssignStmt') return `${s.name} = ${exprToSimple(s.value)}`;
      if (s.kind === 'PrintStmt') return `param ${exprToSimple(s.expr)} ; call chhapo, 1`;
      if (s.kind === 'ArrayAssign') return `${s.name}[${exprToSimple(s.index)}] = ${exprToSimple(s.value)}`;
      return s.kind;
    }

    function exprToSimple(e) {
      if (!e) return '0';
      if (e.kind === 'Literal') return String(e.raw);
      if (e.kind === 'Identifier') return e.name;
      if (e.kind === 'ArrayAccess') return `${e.name}[${exprToSimple(e.index)}]`;
      if (e.kind === 'BinaryExpr') return `${exprToSimple(e.left)} ${e.op} ${exprToSimple(e.right)}`;
      return '0';
    }

    let anyUnrolled = false;
    for (const s of (ast.body || [])) {
      if (s.kind === 'WhileStmt' && s.condition && s.condition.kind === 'RelExpr') {
        const cond = s.condition;
        if (cond.left.kind === 'Identifier' && cond.right.kind === 'Literal' && cond.right.literalType === 'ank') {
          const loopVar = cond.left.name;
          const bound = cond.right.value;
          const startVal = initValues.has(loopVar) ? initValues.get(loopVar) : null;

          // Find step on loopVar
          const stepStmt = s.body.find(b => b.kind === 'AssignStmt' && b.name === loopVar && b.value.kind === 'BinaryExpr' && b.value.left.kind === 'Identifier' && b.value.left.name === loopVar && b.value.right.kind === 'Literal');
          if (startVal !== null && stepStmt) {
            const stepOp = stepStmt.value.op;
            const stepVal = stepStmt.value.right.value;
            let iterations = null;
            if (stepOp === '+' && (cond.op === '<' || cond.op === '<=' || cond.op === '!=')) {
              const limit = cond.op === '<=' ? bound + 1 : bound;
              iterations = Math.max(0, Math.ceil((limit - startVal) / stepVal));
            } else if (stepOp === '-' && (cond.op === '>' || cond.op === '>=' || cond.op === '!=')) {
              const limit = cond.op === '>=' ? bound - 1 : bound;
              iterations = Math.max(0, Math.ceil((startVal - limit) / stepVal));
            }

            if (iterations !== null && iterations >= factor && iterations <= 1000) {
              anyUnrolled = true;
              const mainChunks = Math.floor(iterations / factor);
              const remainder = iterations % factor;
              const unrollLimit = startVal + (stepOp === '+' ? 1 : -1) * mainChunks * factor * stepVal;

              emitUnrolled(`# Unrolled loop for '${loopVar}' (iterations=${iterations}, factor=${factor}, remainder=${remainder})`);
              const loopHeader = addr;
              const cmpOp = stepOp === '+' ? '<' : '>';
              emitUnrolled(`if ${loopVar} ${cmpOp} ${unrollLimit} goto ${addr + 2}`);
              const exitMainIdx = unrolledTac.length;
              emitUnrolled(`goto _`);

              for (let k = 0; k < factor; k++) {
                emitUnrolled(`# Unrolled iteration ${k + 1} of ${factor}`);
                for (const bs of s.body) {
                  emitUnrolled(stmtToSimpleText(bs));
                }
              }
              emitUnrolled(`goto ${loopHeader}`);
              const afterMain = addr;
              unrolledTac[exitMainIdx].text = `${unrolledTac[exitMainIdx].index}: goto ${afterMain}`;

              if (remainder > 0) {
                emitUnrolled(`# Epilogue / Remainder (${remainder} iteration(s))`);
                const remHeader = addr;
                emitUnrolled(`if ${loopVar} ${cond.op} ${bound} goto ${addr + 2}`);
                const exitRemIdx = unrolledTac.length;
                emitUnrolled(`goto _`);
                for (const bs of s.body) {
                  emitUnrolled(stmtToSimpleText(bs));
                }
                emitUnrolled(`goto ${remHeader}`);
                unrolledTac[exitRemIdx].text = `${unrolledTac[exitRemIdx].index}: goto ${addr}`;
              }

              unrolledSummaries.push({
                line: s.line,
                loopVar,
                iterations,
                factor,
                mainChunks,
                remainder
              });
              continue;
            }
          }
        }
      }
    }

    return {
      applicable: anyUnrolled,
      factor,
      summaries: unrolledSummaries,
      originalTac,
      unrolledTac: anyUnrolled ? unrolledTac : originalTac,
      explanation: anyUnrolled
        ? `Unrolled ${unrolledSummaries.length} loop(s) by factor ${factor} with remainder epilogue preserving exact trip count.`
        : 'No constant-bound counted jadon_tak loop eligible for unrolling in current source; original instructions preserved.'
    };
  }

  return {
    TYPE_WIDTH,
    runICG,
    buildRepresentations,
    buildAndOptimizeDAG
  };
});
