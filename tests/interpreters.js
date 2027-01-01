/**
 * Test helpers: two small interpreters used to prove that Phase 4 is correct.
 * runAST executes the syntax tree, runTAC executes intermediate code. Every
 * version of the intermediate code must print exactly what the tree prints.
 * They are for the test suite only and are not loaded by the IDE.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PunjabiTestInterpreters = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULTS = { ank: 0, dasham: 0, likhat: '""', akhar: "' '", sach_jhooth: false };
  const MAX_STEPS = 200000;

  function arithmetic(op, type, a, b) {
    if (type === 'likhat') return a.slice(0, -1) + b.slice(1);
    if ((op === '/' || op === '%') && b === 0) throw new Error('division by zero');
    switch (op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return type === 'ank' ? Math.trunc(a / b) : a / b;
      default: return a % b;
    }
  }

  function compare(op, a, b) {
    switch (op) {
      case '<': return a < b;
      case '<=': return a <= b;
      case '>': return a > b;
      case '>=': return a >= b;
      case '==': return a === b;
      default: return a !== b;
    }
  }

  // Runs `body(print)`; a runtime error becomes the last line of output.
  function collect(body) {
    const output = [];
    try {
      body(v => output.push(String(v === 0 ? 0 : v)));
    } catch (err) {
      output.push(`ERROR ${err.message}`);
    }
    return output;
  }

  function stepCounter() {
    let steps = 0;
    return () => { if (++steps > MAX_STEPS) throw new Error('too many steps'); };
  }

  function runAST(ast, inputs) {
    return collect((print) => {
      const input = [...(inputs || [])];
      const tick = stepCounter();
      const globals = new Map();
      const BREAK = { jump: 'break' }, CONTINUE = { jump: 'continue' };

      function evaluate(n, frame) {
        const store = (sym) => (sym.frame === 'global' ? globals : frame);
        switch (n.kind) {
          case 'Literal': return n.value;
          case 'Identifier': return store(n.sym).get(n.sym.irName);
          case 'ArrayAccess': {
            const i = evaluate(n.index, frame);
            return element(store(n.sym).get(n.sym.irName), i);
          }
          case 'UnaryExpr': {
            const v = evaluate(n.operand, frame);
            return n.op === 'na' ? !v : -v;
          }
          case 'BinaryExpr': {
            const a = evaluate(n.left, frame);
            return arithmetic(n.op, n.inferredType, a, evaluate(n.right, frame));
          }
          case 'RelExpr': {
            const a = evaluate(n.left, frame);
            return compare(n.op, a, evaluate(n.right, frame));
          }
          case 'LogicalExpr': {
            const a = evaluate(n.left, frame);
            return n.op === 'ate' ? a && evaluate(n.right, frame) : a || evaluate(n.right, frame);
          }
          case 'CallExpr': {
            const args = n.args.map(a => evaluate(a, frame));
            const local = new Map(n.fn.params.map((p, i) => [p.sym.irName, args[i]]));
            const result = execute(n.fn.body, local);
            return result ? result.value : undefined;
          }
        }
        throw new Error(`cannot evaluate ${n.kind}`);
      }

      function element(array, i) {
        if (i < 0 || i >= array.length) throw new Error('array index out of bounds');
        return array[i];
      }

      // Returns undefined, BREAK, CONTINUE or { value } for 'vapasi'.
      function execute(stmts, frame) {
        for (const s of stmts) {
          const result = executeOne(s, frame);
          if (result) return result;
        }
        return undefined;
      }

      function loop(frame, test, body, step) {
        while (test()) {
          tick();
          const result = body();
          if (result === BREAK) return undefined;
          if (result && result !== CONTINUE) return result;
          if (step) step();
        }
        return undefined;
      }

      function executeOne(s, frame) {
        tick();
        const store = (sym) => (sym.frame === 'global' ? globals : frame);
        const assign = (sym, v) => { store(sym).set(sym.irName, v); };
        switch (s.kind) {
          case 'FuncDecl': return undefined;
          case 'VarDecl': assign(s.sym, s.init ? evaluate(s.init, frame) : DEFAULTS[s.dataType]); return undefined;
          case 'ArrayDecl': assign(s.sym, new Array(s.size).fill(DEFAULTS[s.dataType])); return undefined;
          case 'AssignStmt': assign(s.sym, evaluate(s.value, frame)); return undefined;
          case 'ArrayAssign': {
            const i = evaluate(s.index, frame);
            const v = evaluate(s.value, frame);
            const array = store(s.sym).get(s.sym.irName);
            element(array, i);
            array[i] = v;
            return undefined;
          }
          case 'PrintStmt': print(evaluate(s.expr, frame)); return undefined;
          case 'InputStmt': assign(s.sym, input.shift()); return undefined;
          case 'CallStmt': evaluate(s.call, frame); return undefined;
          case 'ReturnStmt': return { value: s.expr ? evaluate(s.expr, frame) : undefined };
          case 'BreakStmt': return BREAK;
          case 'ContinueStmt': return CONTINUE;
          case 'IfStmt': {
            if (evaluate(s.condition, frame)) return execute(s.thenBody, frame);
            for (const b of s.elifBranches) if (evaluate(b.condition, frame)) return execute(b.body, frame);
            return execute(s.elseBody, frame);
          }
          case 'WhileStmt': return loop(frame, () => evaluate(s.condition, frame), () => execute(s.body, frame));
          case 'DoWhileStmt': {
            let first = true;
            return loop(frame, () => { const go = first || evaluate(s.condition, frame); first = false; return go; }, () => execute(s.body, frame));
          }
          case 'ForStmt': {
            if (s.iterable) {
              const array = store(s.iterable.sym).get(s.iterable.sym.irName);
              let i = 0;
              return loop(frame, () => i < array.length, () => { assign(s.sym, array[i]); return execute(s.body, frame); }, () => { i++; });
            }
            const from = evaluate(s.start, frame), to = evaluate(s.end, frame);
            assign(s.sym, from);
            const value = () => store(s.sym).get(s.sym.irName);
            return loop(frame, () => value() <= to, () => execute(s.body, frame), () => assign(s.sym, value() + 1));
          }
          case 'SwitchStmt': {
            const v = evaluate(s.expr, frame);
            const match = s.cases.find(c => c.value.value === v);
            const result = execute(match ? match.body : s.defaultBody || [], frame);
            return result === BREAK ? undefined : result;
          }
        }
        throw new Error(`cannot execute ${s.kind}`);
      }

      execute(ast.body, globals);
    });
  }

  function runTAC(code, globalNames, inputs) {
    return collect((print) => {
      const isGlobal = new Set(globalNames);
      const input = [...(inputs || [])];
      const tick = stepCounter();
      const globals = new Map();
      const entry = new Map(code.filter(i => i.op === 'func_begin').map(i => [i.arg1, i.index]));
      const base = code[0].index;
      let frame = new Map();
      let params = [];
      const calls = [];
      let pc = base;

      const store = (name) => (isGlobal.has(name) ? globals : frame);
      const set = (name, v) => store(name).set(name, v);
      const read = (arg) => {
        if (/^-?\d/.test(arg)) return Number(arg);
        if (/^["']/.test(arg)) return arg;
        if (arg === 'sach' || arg === 'jhooth') return arg === 'sach';
        if (!store(arg).has(arg)) throw new Error(`'${arg}' was read before it was written`);
        return store(arg).get(arg);
      };
      const slot = (array, offset) => {
        const i = offset / array.width;
        if (i < 0 || i >= array.data.length) throw new Error('array index out of bounds');
        return i;
      };
      const leave = (value) => {
        const caller = calls.pop();
        frame = caller.frame;
        pc = caller.pc;
        if (caller.result !== '—') set(caller.result, value);
      };

      for (;;) {
        tick();
        const ins = code[pc - base];
        if (!ins) throw new Error(`no instruction at ${pc}`);
        pc++;
        switch (ins.op) {
          case '=': set(ins.result, read(ins.arg1)); break;
          case 'inttofloat': set(ins.result, read(ins.arg1)); break;
          case 'uminus': set(ins.result, -read(ins.arg1)); break;
          case '=[]': {
            const array = store(ins.arg1).get(ins.arg1);
            set(ins.result, array.data[slot(array, read(ins.arg2))]);
            break;
          }
          case '[]=': {
            const array = store(ins.result).get(ins.result);
            array.data[slot(array, read(ins.arg1))] = read(ins.arg2);
            break;
          }
          case 'alloc': set(ins.result, { width: ins.arg2 / ins.arg1, data: new Array(Number(ins.arg1)).fill(DEFAULTS[ins.type]) }); break;
          case 'if_rel': if (compare(ins.relOp, read(ins.arg1), read(ins.arg2))) pc = ins.target; break;
          case 'goto': pc = ins.target; break;
          case 'print': print(read(ins.arg1)); break;
          case 'input': set(ins.result, input.shift()); break;
          case 'param': params.push(read(ins.arg1)); break;
          case 'call':
            calls.push({ frame, pc, result: ins.result });
            frame = new Map();
            pc = entry.get(ins.arg1) + 1;
            break;
          case 'param_decl': set(ins.result, params.shift()); break;
          case 'return': leave(ins.arg1 === '—' ? undefined : read(ins.arg1)); break;
          case 'func_end': leave(undefined); break;
          case 'halt': return;
          default: set(ins.result, arithmetic(ins.op, ins.type, read(ins.arg1), read(ins.arg2)));
        }
      }
    });
  }

  return { runAST, runTAC };
});
