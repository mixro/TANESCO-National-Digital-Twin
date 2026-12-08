/**
 * Generic power flow solvers for one connected network with exactly one slack bus.
 * Pure TypeScript, no React or DOM, so it runs in a Web Worker and in tests.
 *
 * Units: bus powers in MW / MVAr, branch r/x/b in per unit on `baseMva`.
 */
import { solveDense } from "./linalg";

export type BusType = "slack" | "pv" | "pq";

export interface PFBus {
  type: BusType;
  pd: number; // MW
  qd: number; // MVAr
  pg: number; // MW scheduled (ignored for slack)
  vset: number; // pu, for slack and PV
  gs?: number; // MW at 1 pu
  bs?: number; // MVAr at 1 pu
}

export interface PFBranch {
  from: number;
  to: number;
  r: number;
  x: number;
  b: number; // total line charging, pu
  tap?: number; // off-nominal ratio at the from side
}

export interface PFCase {
  baseMva: number;
  buses: PFBus[];
  branches: PFBranch[];
}

export interface BranchFlow {
  pf: number; // MW into branch at from end
  qf: number;
  pt: number; // MW into branch at to end
  qt: number;
}

export interface PFResult {
  method: "dc" | "ac";
  converged: boolean;
  iterations: number;
  maxMismatch: number; // pu
  vm: number[]; // pu
  va: number[]; // degrees
  pg: number[]; // MW per bus (actual)
  qg: number[]; // MVAr per bus (actual)
  flows: BranchFlow[];
  lossesMw: number;
}

const DEG = 180 / Math.PI;

function checkCase(c: PFCase): number {
  const slacks = c.buses.flatMap((b, i) => (b.type === "slack" ? [i] : []));
  if (slacks.length !== 1) throw new Error(`Need exactly one slack bus, got ${slacks.length}`);
  return slacks[0] as number;
}

// ------------------------------------------------------------------ DC

export function solveDc(c: PFCase): PFResult {
  const n = c.buses.length;
  const slack = checkCase(c);
  const B = new Float64Array(n * n);
  for (const br of c.branches) {
    const y = 1 / (br.x * (br.tap ?? 1));
    B[br.from * n + br.from] = (B[br.from * n + br.from] as number) + y;
    B[br.to * n + br.to] = (B[br.to * n + br.to] as number) + y;
    B[br.from * n + br.to] = (B[br.from * n + br.to] as number) - y;
    B[br.to * n + br.from] = (B[br.to * n + br.from] as number) - y;
  }
  const idx = [...Array(n).keys()].filter((i) => i !== slack);
  const m = idx.length;
  const A = new Float64Array(m * m);
  const rhs = new Float64Array(m);
  idx.forEach((i, r) => {
    const bus = c.buses[i] as PFBus;
    rhs[r] = (bus.pg - bus.pd - (bus.gs ?? 0)) / c.baseMva;
    idx.forEach((k, col) => (A[r * m + col] = B[i * n + k] as number));
  });
  const theta = new Float64Array(n);
  if (m > 0) {
    const sol = solveDense(A, rhs, m);
    idx.forEach((i, r) => (theta[i] = sol[r] as number));
  }
  const flows: BranchFlow[] = c.branches.map((br) => {
    const p = ((theta[br.from] as number) - (theta[br.to] as number)) / (br.x * (br.tap ?? 1)) * c.baseMva;
    return { pf: p, qf: 0, pt: -p, qt: 0 };
  });
  const pg = c.buses.map((b) => (b.type === "slack" ? 0 : b.pg));
  // slack picks up the balance
  const sb = c.buses[slack] as PFBus;
  let out = 0;
  c.branches.forEach((br, k) => {
    const f = flows[k] as BranchFlow;
    if (br.from === slack) out += f.pf;
    if (br.to === slack) out += f.pt;
  });
  pg[slack] = sb.pd + (sb.gs ?? 0) + out;
  return {
    method: "dc",
    converged: true,
    iterations: 1,
    maxMismatch: 0,
    vm: c.buses.map(() => 1),
    va: [...theta].map((t) => t * DEG),
    pg,
    qg: c.buses.map(() => 0),
    flows,
    lossesMw: 0,
  };
}

// ------------------------------------------------------------------ AC

interface Ybus {
  G: Float64Array;
  B: Float64Array;
}

