// 대금 소리의 물리 모형에서 쓰는 식. 굽는 도구(tools/bake.mjs)와 엔진이 같은 값을 쓰도록 한곳에 둔다.
//  - 관 안의 정상파가 청을 흔든다. 청은 더핑(Duffing) 진동자로 계산한다(Tsai, 중국 막 피리 연구).
//  - 청에서 나는 소리는 막의 가속도에 비례한다.
export const C_AIR = 346.0;                 // 소리 속도 m/s (약 25도)
export const X_MEM = 0.17325 + 0.045;       // 취구의 열린 끝(끝 보정 45mm)에서 청공 가운데까지 m. 청공 자리는 실측 대금 모형의 값
export const FM = 2000;                     // 청의 가운데 고유 진동수 Hz (막 피리의 2~3kHz보다 낮게: 대금의 청은 더 넓고 두껍다)
// 청은 주름진 넓은 막이라 한 진동수로만 떨지 않는다. 고유 진동수가 다른 다섯 조각으로 나누어 계산해 더한다.
//  [고유 진동수 Hz, Q, 흔드는 세기 배율, 무게]
export const MEM_PATCHES = [[1400, 3.5, 1.4, 0.7], [1700, 4, 1.15, 0.9], [2000, 4, 1.0, 1.0], [2400, 4, 0.85, 1.0], [2900, 3.5, 0.7, 0.9]];
export const MEM_ASYM = 0.35;                 // 청이 바깥으로 살짝 솟아 있어 생기는 비대칭(2차 항). 짝수 배음이 조금 섞인다
export const F_AIR = 7500;                  // 청 소리의 높은 쪽을 깎는 주파수 Hz (2차)
export const F_RAD = 1500;                  // 지공과 취구의 방사 특성이 꺾이는 주파수 Hz
export const D_LEVELS = Array.from({ length: 25 }, (_, j) => 0.08 * 1.5 ** (j / 2));   // 청을 흔드는 세기 25단계(0.08~10.4)
export const CORE_LEVELS = [0.25, 0.5, 0.8, 1.1];                                 // 숨 세기 4단계
export const K_TOP = 20000;                 // 굽는 배음의 위 끝 Hz

// 청을 막았을 때 밖으로 나오는 관 소리의 배음 크기(dB, 기음 0). L은 숨 세기(보통 0.8)
export function coreDb(k, f0, L) {
  const S = Math.max(1.5, 3 + 8 * Math.log2(f0 / 233.082) - 6 * Math.log2(Math.max(L, 0.1) / 0.8));
  return -S * Math.pow(k - 1, 1.35);
}
export function coreCount(f0, L) { let k = 1; while (k < 10 && coreDb(k + 1, f0, L) > -72) k++; return k; }

// 방사 특성(1차 고역 통과). 복소수 [re, im]
function rad(f) { const x = f / F_RAD, d = 1 + x * x; return [x * x / d, x / d]; }

// 관 안 압력의 배음(복소수). 방사음을 방사 특성으로 나눈 것. 기음 크기 1
export function borePartials(f0, L) {
  const n = coreCount(f0, L), out = [];
  const r1 = rad(f0), m1 = Math.hypot(r1[0], r1[1]);
  for (let k = 1; k <= n; k++) {
    const A = 10 ** (coreDb(k, f0, L) / 20), r = rad(k * f0), m = Math.hypot(r[0], r[1]);
    out.push({ k, amp: A * m1 / m, ph: -(k - 1) * Math.PI / 2 });
  }
  return out;
}
// 밖으로 나오는 관 소리의 배음(복소수). 기음 크기 1
export function corePartials(f0, L) {
  const r1 = rad(f0), a1 = Math.atan2(r1[1], r1[0]);
  return borePartials(f0, L).map(({ k, ph }) => {
    const r = rad(k * f0);
    return { k, amp: 10 ** (coreDb(k, f0, L) / 20), ph: ph + Math.atan2(r[1], r[0]) - a1 };
  });
}
// 청공 자리에서 본 정상파의 크기. 취구 쪽 열린 끝에서 sin 꼴이다
export const memCoupling = (f) => Math.sin(2 * Math.PI * f * X_MEM / C_AIR);

// 청을 흔드는 압력의 한 주기 파형(봉우리 1로 맞춤). M개 표본
export function driveWave(f0, L, M) {
  const P = borePartials(f0, L).map(p => {
    const g = memCoupling(p.k * f0), w = Math.sign(g || 1) * Math.max(Math.abs(g), 0.15);
    return { ...p, amp: p.amp * w };
  });
  const w = new Float64Array(M); let pk = 0;
  for (let i = 0; i < M; i++) { const th = 2 * Math.PI * i / M; let s = 0; for (const p of P) s += p.amp * Math.cos(p.k * th + p.ph); w[i] = s; pk = Math.max(pk, Math.abs(s)); }
  for (let i = 0; i < M; i++) w[i] /= pk;
  return w;
}

// 복소 FFT (제자리, 2의 거듭제곱). inverse이면 역변환(1/N 곱하지 않음)
export function fft(re, im, inverse) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (inverse ? 2 : -2) * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const a = i + j, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

// 더핑 진동자 y'' + y'/Q + y + e y^2 + y^3 = D p(Ωτ) 를 RK4로 푼다. 시간 단위는 1/ω_m
//  drive: 한 주기 파형(2M개, 반걸음 포함), state: [y, v] (이어 풀기)
//  돌려주는 값: 마지막 nKeep 주기의 y (M개씩)
export function duffing(drive2, Omega, Q, D, state, periods, nKeep, e = MEM_ASYM) {
  const M = drive2.length >> 1, dt = 2 * Math.PI / (Omega * M), iq = 1 / Q;
  let y = state[0], v = state[1];
  const out = new Float64Array(M * nKeep);
  for (let p = 0; p < periods; p++) {
    const keep = p - (periods - nKeep);
    for (let i = 0; i < M; i++) {
      if (keep >= 0) out[keep * M + i] = y;
      const f0 = D * drive2[2 * i], f1 = D * drive2[2 * i + 1], f2 = D * drive2[(2 * i + 2) % (2 * M)];
      const k1y = v, k1v = f0 - iq * v - y - e * y * y - y * y * y;
      let ya = y + 0.5 * dt * k1y, va = v + 0.5 * dt * k1v;
      const k2y = va, k2v = f1 - iq * va - ya - e * ya * ya - ya * ya * ya;
      ya = y + 0.5 * dt * k2y; va = v + 0.5 * dt * k2v;
      const k3y = va, k3v = f1 - iq * va - ya - e * ya * ya - ya * ya * ya;
      ya = y + dt * k3y; va = v + dt * k3v;
      const k4y = va, k4v = f2 - iq * va - ya - e * ya * ya - ya * ya * ya;
      y += dt / 6 * (k1y + 2 * k2y + 2 * k3y + k4y); v += dt / 6 * (k1v + 2 * k2v + 2 * k3v + k4v);
    }
  }
  state[0] = y; state[1] = v;
  return out;
}
