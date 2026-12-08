/** Solve A x = b in place with Gaussian elimination and partial pivoting. A is n×n row-major. */
export function solveDense(A: Float64Array, b: Float64Array, n: number): Float64Array {
  for (let c = 0; c < n; c++) {
    let p = c;
    let best = Math.abs(A[c * n + c] as number);
    for (let r = c + 1; r < n; r++) {
      const v = Math.abs(A[r * n + c] as number);
      if (v > best) {
        best = v;
        p = r;
      }
    }
    if (best < 1e-14) throw new Error("Singular matrix (network has an isolated part or a zero-impedance loop)");
    if (p !== c) {
      for (let k = 0; k < n; k++) {
        const t = A[c * n + k] as number;
        A[c * n + k] = A[p * n + k] as number;
        A[p * n + k] = t;
      }
      const t = b[c] as number;
      b[c] = b[p] as number;
      b[p] = t;
    }
    const piv = A[c * n + c] as number;
    for (let r = c + 1; r < n; r++) {
      const f = (A[r * n + c] as number) / piv;
      if (f === 0) continue;
      for (let k = c; k < n; k++) A[r * n + k] = (A[r * n + k] as number) - f * (A[c * n + k] as number);
      b[r] = (b[r] as number) - f * (b[c] as number);
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r] as number;
    for (let k = r + 1; k < n; k++) s -= (A[r * n + k] as number) * (x[k] as number);
    x[r] = s / (A[r * n + r] as number);
  }
  return x;
}
