// sda_core.h - the maths each satellite runs on board. No Arduino calls, so it also compiles on a PC.
// Same models as sda/dynamics.py and sda/pc.py: two-body + J2 + drag, RK4, and 2-D Foster Pc.
// Orbits use double: plain float drifts by about 1 km in 24 h.
#pragma once
#include <math.h>
#include <stdint.h>

namespace sda {
const double MU = 398600.4418, RE = 6378.137, J2 = 1.08262668e-3, WE = 7.2921159e-5;

struct State { double s[6]; };                       // km, km/s

inline void deriv(const double *s, double B, double *d) {
  double x = s[0], y = s[1], z = s[2], r2 = x * x + y * y + z * z, r = sqrt(r2), i2 = 1 / r2, i3 = i2 / r;
  double c = -MU * i3, zz = z * z * i2, k = 1.5 * J2 * MU * RE * RE * i2 * i3;
  double rho = r < RE + 600 ? 6.967e-13 * exp(-(r - RE - 500) / 63.822) : 1.454e-13 * exp(-(r - RE - 600) / 71.835);
  double vx = s[3] + WE * y, vy = s[4] - WE * x, vz = s[5];
  double D = -500.0 * B * rho * sqrt(vx * vx + vy * vy + vz * vz);
  d[0] = s[3]; d[1] = s[4]; d[2] = s[5];
  d[3] = x * (c + k * (5 * zz - 1)) + D * vx;
  d[4] = y * (c + k * (5 * zz - 1)) + D * vy;
  d[5] = z * (c + k * (5 * zz - 3)) + D * vz;
}

inline void rk4(State &q, double B, double h) {
  double a[6], b[6], c[6], d[6], t[6];
  deriv(q.s, B, a); for (int i = 0; i < 6; i++) t[i] = q.s[i] + h / 2 * a[i];
  deriv(t, B, b);   for (int i = 0; i < 6; i++) t[i] = q.s[i] + h / 2 * b[i];
  deriv(t, B, c);   for (int i = 0; i < 6; i++) t[i] = q.s[i] + h * c[i];
  deriv(t, B, d);   for (int i = 0; i < 6; i++) q.s[i] += h / 6 * (a[i] + 2 * b[i] + 2 * c[i] + d[i]);
}

inline State propagate(State q, double B, double seconds, double h = 30) {
  int n = (int)ceil(seconds / h); h = seconds / n;
  while (n--) rk4(q, B, h);
  return q;
}

inline State circular(double altKm, double incDeg, double raanDeg, double phaseDeg) {
  const double g = M_PI / 180;
  double a = RE + altKm, v = sqrt(MU / a), i = incDeg * g, O = raanDeg * g, u = phaseDeg * g;
  return {{a * (cos(O) * cos(u) - sin(O) * sin(u) * cos(i)), a * (sin(O) * cos(u) + cos(O) * sin(u) * cos(i)), a * sin(u) * sin(i),
           v * (-cos(O) * sin(u) - sin(O) * cos(u) * cos(i)), v * (-sin(O) * sin(u) + cos(O) * cos(u) * cos(i)), v * cos(u) * sin(i)}};
}

// 2-D Gaussian integrated over the hard-body circle. Metres. C = [xx, xy, yy].
inline double foster(double mx, double my, const double C[3], double R) {
  double det = C[0] * C[2] - C[1] * C[1];
  if (det <= 0) return 0;
  const int n = 32; double h = 2 * R / n, sum = 0;
  for (int i = 0; i < n; i++) for (int j = 0; j < n; j++) {
    double x = -R + (i + .5) * h, y = -R + (j + .5) * h;
    if (x * x + y * y > R * R) continue;
    x += mx; y += my;
    sum += exp(-.5 * (C[2] * x * x - 2 * C[1] * x * y + C[0] * y * y) / det);
  }
  return sum * h * h / (2 * M_PI * sqrt(det));
}

inline double sigmaMajor(const double C[3]) {
  double t = (C[0] + C[2]) / 2, d = sqrt((C[0] - C[2]) * (C[0] - C[2]) / 4 + C[1] * C[1]);
  return sqrt(t + d);
}

// Encounter plane at closest approach. The debris crosses the satellite's path at `cross` degrees.
// ex = horizontal, perpendicular to the relative velocity; ey = radial (up).
struct Plane { double ex[3], ey[3]; };
inline Plane encounterPlane(const State &q, double crossDeg) {
  const double *r = q.s, *v = q.s + 3; double rn = sqrt(r[0]*r[0]+r[1]*r[1]+r[2]*r[2]), u[3], w[3], vd[3], vr[3], rv = 0, wn = 0;
  for (int i = 0; i < 3; i++) { u[i] = r[i] / rn; rv += u[i] * v[i]; }
  double vh[3]; for (int i = 0; i < 3; i++) vh[i] = v[i] - rv * u[i];                 // horizontal velocity
  w[0] = u[1]*vh[2]-u[2]*vh[1]; w[1] = u[2]*vh[0]-u[0]*vh[2]; w[2] = u[0]*vh[1]-u[1]*vh[0];
  double c = cos(crossDeg * M_PI / 180), s = sin(crossDeg * M_PI / 180);
  for (int i = 0; i < 3; i++) { vd[i] = c * vh[i] + s * w[i]; vr[i] = vd[i] - vh[i]; }
  Plane p; p.ex[0] = u[1]*vr[2]-u[2]*vr[1]; p.ex[1] = u[2]*vr[0]-u[0]*vr[2]; p.ex[2] = u[0]*vr[1]-u[1]*vr[0];
  for (int i = 0; i < 3; i++) wn += p.ex[i] * p.ex[i];
  for (int i = 0; i < 3; i++) { p.ex[i] /= sqrt(wn); p.ey[i] = u[i]; }
  return p;
}

struct Burn { double dv, pc, missM; bool ok; double sx, sy; };  // dv in m/s, along-track, signed

// Smallest along-track burn now that brings Pc under `target` at closest approach.
inline Burn planBurn(const State &now, const State &tca, const Plane &pl, double B, double tcaSec,
                     double mx, double my, const double C[3], double R, double target) {
  const double steps[] = {.01, .02, .03, .05, .08, .12, .2};
  Burn best = {0, 1, 0, false, 0, 0};
  double v = sqrt(now.s[3]*now.s[3]+now.s[4]*now.s[4]+now.s[5]*now.s[5]);
  for (double dv : steps) {
    for (int sg = -1; sg <= 1; sg += 2) {
      State q = now; for (int i = 3; i < 6; i++) q.s[i] *= 1 + sg * dv / 1000 / v;
      q = propagate(q, B, tcaSec);
      double sx = 0, sy = 0;                         // how far the burn moved us in the plane, metres
      for (int i = 0; i < 3; i++) { sx += (q.s[i] - tca.s[i]) * pl.ex[i] * 1000; sy += (q.s[i] - tca.s[i]) * pl.ey[i] * 1000; }
      double pc = foster(mx - sx, my - sy, C, R);
      if (pc < best.pc) best = {sg * dv, pc, sqrt((mx - sx) * (mx - sx) + (my - sy) * (my - sy)), pc < target, sx, sy};
    }
    if (best.ok) return best;
  }
  return best;
}

// Ranging update: a measured distance r (cm) from a sensor at (bx,by) shrinks the track's uncertainty.
struct Track2 { double x, y, C[3]; };
inline Track2 fromRangeBearing(double sx, double sy, double r, double bearingDeg, double sigR, double sigDeg) {
  double b = bearingDeg * M_PI / 180, ux = sin(b), uy = cos(b), a = sigR * sigR, c = r * sigDeg * M_PI / 180; c *= c;
  return {sx + r * ux, sy + r * uy, {a * ux * ux + c * uy * uy, (a - c) * ux * uy, a * uy * uy + c * ux * ux}};
}
inline void rangeUpdate(Track2 &t, double bx, double by, double r, double sigR) {
  double x0 = t.x, y0 = t.y, x = x0, y = y0, hx = 0, hy = 0, S = 1, kx = 0, ky = 0;
  for (int it = 0; it < 4; it++) {                   // iterated EKF update
    double dx = x - bx, dy = y - by, p = sqrt(dx * dx + dy * dy);
    hx = dx / p; hy = dy / p;
    double px = t.C[0] * hx + t.C[1] * hy, py = t.C[1] * hx + t.C[2] * hy;
    S = hx * px + hy * py + sigR * sigR; kx = px / S; ky = py / S;
    double in = r - p - hx * (x0 - x) - hy * (y0 - y);
    x = x0 + kx * in; y = y0 + ky * in;
  }
  t.x = x; t.y = y;
  t.C[0] -= kx * kx * S; t.C[1] -= kx * ky * S; t.C[2] -= ky * ky * S;
}
}  // namespace sda
