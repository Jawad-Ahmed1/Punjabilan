/**
 * PunjabiLang Phase 5: Loop Optimization
 * Implements, in this order:
 * - Leader selection and basic block construction
 * - Program Flow Graph (PFG), one for the main program and one per function
 * - Control Flow Analysis (CFA): dominators, back edges and cycles
 * - Loop-Invariant Code Motion & Loop Unrolling -> optimized code
 *
 * Input: the result of runICG() from Phase 4.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./icg.js'));
  } else {
    root.PunjabiOptimizer = factory(root.PunjabiICG);
  }
})(typeof self !== 'undefined' ? self : this, function (icgModule) {
  'use strict';

  const { BASE_ADDR, formatTacLine, valueFields, definedName, isNumberText, bodiesOf, hasCall } = icgModule;
  const ARITHMETIC = new Set(['+', '-', '*', '/', '%']);
  const UNARY = new Set(['uminus', 'inttofloat']);

  const ENDS_FLOW = new Set(['return', 'halt', 'func_end']);

  function runOptimizer(icg, options) {
    const names = { temps: new Set(icg.temporaries.map(t => t.name)), globals: new Set(icg.globals) };
    const leaders = selectLeaders(icg.tac);
    const blocks = buildBlocks(icg.tac, leaders);
    const graphs = buildFlowGraphs(blocks);
    graphs.forEach(graph => analyzeControlFlow(graph, icg.loops));

    const program = toProgram(icg.tac, icg.loops);
    const moved = licmPass(program, names);
    const afterMotion = linearize(program);
    const unrolling = unrollPass(program, (options && options.unrollFactor) || 2);

    return {
      originalTac: icg.tac,
      leaders,
      blocks,
      graphs,
      cycleCount: graphs.reduce((sum, g) => sum + g.cycles.length, 0),
      loopCount: icg.loops.length,
      codeMotion: { moved, tac: afterMotion },
      unrolling,
      optimizedTac: linearize(program)
    };
  }

  // =========================================================================
  // Leaders and basic blocks
  // =========================================================================
  // Rule 1: the first instruction (of the program or of a function).
  // Rule 2: the target of a jump.
  // Rule 3: the instruction right after a jump, return or halt.
  function selectLeaders(tac) {
    const jumpsTo = new Map();
    for (const ins of tac.filter(i => i.isJump)) jumpsTo.set(ins.target, [...(jumpsTo.get(ins.target) || []), ins.index]);

    const leaders = [];
    tac.forEach((ins, i) => {
      const reasons = [];
      const previous = tac[i - 1];
      if (i === 0) reasons.push({ rule: 1, text: 'first instruction of the program' });
      else if (ins.op === 'func_begin') reasons.push({ rule: 1, text: `first instruction of function ${ins.arg1}` });
      if (jumpsTo.has(ins.index)) reasons.push({ rule: 2, text: `target of the jump at ${jumpsTo.get(ins.index).join(', ')}` });
      if (previous && ins.op !== 'func_begin' && (previous.isJump || ENDS_FLOW.has(previous.op))) {
        reasons.push({ rule: 3, text: `comes right after the ${previous.isJump ? 'jump' : previous.op} at ${previous.index}` });
      }
      if (reasons.length > 0) leaders.push({ index: ins.index, text: ins.text, reasons });
    });
    return leaders;
  }

  // A block starts at a leader and ends just before the next one.
  function buildBlocks(tac, leaders) {
    return leaders.map((leader, i) => {
      const next = leaders[i + 1];
      const instructions = tac.filter(ins => ins.index >= leader.index && (!next || ins.index < next.index));
      return { name: `B${i + 1}`, start: leader.index, end: instructions[instructions.length - 1].index, instructions };
    });
  }

  // =========================================================================
  // Program flow graph
  // =========================================================================
  function buildFlowGraphs(blocks) {
    const graphs = [];
    const blockAt = new Map(blocks.map(b => [b.start, b.name]));
    blocks.forEach((block, i) => {
      const first = block.instructions[0];
      if (i === 0 || first.op === 'func_begin') graphs.push({ title: i === 0 ? 'Main program' : `Function ${first.arg1}`, blocks: [], edges: [] });
      const graph = graphs[graphs.length - 1];
      graph.blocks.push(block);

      const last = block.instructions[block.instructions.length - 1];
      const connect = (to, label) => {
        if (!graph.edges.some(e => e.from === block.name && e.to === to)) graph.edges.push({ from: block.name, to, label });
      };
      const conditional = last.op === 'if_rel';
      if (last.isJump) connect(blockAt.get(last.target), conditional ? 'true' : '');
      if (last.op !== 'goto' && !ENDS_FLOW.has(last.op)) connect(blocks[i + 1].name, conditional ? 'false' : '');
    });
    return graphs;
  }

  // =========================================================================
  // Control flow analysis
  // =========================================================================
  // Adds to the graph: reachable blocks, dominators, back edges and cycles.
  // An edge n -> h is a back edge when h dominates n, and each back edge closes
  // one cycle (its natural loop).
  function analyzeControlFlow(graph, sourceLoops) {
    const successors = (name) => graph.edges.filter(e => e.from === name).map(e => e.to);
    const predecessors = (name) => graph.edges.filter(e => e.to === name).map(e => e.from);
    const entry = graph.blocks[0].name;

    const reached = new Set([entry]);
    for (const name of reached) successors(name).forEach(s => reached.add(s)); // a Set also visits what is added meanwhile
    const order = graph.blocks.map(b => b.name).filter(name => reached.has(name));

    const dominators = new Map(order.map(name => [name, new Set(name === entry ? [entry] : order)]));
    for (let changed = true; changed;) {
      changed = false;
      for (const name of order.slice(1)) {
        const before = predecessors(name).filter(p => reached.has(p)).map(p => dominators.get(p));
        const common = order.filter(d => d === name || before.every(set => set.has(d)));
        if (common.length !== dominators.get(name).size) { dominators.set(name, new Set(common)); changed = true; }
      }
    }

    const cycles = [];
    for (const edge of graph.edges) {
      edge.isBack = reached.has(edge.from) && dominators.get(edge.from).has(edge.to);
      if (!edge.isBack) continue;
      const members = new Set([edge.to, edge.from]);
      for (const name of members) {
        if (name !== edge.to) predecessors(name).filter(p => reached.has(p)).forEach(p => members.add(p));
      }
      const [from, header] = [edge.from, edge.to].map(name => graph.blocks.find(b => b.name === name));
      // Inner loops come first in sourceLoops, so this finds the innermost match.
      const { word, line } = sourceLoops.find(l => l.start === header.start && l.end >= from.end);
      cycles.push({ from: from.name, header: header.name, blocks: order.filter(name => members.has(name)), word, line });
    }

    graph.dominators = order.map(name => ({ block: name, dominators: order.filter(d => dominators.get(name).has(d)) }));
    graph.unreachable = graph.blocks.map(b => b.name).filter(name => !reached.has(name));
    graph.cycles = cycles;
  }

  // =========================================================================
  // Number of iterations of a source loop (used by loop unrolling)
  // =========================================================================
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

  function someStatement(stmts, test) {
    return stmts.some(s => test(s) || bodiesOf(s).some(b => someStatement(b, test)));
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
  // Program edited by the loop optimizers
  // =========================================================================
  // The optimizers work on { list, loops } where each instruction has a stable id
  // (`uid`) and jumps hold the uid of their target. Instructions can then be
  // added or marked `dead` freely; linearize() gives out the final addresses.
  function toProgram(tac, loops) {
    return {
      list: tac.map(ins => ({ ...ins, uid: ins.index })),
      loops: loops.map(l => ({ ...l })),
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

  const showInstruction = (ins) => formatTacLine(ins).replace(/^\d+: /, '');

  // Arithmetic that can never fail at run time (division needs a non-zero constant).
  function isSafeToCompute(ins) {
    if (ins.op === '/' || ins.op === '%') return isNumberText(ins.arg2) && Number(ins.arg2) !== 0;
    return ARITHMETIC.has(ins.op) || UNARY.has(ins.op);
  }

  // =========================================================================
  // Loop-Invariant Code Motion
  // =========================================================================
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
  function unrollPass(program, factor) {
    const unrolled = [];
    const explanations = [];

    for (const loop of program.loops) {
      const title = `'${loop.word}' loop at line ${loop.line}`;
      const { trips, reason } = countIterations(loop.stmt, loop.before);
      if (reason) { explanations.push(`${title} was not unrolled: ${reason}.`); continue; }
      if (trips < factor) { explanations.push(`${title} was not unrolled: it runs only ${trips} time(s).`); continue; }

      const bodyFrom = program.list.findIndex(ins => ins.uid === loop.body);
      const bodyTo = program.list.findIndex(ins => ins.uid === loop.end); // the back-edge goto
      const body = program.list.slice(bodyFrom, bodyTo);
      const remainder = trips % factor;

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

      unrolled.push({ line: loop.line, word: loop.word, iterations: trips, factor, mainChunks: Math.floor(trips / factor), remainder });
      explanations.push(`${title} runs ${trips} times. Its body is repeated ${factor} times per test, so the test runs ${Math.floor(trips / factor) + 1} times instead of ${trips + 1}${remainder ? `; ${remainder} leftover iteration(s) run first` : ''}.`);
    }
    return { factor, unrolled, explanations };
  }

  return { runOptimizer };
});
