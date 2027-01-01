/**
 * PunjabiLang Phase 4: Intermediate Code Generation & Optimization
 * Implements:
 * - Tree forms for each expression: syntax tree and minimal DAG
 * - Linear forms: postfix notation and Three Address Code (TAC)
 * - Quadruples, Triples, Indirect Triples (built from the same instructions)
 * - Backpatching (truelist / falselist / nextlist / breaklist / continuelist)
 * - DAG construction per basic block & Common Subexpression Elimination
 * - Constant Folding, Loop-Invariant Code Motion & Loop Unrolling
 *
 * Input: an AST already annotated by Phase 3 with no semantic errors.
 *
 * Instruction set (one operation per instruction):
 *   x = y            x = y op z       x = uminus y     x = inttofloat y
 *   x = a[i]         a[i] = y         (i is a byte offset)
 *   if y rel z goto L                 goto L
 *   param y          x = call f, n    call f, n        return [y]
 *   alloc a, n       read x           print y          halt
 *   func_begin f     param_decl x     func_end f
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
  const DEFAULT_VALUE = { ank: '0', dasham: '0.0', likhat: '""', akhar: "' '", sach_jhooth: 'jhooth' };
  const BASE_ADDR = 100;
  const NONE = '—';

  const ARITHMETIC = new Set(['+', '-', '*', '/', '%']);
  const UNARY = new Set(['uminus', 'inttofloat']);

  // Which fields of an instruction are values it reads, and whether `result`
  // is a name it writes. Array names are handled separately.
  const VALUE_FIELDS = {
    '=': ['arg1'], 'uminus': ['arg1'], 'inttofloat': ['arg1'],
    '+': ['arg1', 'arg2'], '-': ['arg1', 'arg2'], '*': ['arg1', 'arg2'], '/': ['arg1', 'arg2'], '%': ['arg1', 'arg2'],
    '=[]': ['arg2'], '[]=': ['arg1', 'arg2'],
    'if_rel': ['arg1', 'arg2'], 'print': ['arg1'], 'param': ['arg1'], 'return': ['arg1']
  };
  const DEFINES_RESULT = new Set(['=', 'uminus', 'inttofloat', '+', '-', '*', '/', '%', '=[]', 'input', 'call', 'param_decl']);

  const valueFields = (ins) => VALUE_FIELDS[ins.op] || [];
  const definedName = (ins) => (DEFINES_RESULT.has(ins.op) && ins.result !== NONE ? ins.result : null);
  const isNumberText = (s) => /^-?\d+(\.\d+)?$/.test(s);
  const isLiteralText = (s) => isNumberText(s) || /^["']/.test(s) || s === 'sach' || s === 'jhooth';

  function formatTacLine(ins) {
    const target = ins.target !== null ? ins.target : '_';
    switch (ins.op) {
      case '=': return `${ins.index}: ${ins.result} = ${ins.arg1}`;
      case 'if_rel': return `${ins.index}: if ${ins.arg1} ${ins.relOp} ${ins.arg2} goto ${target}`;
      case 'goto': return `${ins.index}: goto ${target}`;
      case 'alloc': return `${ins.index}: alloc ${ins.result}, ${ins.arg1}  # ${ins.arg2} bytes`;
      case '[]=': return `${ins.index}: ${ins.result}[${ins.arg1}] = ${ins.arg2}`;
      case '=[]': return `${ins.index}: ${ins.result} = ${ins.arg1}[${ins.arg2}]`;
      case 'uminus':
      case 'inttofloat': return `${ins.index}: ${ins.result} = ${ins.op} ${ins.arg1}`;
      case 'print': return `${ins.index}: print ${ins.arg1}`;
      case 'input': return `${ins.index}: read ${ins.result}`;
      case 'param': return `${ins.index}: param ${ins.arg1}`;
      case 'call': return `${ins.index}: ${ins.result !== NONE ? `${ins.result} = ` : ''}call ${ins.arg1}, ${ins.arg2}`;
      case 'return': return `${ins.index}: return${ins.arg1 !== NONE ? ` ${ins.arg1}` : ''}`;
      case 'func_begin': return `${ins.index}: func_begin ${ins.arg1}`;
      case 'func_end': return `${ins.index}: func_end ${ins.arg1}`;
      case 'param_decl': return `${ins.index}: param_decl ${ins.result} (${ins.arg1})`;
      case 'halt': return `${ins.index}: halt`;
      default: return `${ins.index}: ${ins.result} = ${ins.arg1} ${ins.op} ${ins.arg2}`;
    }
  }

  // =========================================================================
  // AST helpers
  // =========================================================================
  const nameOf = (node) => (node.sym ? node.sym.irName : node.name);

  function expressionsOf(s) {
    switch (s.kind) {
      case 'VarDecl': return s.init ? [s.init] : [];
      case 'AssignStmt': return [s.value];
      case 'ArrayAssign': return [s.index, s.value];
      case 'PrintStmt':
      case 'ReturnStmt': return s.expr ? [s.expr] : [];
      case 'CallStmt': return [s.call];
      case 'IfStmt': return [s.condition, ...s.elifBranches.map(b => b.condition)];
      case 'WhileStmt':
      case 'DoWhileStmt': return [s.condition];
      case 'ForStmt': return s.iterable ? [] : [s.start, s.end];
      case 'SwitchStmt': return [s.expr];
      default: return [];
    }
  }

  function bodiesOf(s) {
    switch (s.kind) {
      case 'IfStmt': return [s.thenBody, ...s.elifBranches.map(b => b.body), s.elseBody];
      case 'SwitchStmt': return [...s.cases.map(c => c.body), s.defaultBody || []];
      case 'WhileStmt':
      case 'DoWhileStmt':
      case 'ForStmt': return [s.body];
      default: return [];
    }
  }

  function someStatement(stmts, test) {
    return stmts.some(s => test(s) || bodiesOf(s).some(b => someStatement(b, test)));
  }

  function hasCall(node) {
    switch (node.kind) {
      case 'CallExpr': return true;
      case 'ArrayAccess': return hasCall(node.index);
      case 'UnaryExpr': return hasCall(node.operand);
      case 'BinaryExpr':
      case 'RelExpr':
      case 'LogicalExpr': return hasCall(node.left) || hasCall(node.right);
      default: return false;
    }
  }

  const writesTo = (s, sym) => ['VarDecl', 'AssignStmt', 'InputStmt', 'ForStmt'].includes(s.kind) && s.sym === sym;
  const isLoop = (s) => ['WhileStmt', 'DoWhileStmt', 'ForStmt'].includes(s.kind);
  const isInt = (node) => node.kind === 'Literal' && node.literalType === 'ank';

  function compare(a, op, b) {
    switch (op) {
      case '<': return a < b;
      case '<=': return a <= b;
      case '>': return a > b;
      case '>=': return a >= b;
      case '==': return a === b;
      default: return a !== b;
    }
  }

  // Number of iterations if it is known at compile time: { trips } or { reason }.
  function countIterations(loop, before) {
    if (loop.kind === 'DoWhileStmt') return { reason: 'its test is at the bottom (karo)' };
    if (someStatement(loop.body, isLoop)) return { reason: 'it contains another loop' };
    if (someStatement(loop.body, s => ['BreakStmt', 'ContinueStmt', 'ReturnStmt'].includes(s.kind))) {
      return { reason: 'it can leave an iteration early (roko / agla / vapasi)' };
    }

    if (loop.kind === 'ForStmt') {
      if (someStatement(loop.body, s => writesTo(s, loop.sym))) return { reason: `'${loop.name}' is changed inside the loop` };
      if (loop.iterable) return { trips: loop.iterable.sym.arraySize };
      if (!isInt(loop.start) || !isInt(loop.end)) return { reason: 'its range limits are not constants' };
      return { trips: Math.max(0, loop.end.value - loop.start.value + 1) };
    }

    const cond = loop.condition;
    if (cond.kind !== 'RelExpr' || cond.left.kind !== 'Identifier' || !isInt(cond.right) || cond.left.sym.type !== 'ank') {
      return { reason: 'its condition is not "variable compared with a constant"' };
    }
    const sym = cond.left.sym;
    const callsFunction = (s) => expressionsOf(s).some(hasCall);
    if (someStatement(loop.body, callsFunction)) return { reason: 'it calls a function that could change the counter' };

    const isStep = (s) => s.kind === 'AssignStmt' && s.sym === sym && s.value.kind === 'BinaryExpr' &&
      ['+', '-'].includes(s.value.op) && s.value.left.kind === 'Identifier' && s.value.left.sym === sym && isInt(s.value.right);
    const steps = loop.body.filter(isStep);
    let writes = 0;
    someStatement(loop.body, s => { if (writesTo(s, sym)) writes++; return false; });
    if (steps.length !== 1 || writes !== 1) return { reason: `'${sym.name}' does not change by one constant step` };

    let start = null;
    for (let i = before.length - 1; i >= 0; i--) {
      const s = before[i];
      if (someStatement([s], x => writesTo(x, sym)) || someStatement([s], callsFunction)) {
        const value = s.kind === 'VarDecl' ? s.init : s.value;
        if (['VarDecl', 'AssignStmt'].includes(s.kind) && s.sym === sym && value && isInt(value)) start = value.value;
        break;
      }
    }
    if (start === null) return { reason: `the starting value of '${sym.name}' is not a known constant` };

    const step = steps[0].value.op === '+' ? steps[0].value.right.value : -steps[0].value.right.value;
    let trips = 0;
    for (let v = start; compare(v, cond.op, cond.right.value); v += step) {
      if (++trips > MAX_UNROLL_TRIPS) return { reason: `it runs more than ${MAX_UNROLL_TRIPS} times` };
    }
    return { trips };
  }
  const MAX_UNROLL_TRIPS = 1000;

  // =========================================================================
  // Expression representations: syntax tree, minimal DAG, postfix notation
  // =========================================================================
  // Every expression in the program in source order. Assignments include the
  // target, so 'x = a + b' is a tree with '=' at the root.
  function buildExpressions(ast) {
    const out = [];
    const add = (line, label, tree) => out.push({
      line, label, tree, dag: buildExpressionDAG(tree), postfix: toPostfix(tree),
      isSimple: tree.children.every(c => c.children.length === 0) && (tree.label === '=' || tree.children.length === 0)
    });
    const assign = (target, value) => ({ label: '=', children: [target, toTree(value)] });
    const variable = (s) => toTree({ ...s, kind: 'Identifier' });

    function visit(stmts) {
      for (const s of stmts) {
        switch (s.kind) {
          case 'VarDecl': if (s.init) add(s.line, 'assignment', assign(variable(s), s.init)); break;
          case 'AssignStmt': add(s.line, 'assignment', assign(variable(s), s.value)); break;
          case 'ArrayAssign': add(s.line, 'assignment', assign(toTree({ ...s, kind: 'ArrayAccess' }), s.value)); break;
          case 'PrintStmt': add(s.line, 'chhapo', toTree(s.expr)); break;
          case 'ReturnStmt': if (s.expr) add(s.line, 'vapasi', toTree(s.expr)); break;
          case 'CallStmt': add(s.line, 'call', toTree(s.call)); break;
          case 'IfStmt':
            add(s.line, 'je condition', toTree(s.condition));
            visit(s.thenBody);
            s.elifBranches.forEach(b => { add(b.line, 'nahin_ta_je condition', toTree(b.condition)); visit(b.body); });
            visit(s.elseBody);
            break;
          case 'WhileStmt': add(s.line, 'jadon_tak condition', toTree(s.condition)); visit(s.body); break;
          case 'DoWhileStmt': visit(s.body); add(s.condition.line, 'jadon_tak condition', toTree(s.condition)); break;
          case 'ForStmt':
            if (!s.iterable) { add(s.line, 'har start', toTree(s.start)); add(s.line, 'har end', toTree(s.end)); }
            visit(s.body);
            break;
          case 'SwitchStmt':
            add(s.line, 'chuno value', toTree(s.expr));
            bodiesOf(s).forEach(visit);
            break;
          case 'FuncDecl': visit(s.body); break;
        }
      }
    }
    visit(ast.body);
    return out;
  }

  // Abstract syntax tree of one expression: { label, children }. `changeable`
  // marks globals, whose value a function call may change.
  function toTree(n) {
    const leaf = (label, changeable) => ({ label, children: [], changeable: Boolean(changeable) });
    const isGlobal = n.sym && n.sym.frame === 'global';
    switch (n.kind) {
      case 'Literal': return leaf(String(n.raw));
      case 'Identifier': return leaf(nameOf(n), isGlobal);
      case 'ArrayAccess': return { label: '[]', children: [leaf(nameOf(n), isGlobal), toTree(n.index)] };
      case 'CallExpr': return { label: `call ${n.name}`, children: n.args.map(toTree), isCall: true };
      case 'UnaryExpr': return { label: n.op === '-' ? 'uminus' : n.op, children: [toTree(n.operand)] };
      default: return {
        label: n.op,
        children: [toTree(n.left), toTree(n.right)],
        commutes: n.op === '*' || (n.op === '+' && n.inferredType !== 'likhat')
      };
    }
  }

  // Value-number method: a node that already exists is reused, which makes the
  // DAG the smallest form of the tree. Two calls are never the same node.
  function buildExpressionDAG(tree) {
    const nodes = [];
    const known = new Map();
    let calls = 0;
    let treeSize = 0;
    function visit(t) {
      treeSize++;
      const children = t.children.map(visit);
      if (t.isCall) calls++;
      const operands = t.commutes ? [...children].sort() : children;
      const key = JSON.stringify([t.label, operands, t.isCall || t.changeable ? calls : 0]);
      if (known.has(key)) return known.get(key);
      const number = nodes.length + 1;
      nodes.push({ number, label: t.label, children, reused: false });
      known.set(key, number);
      return number;
    }
    visit(tree);
    const parents = nodes.flatMap(n => n.children);
    nodes.forEach(n => { n.reused = parents.filter(p => p === n.number).length > 1; });
    return { nodes, treeSize };
  }

  // Operands first, then the operator. A call shows how many arguments it takes.
  function toPostfix(tree) {
    const tokens = tree.children.flatMap(toPostfix);
    tokens.push({ isCall: Boolean(tree.isCall), name: tree.label, text: tree.isCall ? `${tree.label}/${tree.children.length}` : tree.label, operands: tree.children.length });
    return tokens;
  }

  // =========================================================================
  // Code generation with backpatching
  // =========================================================================
  function runICG(ast, semanticResult, options) {
    const unrollFactor = (options && options.unrollFactor) || 2;
    const instructions = [];
    const originalIncomplete = [];
    const conditionLists = [];
    const backpatchOps = [];
    const loopRecords = [];
    const arrayRecords = [];
    const temporaries = [];
    const loops = []; // address ranges, used by the loop optimizers

    const userNames = new Set(semanticResult.symbolTable.map(s => s.irName));
    const globals = new Set(semanticResult.symbolTable.filter(s => s.frame === 'global').map(s => s.irName));
    let tempCount = 0;

    function newTemp(type) {
      let name;
      do { name = `t${tempCount++}`; } while (userNames.has(name));
      temporaries.push({ name, type });
      return name;
    }

    const nextInstr = () => BASE_ADDR + instructions.length;
    const field = (v) => (v === undefined || v === null ? NONE : String(v));

    function emit(op, arg1, arg2, result, extra) {
      const ins = {
        index: nextInstr(),
        op,
        arg1: field(arg1),
        arg2: field(arg2),
        result: field(result),
        relOp: (extra && extra.relOp) || null,
        target: null,
        isJump: op === 'if_rel' || op === 'goto',
        type: (extra && extra.type) || null,
        line: (extra && extra.line) || null
      };
      instructions.push(ins);
      originalIncomplete.push({ ...ins, text: formatTacLine(ins) });
      return ins.index;
    }
    const emitGoto = (line) => emit('goto', null, null, null, { line });

    function backpatch(list, target, reason) {
      if (list.length === 0) return;
      for (const addr of list) instructions[addr - BASE_ADDR].target = target;
      backpatchOps.push({ list: [...list], target, reason });
    }

    // ank -> dasham widening
    function coerce(place, fromType, toType, line) {
      if (toType !== 'dasham' || fromType !== 'ank') return place;
      if (isNumberText(place)) return `${place}.0`;
      const t = newTemp('dasham');
      emit('inttofloat', place, null, t, { type: 'dasham', line });
      return t;
    }

    // Evaluates left to right. A global read before a later call is copied
    // first, because the called function may change it.
    function genOperands(nodes) {
      return nodes.map((node, i) => {
        const place = genExpr(node);
        const isGlobal = node.kind === 'Identifier' && node.sym.frame === 'global';
        if (!isGlobal || !nodes.slice(i + 1).some(hasCall)) return place;
        const t = newTemp(node.inferredType);
        emit('=', place, null, t, { type: node.inferredType, line: node.line });
        return t;
      });
    }

    function genOffset(indexPlace, width, line) {
      const t = newTemp('ank');
      return { place: t, addr: emit('*', indexPlace, width, t, { type: 'ank', line }) };
    }

    function genExpr(node) {
      const line = node.line;
      switch (node.kind) {
        case 'Literal': return String(node.raw);
        case 'Identifier': return nameOf(node);
        case 'ArrayAccess': {
          const [indexPlace] = genOperands([node.index]);
          const width = TYPE_WIDTH[node.sym.type];
          const offset = genOffset(indexPlace, width, line);
          const t = newTemp(node.sym.type);
          const accessInstr = emit('=[]', nameOf(node), offset.place, t, { type: node.sym.type, line });
          arrayRecords.push({ kind: 'Array Read', array: nameOf(node), elemType: node.sym.type, width, indexExpr: indexPlace, offsetInstr: offset.addr, accessInstr, line });
          return t;
        }
        case 'CallExpr': return genCall(node, true);
        case 'BinaryExpr': {
          const type = node.inferredType;
          let [left, right] = genOperands([node.left, node.right]);
          left = coerce(left, node.left.inferredType, type, line);
          right = coerce(right, node.right.inferredType, type, line);
          const t = newTemp(type);
          emit(node.op, left, right, t, { type, line });
          return t;
        }
        case 'UnaryExpr':
          if (node.op === '-') {
            const place = genExpr(node.operand);
            const t = newTemp(node.inferredType);
            emit('uminus', place, null, t, { type: node.inferredType, line });
            return t;
          }
          return genBooleanValue(node);
        default: // RelExpr, LogicalExpr
          return genBooleanValue(node);
      }
    }

    // A condition used as a value: jump code that stores sach or jhooth.
    function genBooleanValue(node) {
      const t = newTemp('sach_jhooth');
      const cond = genCondition(node);
      backpatch(cond.truelist, nextInstr(), `${t}: condition is true -> store sach`);
      emit('=', 'sach', null, t, { type: 'sach_jhooth', line: node.line });
      const skip = emitGoto(node.line);
      backpatch(cond.falselist, nextInstr(), `${t}: condition is false -> store jhooth`);
      emit('=', 'jhooth', null, t, { type: 'sach_jhooth', line: node.line });
      backpatch([skip], nextInstr(), `${t}: value is ready`);
      return t;
    }

    function genCall(node, needsValue) {
      const places = genOperands(node.args).map((place, i) =>
        coerce(place, node.args[i].inferredType, node.fn.params[i].dataType, node.line));
      for (const place of places) emit('param', place, null, null, { line: node.line });
      const t = needsValue ? newTemp(node.inferredType) : null;
      emit('call', node.name, places.length, t, { type: needsValue ? node.inferredType : null, line: node.line });
      return t;
    }

    // Returns the addresses of jumps that still need a target.
    function genCondition(node) {
      if (node.kind === 'LogicalExpr') {
        const left = genCondition(node.left);
        const M = nextInstr();
        if (node.op === 'ate') {
          backpatch(left.truelist, M, `'ate': left side true -> test the right side at ${M}`);
          const right = genCondition(node.right);
          return { truelist: right.truelist, falselist: [...left.falselist, ...right.falselist] };
        }
        backpatch(left.falselist, M, `'jan': left side false -> test the right side at ${M}`);
        const right = genCondition(node.right);
        return { truelist: [...left.truelist, ...right.truelist], falselist: right.falselist };
      }
      if (node.kind === 'UnaryExpr' && node.op === 'na') {
        const inner = genCondition(node.operand);
        return { truelist: inner.falselist, falselist: inner.truelist };
      }
      if (node.kind === 'Literal') {
        const jump = [emitGoto(node.line)];
        const lists = node.value ? { truelist: jump, falselist: [] } : { truelist: [], falselist: jump };
        conditionLists.push({ line: node.line, expr: String(node.raw), ...lists });
        return lists;
      }

      let left, right, relOp, type;
      if (node.kind === 'RelExpr') {
        [left, right] = genOperands([node.left, node.right]);
        const types = [node.left.inferredType, node.right.inferredType];
        type = types.includes('dasham') ? 'dasham' : types[0];
        left = coerce(left, types[0], type, node.line);
        right = coerce(right, types[1], type, node.line);
        relOp = node.op;
      } else {
        left = genExpr(node); // a sach_jhooth variable, element or call
        right = 'sach';
        relOp = '==';
        type = 'sach_jhooth';
      }
      const truelist = [emit('if_rel', left, right, null, { relOp, type, line: node.line })];
      const falselist = [emitGoto(node.line)];
      conditionLists.push({ line: node.line, expr: `${left} ${relOp} ${right}`, truelist, falselist });
      return { truelist, falselist };
    }

    // Each statement returns its nextlist: jumps to whatever follows it.
    const jumpScopes = []; // { loop, breaklist, continuelist }

    function genStmts(stmts) {
      let nextlist = [];
      stmts.forEach((stmt, i) => {
        backpatch(nextlist, nextInstr(), 'S.nextlist -> following statement');
        nextlist = genStmt(stmt, stmts.slice(0, i));
      });
      return nextlist;
    }

    function genLoopBody(body) {
      const scope = { loop: true, breaklist: [], continuelist: [] };
      jumpScopes.push(scope);
      scope.nextlist = genStmts(body);
      jumpScopes.pop();
      return scope;
    }

    function recordLoop(stmt, before, info) {
      const word = { WhileStmt: 'jadon_tak', DoWhileStmt: 'karo', ForStmt: 'har' }[stmt.kind];
      loops.push({ word, line: stmt.line, start: info.start, body: info.body, end: info.end, ...countIterations(stmt, before) });
      loopRecords.push({
        word,
        line: stmt.line,
        headerAddr: info.header,
        bodyAddr: info.body,
        truelist: info.truelist,
        falselist: info.falselist,
        breaklist: info.breaklist,
        continuelist: info.continuelist,
        backEdge: info.backEdge,
        exitAddr: nextInstr()
      });
    }

    // Shared by 'jadon_tak' and both 'har' forms:
    //   header: test -> body ... [step] goto header
    function genTopTestLoop(stmt, before, genTest, genPrologue, genStep) {
      const header = nextInstr();
      const { truelist, falselist } = genTest();
      const body = nextInstr();
      backpatch(truelist, body, `loop condition true -> body at ${body}`);
      if (genPrologue) genPrologue();
      const scope = genLoopBody(stmt.body);
      const repeat = genStep ? nextInstr() : header;
      backpatch([...scope.nextlist, ...scope.continuelist], repeat, genStep ? `end of body / agla -> step at ${repeat}` : `end of body / agla -> condition at ${repeat}`);
      if (genStep) genStep();
      const end = emitGoto(stmt.line);
      backpatch([end], header, `loop back-edge -> condition at ${header}`);
      recordLoop(stmt, before, { start: header, header, body, end, truelist, falselist, breaklist: scope.breaklist, continuelist: scope.continuelist, backEdge: [end] });
      return [...falselist, ...scope.breaklist];
    }

    function genRangeTest(left, relOp, right, line) {
      const truelist = [emit('if_rel', left, right, null, { relOp, type: 'ank', line })];
      const falselist = [emitGoto(line)];
      conditionLists.push({ line, expr: `${left} ${relOp} ${right}`, truelist, falselist });
      return { truelist, falselist };
    }

    function genIncrement(name, line) {
      const t = newTemp('ank');
      emit('+', name, 1, t, { type: 'ank', line });
      emit('=', t, null, name, { type: 'ank', line });
    }

    function genStmt(stmt, before) {
      const line = stmt.line;
      switch (stmt.kind) {
        case 'VarDecl':
        case 'AssignStmt': {
          const type = stmt.sym.type;
          const value = stmt.kind === 'VarDecl' ? stmt.init : stmt.value;
          const place = value ? coerce(genExpr(value), value.inferredType, type, line) : DEFAULT_VALUE[type];
          emit('=', place, null, nameOf(stmt), { type, line });
          return [];
        }
        case 'ArrayDecl': {
          const width = TYPE_WIDTH[stmt.dataType];
          const addr = emit('alloc', stmt.size, stmt.size * width, nameOf(stmt), { type: stmt.dataType, line });
          arrayRecords.push({ kind: 'Array Alloc', array: nameOf(stmt), elemType: stmt.dataType, width, indexExpr: NONE, offsetInstr: null, accessInstr: addr, line });
          return [];
        }
        case 'ArrayAssign': {
          const type = stmt.sym.type;
          const [indexPlace, rawValue] = genOperands([stmt.index, stmt.value]);
          const value = coerce(rawValue, stmt.value.inferredType, type, line);
          const width = TYPE_WIDTH[type];
          const offset = genOffset(indexPlace, width, line);
          const accessInstr = emit('[]=', offset.place, value, nameOf(stmt), { type, line });
          arrayRecords.push({ kind: 'Array Write', array: nameOf(stmt), elemType: type, width, indexExpr: indexPlace, offsetInstr: offset.addr, accessInstr, line });
          return [];
        }
        case 'PrintStmt':
          emit('print', genExpr(stmt.expr), null, null, { type: stmt.expr.inferredType, line });
          return [];
        case 'InputStmt':
          emit('input', null, null, nameOf(stmt), { type: stmt.sym.type, line });
          return [];
        case 'CallStmt':
          genCall(stmt.call, false);
          return [];
        case 'ReturnStmt': {
          let place = null;
          if (stmt.expr) {
            place = genExpr(stmt.expr);
            if (currentFunction) place = coerce(place, stmt.expr.inferredType, currentFunction.returnType, line);
          }
          if (currentFunction) emit('return', place, null, null, { line });
          else emit('halt', null, null, null, { line }); // 'vapasi' in the main program ends it
          return [];
        }
        case 'BreakStmt': {
          jumpScopes[jumpScopes.length - 1].breaklist.push(emitGoto(line));
          return [];
        }
        case 'ContinueStmt': {
          const loop = jumpScopes.filter(s => s.loop).pop();
          loop.continuelist.push(emitGoto(line));
          return [];
        }
        case 'IfStmt': {
          const branches = [{ condition: stmt.condition, body: stmt.thenBody, line, word: 'je' },
            ...stmt.elifBranches.map(b => ({ ...b, word: 'nahin_ta_je' }))];
          const exits = [];
          let falselist = [];
          branches.forEach((branch, i) => {
            backpatch(falselist, nextInstr(), `previous condition false -> nahin_ta_je at ${nextInstr()}`);
            const cond = genCondition(branch.condition);
            backpatch(cond.truelist, nextInstr(), `${branch.word} condition true -> block at ${nextInstr()}`);
            exits.push(...genStmts(branch.body));
            if (i < branches.length - 1 || stmt.elseBody.length > 0) exits.push(emitGoto(branch.line));
            falselist = cond.falselist;
          });
          if (stmt.elseBody.length === 0) return [...exits, ...falselist];
          backpatch(falselist, nextInstr(), `condition false -> nahin_ta block at ${nextInstr()}`);
          return [...exits, ...genStmts(stmt.elseBody)];
        }
        case 'WhileStmt':
          return genTopTestLoop(stmt, before, () => genCondition(stmt.condition));
        case 'DoWhileStmt': {
          const body = nextInstr();
          const scope = genLoopBody(stmt.body);
          const header = nextInstr();
          backpatch([...scope.nextlist, ...scope.continuelist], header, `end of body / agla -> condition at ${header}`);
          const { truelist, falselist } = genCondition(stmt.condition);
          backpatch(truelist, body, `loop condition true -> repeat body at ${body}`);
          recordLoop(stmt, before, { start: body, header, body, end: nextInstr() - 1, truelist, falselist, breaklist: scope.breaklist, continuelist: scope.continuelist, backEdge: truelist });
          return [...falselist, ...scope.breaklist];
        }
        case 'ForStmt': {
          const variable = nameOf(stmt);
          if (stmt.iterable) {
            const array = stmt.iterable.sym;
            const width = TYPE_WIDTH[array.type];
            const counter = newTemp('ank');
            emit('=', '0', null, counter, { type: 'ank', line });
            return genTopTestLoop(stmt, before,
              () => genRangeTest(counter, '<', String(array.arraySize), line),
              () => {
                const offset = genOffset(counter, width, line);
                const accessInstr = emit('=[]', array.irName, offset.place, variable, { type: array.type, line });
                arrayRecords.push({ kind: 'Array Read', array: array.irName, elemType: array.type, width, indexExpr: counter, offsetInstr: offset.addr, accessInstr, line });
              },
              () => genIncrement(counter, line));
          }
          // The limit is evaluated once, before the loop starts.
          let [from, to] = genOperands([stmt.start, stmt.end]);
          if (!isLiteralText(to)) {
            const limit = newTemp('ank');
            emit('=', to, null, limit, { type: 'ank', line });
            to = limit;
          }
          emit('=', from, null, variable, { type: 'ank', line });
          return genTopTestLoop(stmt, before, () => genRangeTest(variable, '<=', to, line), null, () => genIncrement(variable, line));
        }
        case 'SwitchStmt': {
          const value = genExpr(stmt.expr);
          const tests = stmt.cases.map(c => emit('if_rel', value, c.value.raw, null, { relOp: '==', type: stmt.expr.inferredType, line: c.line }));
          const noMatch = emitGoto(line);
          const scope = { loop: false, breaklist: [], continuelist: [] };
          jumpScopes.push(scope);
          const exits = [];
          stmt.cases.forEach((c, i) => {
            backpatch([tests[i]], nextInstr(), `surat ${c.value.raw} matches -> block at ${nextInstr()}`);
            exits.push(...genStmts(c.body));
            if (i < stmt.cases.length - 1 || stmt.defaultBody) exits.push(emitGoto(c.line));
          });
          if (stmt.defaultBody) {
            backpatch([noMatch], nextInstr(), `no surat matches -> hor at ${nextInstr()}`);
            exits.push(...genStmts(stmt.defaultBody));
          } else {
            exits.push(noMatch);
          }
          jumpScopes.pop();
          return [...exits, ...scope.breaklist];
        }
        default:
          throw new Error(`Intermediate code: unsupported statement '${stmt.kind}'`);
      }
    }

    // Main program first, then the functions, so execution can only enter a
    // function through 'call'.
    let currentFunction = null;
    const mainNext = genStmts(ast.body.filter(s => s.kind !== 'FuncDecl'));
    backpatch(mainNext, nextInstr(), 'program exit');
    emit('halt');
    for (const fn of ast.body.filter(s => s.kind === 'FuncDecl')) {
      currentFunction = fn;
      emit('func_begin', fn.name, null, null, { line: fn.line });
      for (const p of fn.params) emit('param_decl', p.dataType, null, nameOf(p), { type: p.dataType, line: p.line });
      backpatch(genStmts(fn.body), nextInstr(), `end of function '${fn.name}'`);
      emit('func_end', fn.name, null, null, { line: fn.line });
    }

    const tac = instructions.map(ins => ({ ...ins, text: formatTacLine(ins) }));
    const names = { temps: new Set(temporaries.map(t => t.name)), globals };
    const representations = buildRepresentations(tac, names.temps);
    const folding = foldConstants(tac, names);
    const dag = optimizeWithDAG(tac, names);
    const licm = moveInvariants(tac, loops, names);
    const unrolling = unrollLoops(tac, loops, unrollFactor);

    // All passes in sequence (unrolling is left out because it makes code longer).
    const program = toProgram(tac, loops);
    foldPass(program, names);
    licmPass(program, names);
    dagPass(program, names);
    removeDeadTemps(program, names);
    const finalTac = linearize(program);

    return {
      baseAddr: BASE_ADDR,
      temporaries,
      globals: [...globals],
      expressions: buildExpressions(ast),
      tac,
      ...representations,
      backpatching: {
        originalIncomplete,
        conditionLists,
        backpatchOps,
        finalPatched: tac,
        loops: loopRecords,
        arrays: arrayRecords
      },
      dag,
      constantFolding: folding,
      loopOptimization: licm,
      loopUnrolling: unrolling,
      finalTac,
      metrics: {
        originalCount: tac.length,
        dagOptimizedCount: dag.optimizedTac.length,
        foldedCount: folding.optimizedTac.length,
        loopOptimizedCount: licm.optimizedTac.length,
        unrolledCount: unrolling.unrolledTac.length,
        finalCount: finalTac.length,
        tempCount: temporaries.length,
        backpatchCount: backpatchOps.length
      }
    };
  }

  // =========================================================================
  // Quadruples, Triples, Indirect Triples
  // =========================================================================
  function buildRepresentations(tac, temps) {
    const quadruples = tac.map(ins => ({
      index: ins.index,
      op: ins.op === 'if_rel' ? `if ${ins.relOp}` : ins.op === 'input' ? 'read' : ins.op,
      arg1: ins.arg1,
      arg2: ins.arg2,
      result: ins.isJump ? String(ins.target) : ins.result
    }));

    // A triple has no result field: later triples refer to it as "(n)". That
    // only works for a temporary computed in exactly one place, so temporaries
    // that are assigned with '=' or more than once stay as names.
    const definitions = new Map();
    for (const ins of tac) {
      const name = definedName(ins);
      if (name && temps.has(name)) definitions.set(name, [...(definitions.get(name) || []), ins.op]);
    }
    const byPosition = (name) => definitions.has(name) && definitions.get(name).length === 1 && definitions.get(name)[0] !== '=';

    // 'if x < y goto L' and 'a[i] = x' need two triples each.
    const firstTriple = new Map();
    let count = 0;
    for (const ins of tac) {
      firstTriple.set(ins.index, count);
      count += ins.op === 'if_rel' || ins.op === '[]=' || (definedName(ins) && ins.op !== '=' && !['input', 'param_decl'].includes(ins.op) && !byPosition(ins.result)) ? 2 : 1;
    }

    const rows = [];
    const resultOf = new Map();
    const ref = (arg) => (resultOf.has(arg) ? `(${resultOf.get(arg)})` : arg);
    const add = (ins, op, arg1, arg2, target) => {
      rows.push({ index: rows.length, instrAddr: ins.index, op, arg1: arg1 || NONE, arg2: arg2 || NONE, target: target === undefined ? null : target });
      return rows.length - 1;
    };
    for (const ins of tac) {
      switch (ins.op) {
        case '=': add(ins, '=', ins.result, ref(ins.arg1)); break;
        case 'goto': add(ins, 'goto', null, null, firstTriple.get(ins.target)); break;
        case 'if_rel': {
          const test = add(ins, ins.relOp, ref(ins.arg1), ref(ins.arg2));
          add(ins, 'if', `(${test})`, null, firstTriple.get(ins.target));
          break;
        }
        case '[]=': {
          const place = add(ins, '[]=', ins.result, ref(ins.arg1));
          add(ins, '=', `(${place})`, ref(ins.arg2));
          break;
        }
        case 'alloc': add(ins, 'alloc', ins.result, ins.arg2); break;
        case 'input': add(ins, 'read', ins.result); break;
        case 'param_decl': add(ins, 'param_decl', ins.result, ins.arg1); break;
        default: {
          const n = add(ins, ins.op, ref(ins.arg1), ref(ins.arg2));
          if (!definedName(ins)) break;
          if (byPosition(ins.result)) resultOf.set(ins.result, n);
          else add(ins, '=', ins.result, `(${n})`);
        }
      }
    }

    const withTarget = (open, close) => rows.map(({ target, ...row }) => {
      if (target === null) return row;
      const text = `${open}${target}${close}`;
      return row.op === 'goto' ? { ...row, arg1: text } : { ...row, arg2: text };
    });
    const triples = withTarget('(', ')');
    // In indirect triples a jump names a slot of the statement list, so the
    // triples themselves never change when statements are reordered.
    const indirect = withTarget('[', ']');
    return {
      quadruples,
      triples,
      indirectTriples: {
        pointerTable: indirect.map((t, i) => ({
          pointerIndex: i,
          statementRef: `(${t.index})`,
          instrAddr: t.instrAddr,
          preview: [t.op, t.arg1, t.arg2].filter(x => x !== NONE).join(' ')
        })),
        triples: indirect
      }
    };
  }

  // =========================================================================
  // Optimizer infrastructure
  // =========================================================================
  // Optimizers work on { list, loops } where each instruction has a stable id
  // (`uid`) and jumps hold the uid of their target. Instructions can then be
  // added or marked `dead` freely; linearize() gives out the final addresses.
  function toProgram(tac, loops) {
    return {
      list: tac.map(ins => ({ ...ins, uid: ins.index })),
      loops: (loops || []).map(l => ({ ...l })),
      nextUid: BASE_ADDR + tac.length
    };
  }

  function linearize(program) {
    const address = new Map();
    let addr = BASE_ADDR;
    for (const ins of program.list) {
      address.set(ins.uid, addr); // a removed instruction stands for the next one kept
      if (!ins.dead) addr++;
    }
    return program.list.filter(ins => !ins.dead).map(({ uid, dead, ...ins }) => {
      const out = { ...ins, index: address.get(uid), target: ins.isJump ? address.get(ins.target) : null };
      out.text = formatTacLine(out);
      return out;
    });
  }

  function basicBlocks(program) {
    const targets = new Set(program.list.filter(ins => ins.isJump && !ins.dead).map(ins => ins.target));
    const blocks = [];
    let startNew = true;
    for (const ins of program.list) {
      if (startNew || targets.has(ins.uid) || ins.op === 'func_begin') blocks.push([]);
      blocks[blocks.length - 1].push(ins);
      startNew = ins.isJump || ['return', 'halt', 'func_end'].includes(ins.op);
    }
    return blocks.map(b => b.filter(ins => !ins.dead)).filter(b => b.length > 0);
  }

  const showInstruction = (ins) => formatTacLine(ins).replace(/^\d+: /, '');

  // Removes side-effect-free instructions whose temporary is never read.
  function removeDeadTemps(program, names) {
    for (let changed = true; changed;) {
      changed = false;
      const used = new Set();
      for (const ins of program.list) {
        if (!ins.dead) valueFields(ins).forEach(f => used.add(ins[f]));
      }
      for (const ins of program.list) {
        if (ins.dead || !names.temps.has(ins.result) || used.has(ins.result)) continue;
        if (ins.op === '=' || ins.op === '=[]' || isSafeToCompute(ins)) { ins.dead = true; changed = true; }
      }
    }
  }

  // Arithmetic that can never fail at run time (division needs a non-zero constant).
  function isSafeToCompute(ins) {
    if (ins.op === '/' || ins.op === '%') return isNumberText(ins.arg2) && Number(ins.arg2) !== 0;
    return ARITHMETIC.has(ins.op) || UNARY.has(ins.op);
  }

  // =========================================================================
  // Constant folding & propagation (inside each basic block)
  // =========================================================================
  function foldConstants(tac, names) {
    const program = toProgram(tac);
    const changes = foldPass(program, names);
    removeDeadTemps(program, names);
    return { applicable: changes.length > 0, changes, originalTac: tac, optimizedTac: linearize(program) };
  }

  function foldPass(program, names) {
    const changes = [];
    for (const block of basicBlocks(program)) {
      const known = new Map();
      for (const ins of block) {
        const before = showInstruction(ins);
        for (const f of valueFields(ins)) {
          if (known.has(ins[f])) ins[f] = known.get(ins[f]);
        }
        const value = evaluateConstant(ins);
        if (value !== null) Object.assign(ins, { op: '=', arg1: value, arg2: NONE });
        if (showInstruction(ins) !== before) changes.push({ line: ins.line, before, after: showInstruction(ins), folded: value !== null });

        const name = definedName(ins);
        if (name) {
          if (ins.op === '=' && isNumberText(ins.arg1)) known.set(name, ins.arg1);
          else known.delete(name);
        }
        if (ins.op === 'call') {
          for (const g of names.globals) known.delete(g);
        }
      }
    }
    return changes;
  }

  // Result as source text, or null when it cannot be computed exactly here.
  function evaluateConstant(ins) {
    const constantArgs = valueFields(ins).every(f => isNumberText(ins[f]));
    if (!constantArgs || !(ARITHMETIC.has(ins.op) || UNARY.has(ins.op))) return null;
    const a = Number(ins.arg1), b = Number(ins.arg2);
    let v;
    switch (ins.op) {
      case '+': v = a + b; break;
      case '-': v = a - b; break;
      case '*': v = a * b; break;
      case '/': if (b === 0) return null; v = ins.type === 'ank' ? Math.trunc(a / b) : a / b; break;
      case '%': if (b === 0) return null; v = a % b; break;
      case 'uminus': v = -a; break;
      default: v = a;
    }
    if (ins.type === 'ank') {
      return v >= -2147483648 && v <= 2147483647 ? String(v) : null; // must still fit in 4 bytes
    }
    const text = Number.isInteger(v) ? `${v}.0` : String(v);
    return isNumberText(text) && !Object.is(v, -0) ? text : null;
  }

  // =========================================================================
  // DAG construction & Common Subexpression Elimination (per basic block)
  // =========================================================================
  function optimizeWithDAG(tac, names) {
    const program = toProgram(tac);
    const { blocks, commonSubexpressions } = dagPass(program, names);
    removeDeadTemps(program, names);
    const optimizedTac = linearize(program);
    return {
      blocks,
      commonSubexpressions,
      originalCount: tac.length,
      optimizedCount: optimizedTac.length,
      savedInstructions: tac.length - optimizedTac.length,
      optimizedTac
    };
  }

  function dagPass(program, names) {
    const blocks = [];
    const commonSubexpressions = [];

    for (const block of basicBlocks(program)) {
      const nodes = [];
      const byId = new Map();
      const current = new Map(); // name -> id of the node holding its value now
      const existing = new Map(); // operation key -> node id
      const version = new Map(); // names and arrays: how often they changed here

      const addNode = (label, kind, children) => {
        const node = { id: `n${nodes.length}`, label, kind, children: children || [], attachedVars: [], reused: false };
        nodes.push(node);
        byId.set(node.id, node);
        return node.id;
      };
      const bump = (name) => version.set(name, (version.get(name) || 0) + 1);
      const leafLabel = (name) => name + '₀₁₂₃₄₅₆₇₈₉'.charAt(Math.min(9, version.get(name) || 0));
      const nodeFor = (name) => {
        if (!current.has(name)) current.set(name, addNode(isLiteralText(name) ? name : leafLabel(name), 'leaf'));
        return current.get(name);
      };
      const arrayNode = (array) => nodeFor(`${array}[]`);
      const forget = (name) => { bump(name); current.delete(name); };
      // A name (or literal) that holds this node's value right now.
      const holderOf = (id) => {
        for (const [name, nodeId] of current) if (nodeId === id && !name.endsWith('[]')) return name;
        return null;
      };
      const copies = new Set(); // temporaries that became plain copies

      const start = block[0].uid;
      for (const ins of block) {
        for (const f of valueFields(ins)) {
          if (copies.has(ins[f])) ins[f] = holderOf(current.get(ins[f])) || ins[f];
        }

        const name = definedName(ins);
        if (ARITHMETIC.has(ins.op) || UNARY.has(ins.op) || ins.op === '=[]') {
          const args = ins.op === '=[]' ? [arrayNode(ins.arg1), nodeFor(ins.arg2)] : valueFields(ins).map(f => nodeFor(ins[f]));
          const commutes = (ins.op === '+' || ins.op === '*') && ins.type !== 'likhat';
          const key = [ins.op, ins.type, ...(commutes ? [...args].sort() : args)].join('|');
          let id = existing.get(key);
          const holder = id ? holderOf(id) : null;
          if (id && holder) {
            byId.get(id).reused = true;
            commonSubexpressions.push({ line: ins.line, expr: showInstruction(ins), reused: holder, block: blocks.length });
            Object.assign(ins, { op: '=', arg1: holder, arg2: NONE });
            if (names.temps.has(name)) copies.add(name);
          } else if (!id) {
            id = addNode(ins.op, 'operator', args);
            existing.set(key, id);
          }
          if (!holder) copies.delete(name);
          current.set(name, id);
        } else if (ins.op === '=') {
          const id = nodeFor(ins.arg1);
          copies.delete(name);
          current.set(name, id);
        } else {
          if (name) { copies.delete(name); forget(name); }
          if (ins.op === '[]=') {
            addNode('[]=', 'operator', [arrayNode(ins.result), nodeFor(ins.arg1), nodeFor(ins.arg2)]);
            forget(`${ins.result}[]`);
          } else if (ins.op === 'alloc') {
            forget(`${ins.result}[]`);
          } else if (ins.op === 'call') {
            for (const g of names.globals) {
              if (g !== name) forget(g);
              forget(`${g}[]`);
            }
          }
        }
      }

      for (const [name, id] of current) {
        if (!isLiteralText(name) && !name.endsWith('[]')) byId.get(id).attachedVars.push(name);
      }
      if (nodes.some(n => n.kind === 'operator')) {
        blocks.push({ index: blocks.length, startUid: start, line: block[0].line, nodes, edges: nodes.flatMap(n => n.children.map(to => ({ from: n.id, to }))) });
      }
    }
    return { blocks, commonSubexpressions };
  }

  // =========================================================================
  // Loop-Invariant Code Motion
  // =========================================================================
  function moveInvariants(tac, loops, names) {
    const program = toProgram(tac, loops);
    const moved = licmPass(program, names);
    const explanations = moved.map(m => `Line ${m.line}: '${m.text}' gives the same value in every iteration, so it now runs once before the '${m.word}' loop of line ${m.loopLine}.`);
    if (loops.length === 0) explanations.push('No loop in this program.');
    else if (moved.length === 0) explanations.push(`Checked ${loops.length} loop(s): every calculation depends on a value that changes inside its loop, so nothing can move.`);
    return { applicable: loops.length > 0, loopCount: loops.length, hoistedCount: moved.length, moved, explanations, originalTac: tac, optimizedTac: linearize(program) };
  }

  // Only calculations stored in a temporary with a single definition move. They
  // have no side effects and cannot fail, so running them early is always safe.
  function licmPass(program, names) {
    const moved = [];
    const definitions = new Map();
    for (const ins of program.list) {
      const name = !ins.dead && definedName(ins);
      if (name) definitions.set(name, (definitions.get(name) || 0) + 1);
    }

    // Inner loops are recorded before the loops around them, so a calculation
    // can travel outwards through several loops.
    for (const loop of program.loops) {
      const position = (uid) => program.list.findIndex(ins => ins.uid === uid);
      const from = position(loop.start);
      const region = program.list.slice(from, position(loop.end) + 1).filter(ins => !ins.dead);
      const changing = new Set(region.map(definedName).filter(Boolean));
      if (region.some(ins => ins.op === 'call')) names.globals.forEach(g => changing.add(g));

      const hoisted = [];
      for (const ins of region) {
        if (!isSafeToCompute(ins) || !names.temps.has(ins.result) || definitions.get(ins.result) !== 1) continue;
        if (valueFields(ins).some(f => changing.has(ins[f]))) continue;
        changing.delete(ins.result);
        hoisted.push(ins);
        moved.push({ line: ins.line, text: showInstruction(ins), word: loop.word, loopLine: loop.line });
      }
      if (hoisted.length === 0) continue;

      // Leave dead markers behind so jumps to a moved instruction stay correct.
      const copies = hoisted.map(ins => ({ ...ins, uid: program.nextUid++ }));
      hoisted.forEach(ins => { ins.dead = true; });
      enterThrough(program, loop, copies);
    }
    return moved;
  }

  // Puts `code` directly before the loop; only jumps from outside run it.
  function enterThrough(program, loop, code) {
    const from = program.list.findIndex(ins => ins.uid === loop.start);
    const to = program.list.findIndex(ins => ins.uid === loop.end);
    program.list.forEach((ins, i) => {
      if (ins.isJump && ins.target === loop.start && (i < from || i > to)) ins.target = code[0].uid;
    });
    program.list.splice(from, 0, ...code);
    for (const other of program.loops) {
      if (other === loop || other.start !== loop.start) continue;
      const end = program.list.findIndex(ins => ins.uid === other.end);
      if (end > to + code.length) other.start = code[0].uid; // an enclosing loop that began at the same place
    }
  }

  // =========================================================================
  // Loop Unrolling
  // =========================================================================
  // With a known trip count N and factor k, the N mod k leftover iterations run
  // first without a test. The remaining count is then a multiple of k, so the
  // loop needs its original test only once every k iterations.
  function unrollLoops(tac, loops, factor) {
    const program = toProgram(tac, loops);
    const summaries = [];
    const explanations = [];

    for (const loop of program.loops) {
      const title = `'${loop.word}' loop at line ${loop.line}`;
      if (loop.reason) { explanations.push(`${title} was not unrolled: ${loop.reason}.`); continue; }
      if (loop.trips < factor) { explanations.push(`${title} was not unrolled: it runs only ${loop.trips} time(s).`); continue; }

      const bodyFrom = program.list.findIndex(ins => ins.uid === loop.body);
      const bodyTo = program.list.findIndex(ins => ins.uid === loop.end); // the back-edge goto
      const body = program.list.slice(bodyFrom, bodyTo);
      const remainder = loop.trips % factor;

      // Each copy is followed by `next`, so copies are built from the last one.
      const copyBody = (count, next) => {
        let code = [];
        for (let k = 0; k < count; k++) {
          const ids = new Map(body.map(ins => [ins.uid, program.nextUid++]));
          const following = next;
          const copy = body.map(ins => {
            let target = ins.target;
            if (ins.isJump) target = ids.has(target) ? ids.get(target) : (target === loop.start || target === loop.end ? following : target);
            return { ...ins, uid: ids.get(ins.uid), target };
          });
          next = copy[0].uid;
          code = [...copy, ...code];
        }
        return code;
      };

      const extra = copyBody(factor - 1, loop.end);
      const peeled = copyBody(remainder, loop.start);
      for (const ins of body) {
        if (ins.isJump && (ins.target === loop.start || ins.target === loop.end)) ins.target = extra[0].uid;
      }
      program.list.splice(bodyTo, 0, ...extra);
      if (peeled.length > 0) enterThrough(program, loop, peeled);

      summaries.push({ line: loop.line, word: loop.word, iterations: loop.trips, factor, mainChunks: Math.floor(loop.trips / factor), remainder });
      explanations.push(`${title} runs ${loop.trips} times. Its body is repeated ${factor} times per test, so the test runs ${Math.floor(loop.trips / factor) + 1} times instead of ${loop.trips + 1}${remainder ? `; ${remainder} leftover iteration(s) run first` : ''}.`);
    }
    if (loops.length === 0) explanations.push('No loop in this program.');

    return { applicable: summaries.length > 0, factor, summaries, explanations, originalTac: tac, unrolledTac: linearize(program) };
  }

  return {
    TYPE_WIDTH,
    runICG,
    formatTacLine
  };
});