function buildYbus(c: PFCase): Ybus {
  const n = c.buses.length;
  const G = new Float64Array(n * n);
  const B = new Float64Array(n * n);
  const add = (i: number, k: number, g: number, b: number) => {
    G[i * n + k] = (G[i * n + k] as number) + g;
    B[i * n + k] = (B[i * n + k] as number) + b;
  };
  for (const br of c.branches) {
    const z2 = br.r * br.r + br.x * br.x;
    const gs = br.r / z2;
    const bs = -br.x / z2;
    const t = br.tap ?? 1;
    add(br.from, br.from, gs / (t * t), (bs + br.b / 2) / (t * t));
    add(br.to, br.to, gs, bs + br.b / 2);
    add(br.from, br.to, -gs / t, -bs / t);
    add(br.to, br.from, -gs / t, -bs / t);
  }
  c.buses.forEach((bus, i) => add(i, i, (bus.gs ?? 0) / c.baseMva, (bus.bs ?? 0) / c.baseMva));
  return { G, B };
}

function injections(n: number, Y: Ybus, V: Float64Array, T: Float64Array) {
  const P = new Float64Array(n);
  const Q = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let p = 0;
    let q = 0;
    for (let k = 0; k < n; k++) {
      const g = Y.G[i * n + k] as number;
      const b = Y.B[i * n + k] as number;
      if (g === 0 && b === 0) continue;
      const th = (T[i] as number) - (T[k] as number);
      const c = Math.cos(th);
      const s = Math.sin(th);
      p += (V[k] as number) * (g * c + b * s);
      q += (V[k] as number) * (g * s - b * c);
    }
    P[i] = (V[i] as number) * p;
    Q[i] = (V[i] as number) * q;
  }
  return { P, Q };
}

export interface AcOptions {
  tol?: number; // pu
  maxIter?: number;
  initialAnglesDeg?: number[];
  /** Warm start for PQ bus voltage magnitudes (pu). */
  initialVm?: number[];
}

