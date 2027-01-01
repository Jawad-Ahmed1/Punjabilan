/**
 * PunjabiLang Phase 4: Intermediate Code Generation
 * Implements:
 * - Tree forms for each expression: syntax tree and minimal DAG
 * - Linear forms: postfix notation and Three Address Code (TAC)
 * - Quadruples, Triples, Indirect Triples (built from the same instructions)
 * - Backpatching (truelist / falselist / nextlist / breaklist / continuelist)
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
  function runICG(ast, semanticResult) {
    const instructions = [];
    const originalIncomplete = [];
    const conditionLists = [];
    const backpatchOps = [];
    const loopRecords = [];
    const arrayRecords = [];
    const temporaries = [];
    const loops = []; // address range and source of each loop, for Phase 5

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
      loops.push({ word, line: stmt.line, start: info.start, body: info.body, end: info.end, stmt, before });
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
    const representations = buildRepresentations(tac, new Set(temporaries.map(t => t.name)));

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
      loops,
      metrics: {
        originalCount: tac.length,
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

  return {
    TYPE_WIDTH,
    runICG,
    formatTacLine,
    // Shared with Phase 5 (src/optimizer.js)
    BASE_ADDR, valueFields, definedName, isNumberText, bodiesOf, hasCall
  };
});