export function solveAc(c: PFCase, opts: AcOptions = {}): PFResult {
  const tol = opts.tol ?? 1e-8;
  const maxIter = opts.maxIter ?? 30;
  const n = c.buses.length;
  checkCase(c);
  const Y = buildYbus(c);
  const V = new Float64Array(c.buses.map((b) => (b.type === "pq" ? 1 : b.vset)));
  const T = new Float64Array(n);
  if (opts.initialAnglesDeg) opts.initialAnglesDeg.forEach((a, i) => (T[i] = a / DEG));
  if (opts.initialVm) opts.initialVm.forEach((v, i) => c.buses[i]?.type === "pq" && v > 0.5 && v < 1.5 && (V[i] = v));

  const pvpq = [...Array(n).keys()].filter((i) => c.buses[i]?.type !== "slack");
  const pq = [...Array(n).keys()].filter((i) => c.buses[i]?.type === "pq");
  const nt = pvpq.length;
  const m = nt + pq.length;
  const Psp = c.buses.map((b) => (b.pg - b.pd) / c.baseMva);
  const Qsp = c.buses.map((b) => -b.qd / c.baseMva);

  let it = 0;
  let maxMis = Infinity;
  let converged = false;
  for (; it <= maxIter; it++) {
    const { P, Q } = injections(n, Y, V, T);
    const F = new Float64Array(m);
    pvpq.forEach((i, r) => (F[r] = (Psp[i] as number) - (P[i] as number)));
    pq.forEach((i, r) => (F[nt + r] = (Qsp[i] as number) - (Q[i] as number)));
    maxMis = F.reduce((a, v) => Math.max(a, Math.abs(v)), 0);
    if (!Number.isFinite(maxMis)) break;
    if (maxMis < tol) {
      converged = true;
      break;
    }
    if (it === maxIter) break;

    const J = new Float64Array(m * m);
    const col = new Int32Array(n).fill(-1); // angle column per bus
    const vcol = new Int32Array(n).fill(-1); // magnitude column per bus
    pvpq.forEach((i, k) => (col[i] = k));
    pq.forEach((i, k) => (vcol[i] = nt + k));
    const rows: [number, "P" | "Q"][] = [...pvpq.map((i) => [i, "P"] as [number, "P"]), ...pq.map((i) => [i, "Q"] as [number, "Q"])];
    rows.forEach(([i, kind], r) => {
      const Vi = V[i] as number;
      for (let k = 0; k < n; k++) {
        const g = Y.G[i * n + k] as number;
        const b = Y.B[i * n + k] as number;
        if (g === 0 && b === 0 && k !== i) continue;
        const ca = col[k] as number;
        const cv = vcol[k] as number;
        if (ca < 0 && cv < 0) continue;
        if (k === i) {
          const Pi = P[i] as number;
          const Qi = Q[i] as number;
          if (kind === "P") {
            if (ca >= 0) J[r * m + ca] = -Qi - b * Vi * Vi;
            if (cv >= 0) J[r * m + cv] = Pi / Vi + g * Vi;
          } else {
            if (ca >= 0) J[r * m + ca] = Pi - g * Vi * Vi;
            if (cv >= 0) J[r * m + cv] = Qi / Vi - b * Vi;
          }
        } else {
          const th = (T[i] as number) - (T[k] as number);
          const cs = Math.cos(th);
          const sn = Math.sin(th);
          const Vk = V[k] as number;
          if (kind === "P") {
            if (ca >= 0) J[r * m + ca] = Vi * Vk * (g * sn - b * cs);
            if (cv >= 0) J[r * m + cv] = Vi * (g * cs + b * sn);
          } else {
            if (ca >= 0) J[r * m + ca] = -Vi * Vk * (g * cs + b * sn);
            if (cv >= 0) J[r * m + cv] = Vi * (g * sn - b * cs);
          }
        }
      }
    });
    let dx: Float64Array;
    try {
      dx = solveDense(J, F, m);
    } catch {
      break;
    }
    pvpq.forEach((i, k) => (T[i] = (T[i] as number) + (dx[k] as number)));
    pq.forEach((i, k) => (V[i] = (V[i] as number) + (dx[nt + k] as number)));
  }

  const { P, Q } = injections(n, Y, V, T);
  const pg = c.buses.map((b, i) => (P[i] as number) * c.baseMva + b.pd);
  const qg = c.buses.map((b, i) => (Q[i] as number) * c.baseMva + b.qd);
  const flows: BranchFlow[] = c.branches.map((br) => branchFlow(br, V, T, c.baseMva));
  const lossesMw = flows.reduce((a, f) => a + f.pf + f.pt, 0);
  return {
    method: "ac",
    converged,
    iterations: it,
    maxMismatch: maxMis,
    vm: [...V],
    va: [...T].map((t) => t * DEG),
    pg,
    qg,
    flows,
    lossesMw,
  };
}

function branchFlow(br: PFBranch, V: Float64Array, T: Float64Array, base: number): BranchFlow {
  const z2 = br.r * br.r + br.x * br.x;
  const g = br.r / z2;
  const b = -br.x / z2;
  const t = br.tap ?? 1;
  // complex voltages
  const vf = [(V[br.from] as number) * Math.cos(T[br.from] as number), (V[br.from] as number) * Math.sin(T[br.from] as number)] as const;
  const vt = [(V[br.to] as number) * Math.cos(T[br.to] as number), (V[br.to] as number) * Math.sin(T[br.to] as number)] as const;
  const mul = (a: readonly [number, number], c: readonly [number, number]) => [a[0] * c[0] - a[1] * c[1], a[0] * c[1] + a[1] * c[0]] as const;
  const addc = (a: readonly [number, number], c: readonly [number, number]) => [a[0] + c[0], a[1] + c[1]] as const;
  const Yff = [g / (t * t), (b + br.b / 2) / (t * t)] as const;
  const Yft = [-g / t, -b / t] as const;
  const Ytt = [g, b + br.b / 2] as const;
  const If = addc(mul(Yff, vf), mul(Yft, vt));
  const It = addc(mul(Yft, vf), mul(Ytt, vt));
  // S = V * conj(I)
  const Sf = [vf[0] * If[0] + vf[1] * If[1], vf[1] * If[0] - vf[0] * If[1]];
  const St = [vt[0] * It[0] + vt[1] * It[1], vt[1] * It[0] - vt[0] * It[1]];
  return { pf: (Sf[0] as number) * base, qf: (Sf[1] as number) * base, pt: (St[0] as number) * base, qt: (St[1] as number) * base };
}
