// Team Doomsday - Space Domain Awareness tabletop demo
// One sketch for every board. Change the ROLE line, upload, repeat.
//   ROLE_GROUND  ground station: sweeping radar, tasked second sensor, OLED, USB link to the laptop
//   ROLE_SAT1 / ROLE_SAT2  satellites: each predicts its own orbit, computes its own risk, plans its own burn
// The debris is a foil ball with no electronics, because real debris does not announce itself.
#define ROLE_GROUND 0
#define ROLE_SAT1   1
#define ROLE_SAT2   2

#define ROLE ROLE_GROUND          // <<<<<< change this line for each board

#define USE_JOYSTICK 1            // ground only. 1 = joystick moves a virtual debris (no radar needed)
#define USE_OLED     0            // ground only. 0 if no OLED is fitted

#include <WiFi.h>
#include <esp_now.h>
#include <esp_wifi.h>
#include "sda_core.h"

// ---------------------------------------------------------------- table layout, centimetres
// x to the right, y away from the sensors. Measure your own table and edit these.
const float SENSOR_A[2] = {-25, 0}, SENSOR_B[2] = {25, 0};
const float SAT_POS[3][2] = {{0, 0}, {-19, 44}, {19, 44}};   // danger points of SAT1 and SAT2
const float BALL_RADIUS = 3;      // foil ball radius
const float M_PER_CM = 20;        // 1 cm on the table = 20 m in the encounter plane

const double TCA_SEC = 45 * 60;   // closest approach is always predicted 45 min ahead
const double HBR_M = 20, PC_ALERT = 1e-4, PC_GOAL = 1e-6, ORBIT_SIGMA_M = 20;
const uint32_t MAGIC = 0x31414453;

enum { SAFE, UNCERTAIN, ALERT_, AVOIDED };
const char *STATE_NAME[] = {"SAFE", "UNCERTAIN", "ALERT", "AVOIDED"};

struct __attribute__((packed)) TrackPkt { uint32_t magic; uint8_t type, present, precise; uint16_t seq; float x, y, C[3]; };
struct __attribute__((packed)) SatPkt { uint32_t magic; uint8_t type, id, state, autonomous; float pc, miss, sigma, dv, pcAfter, missAfter; uint32_t us; };

TrackPkt rxTrack; SatPkt rxSat[3];
volatile bool newTrack = false, newSat[3] = {false, false, false};
volatile uint32_t groundHeard = 0, satHeard[3] = {0, 0, 0};
portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
const uint8_t EVERYONE[6] = {255, 255, 255, 255, 255, 255};

void handlePacket(const uint8_t *d, int n) {
  uint32_t m; if (n < 5) return; memcpy(&m, d, 4); if (m != MAGIC) return;
  portENTER_CRITICAL(&mux);
  if (d[4] == 1 && n == sizeof(TrackPkt)) { memcpy(&rxTrack, d, n); newTrack = true; groundHeard = millis(); }
  if (d[4] == 2 && n == sizeof(SatPkt) && (d[5] == 1 || d[5] == 2)) { memcpy(&rxSat[d[5]], d, n); newSat[d[5]] = true; satHeard[d[5]] = millis(); }
  portEXIT_CRITICAL(&mux);
}
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
void onRecv(const esp_now_recv_info_t *, const uint8_t *d, int n) { handlePacket(d, n); }
#else
void onRecv(const uint8_t *, const uint8_t *d, int n) { handlePacket(d, n); }
#endif

void radioBegin() {
  WiFi.mode(WIFI_STA);
  esp_wifi_set_channel(1, WIFI_SECOND_CHAN_NONE);
  if (esp_now_init() != ESP_OK) { Serial.println("ESP-NOW failed, restarting"); delay(1000); ESP.restart(); }
  esp_now_register_recv_cb(onRecv);
  esp_now_peer_info_t p = {}; memcpy(p.peer_addr, EVERYONE, 6); p.channel = 1;
  esp_now_add_peer(&p);
}

// ================================================================ GROUND STATION
#if ROLE == ROLE_GROUND
// These pins exist on both the classic ESP32 and the ESP32-S3.
const int TRIG_A = 4, ECHO_A = 5, SERVO_A = 13, TRIG_B = 14, ECHO_B = 18, SERVO_B = 21, OLED_SDA = 16, OLED_SCL = 17;
#if CONFIG_IDF_TARGET_ESP32S3
const int JOY_X = 1, JOY_Y = 2;
#else
const int JOY_X = 34, JOY_Y = 35;
#endif

const int NB = 19;                                  // 19 bearings, 5 degrees apart
const float A_FIRST = -20, B_FIRST = -70;           // A sweeps -20..70, B covers -70..20 (0 = straight ahead, + = right)
const float A_CENTRE = 25, B_CENTRE = -25;          // where each servo points at 90 degrees
const int SERVO_DIR = -1;                           // set to 1 if the sensors turn the wrong way
const float SIG_R = 1.0, SIG_DEG = 6.0;             // ultrasonic: good range, poor angle, like a real radar
float bgA[NB], bgB[NB];

#if USE_OLED
#include <U8g2lib.h>
U8G2_SSD1306_128X64_NONAME_F_HW_I2C oled(U8G2_R0, U8X8_PIN_NONE, OLED_SCL, OLED_SDA);
// 1.3 inch OLED? Use U8G2_SH1106_128X64_NONAME_F_HW_I2C instead.
#endif

void servoBegin(int pin, int ch) {
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcAttach(pin, 50, 14); (void)ch;
#else
  ledcSetup(ch, 50, 14); ledcAttachPin(pin, ch);
#endif
}
void servoWrite(int pin, int ch, float deg) {
  deg = constrain(deg, 5, 175);
  uint32_t duty = (uint32_t)((500 + deg / 180 * 1900) * 16384 / 20000);
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  ledcWrite(pin, duty); (void)ch;
#else
  ledcWrite(ch, duty);
#endif
}
void aimA(float bearing) { servoWrite(SERVO_A, 2, 90 + SERVO_DIR * (bearing - A_CENTRE)); }
void aimB(float bearing) { servoWrite(SERVO_B, 4, 90 + SERVO_DIR * (bearing - B_CENTRE)); }

float ping(int trig, int echo) {                    // cm, 120 = nothing seen
  digitalWrite(trig, LOW); delayMicroseconds(3);
  digitalWrite(trig, HIGH); delayMicroseconds(10); digitalWrite(trig, LOW);
  long us = pulseIn(echo, HIGH, 9000);
  float cm = us * 0.01715;
  return (us == 0 || cm > 120) ? 120 : cm;
}

void calibrate() {                                  // learn the empty table. Take the ball away first.
  Serial.println("{\"t\":\"msg\",\"m\":\"calibrating, keep debris off the table\"}");
  for (int i = 0; i < NB; i++) bgA[i] = bgB[i] = 120;
  for (int pass = 0; pass < 2; pass++) for (int i = 0; i < NB; i++) {
    aimA(A_FIRST + 5 * i); aimB(B_FIRST + 5 * i); delay(i ? 90 : 500);
    bgA[i] = min(bgA[i], ping(TRIG_A, ECHO_A)); delay(30);
    bgB[i] = min(bgB[i], ping(TRIG_B, ECHO_B)); delay(20);
  }
  Serial.println("{\"t\":\"msg\",\"m\":\"calibrated\"}");
}
bool isNew(const float *bg, int i, float r) {       // closer than the empty table at this bearing and its neighbours
  float b = bg[i]; if (i) b = min(b, bg[i - 1]); if (i < NB - 1) b = min(b, bg[i + 1]);
  return r > 8 && r < 80 && r < b - 5;
}

sda::Track2 trk; bool present = false, precise = false, focus = false; int emptySweeps = 0; uint16_t seq = 0;

void sendTrack() {
  TrackPkt p = {MAGIC, 1, present, precise, ++seq, (float)trk.x, (float)trk.y, {(float)trk.C[0], (float)trk.C[1], (float)trk.C[2]}};
  esp_now_send(EVERYONE, (uint8_t *)&p, sizeof p);
  Serial.printf("{\"t\":\"trk\",\"on\":%d,\"fine\":%d,\"x\":%.1f,\"y\":%.1f,\"C\":[%.2f,%.2f,%.2f]}\n", present, precise, trk.x, trk.y, trk.C[0], trk.C[1], trk.C[2]);
}

#if USE_JOYSTICK
float vx = 0, vy = 36;
float joy(int pin) {                                // dead zone, so a resting stick does not drift
  float v = (analogRead(pin) - 2048) / 2048.0; return fabsf(v) < 0.25 ? 0 : v * 3;
}
bool readCoarse() {                                 // virtual debris, noisy like the real sensor
  vx += joy(JOY_X); vx = constrain(vx, -30, 30);
  vy += joy(JOY_Y); vy = constrain(vy, 28, 56);
  float dx = vx - SENSOR_A[0], dy = vy - SENSOR_A[1];
  trk = sda::fromRangeBearing(SENSOR_A[0], SENSOR_A[1], sqrtf(dx * dx + dy * dy) + random(-50, 51) / 100.0,
                              atan2f(dx, dy) * 57.2958 + random(-300, 301) / 100.0, SIG_R, SIG_DEG);
  delay(250); return true;
}
bool readFine(float &r) {
  float dx = vx - SENSOR_B[0], dy = vy - SENSOR_B[1]; r = sqrtf(dx * dx + dy * dy) + random(-50, 51) / 100.0; return true;
}
#else
int dirA = 1;
bool readCoarse() {                                 // one sweep of sensor A
  float r[NB], best = 999;
  for (int k = 0; k < NB; k++) {
    int i = dirA > 0 ? k : NB - 1 - k;
    aimA(A_FIRST + 5 * i); delay(k ? 45 : 90);
    r[i] = ping(TRIG_A, ECHO_A);
    if (!isNew(bgA, i, r[i])) r[i] = 999;
  }
  dirA = -dirA;
  for (int i = 0; i + 1 < NB; i++)                  // a real object shows at two neighbouring bearings; one lone echo is noise
    if (r[i] < 900 && fabsf(r[i] - r[i + 1]) < 5) best = min(best, min(r[i], r[i + 1]));
  float sb = 0; int n = 0;
  for (int i = 0; i < NB; i++) if (fabsf(r[i] - best) < 5) { sb += A_FIRST + 5 * i; n++; }
  if (best > 900) return false;
  trk = sda::fromRangeBearing(SENSOR_A[0], SENSOR_A[1], best + BALL_RADIUS, sb / n, SIG_R, SIG_DEG);
  return true;
}
bool readFine(float &r) {                           // sensor B, tasked: turn to the debris and range it
  float b = atan2f(trk.x - SENSOR_B[0], trk.y - SENSOR_B[1]) * 57.2958, best = 999;
  for (int k = -2; k <= 2; k++) {
    float a = constrain(b + 5 * k, B_FIRST, B_FIRST + 90);
    aimB(a); delay(k == -2 ? 250 : 60);
    float q = ping(TRIG_B, ECHO_B);
    if (isNew(bgB, constrain((int)lroundf((a - B_FIRST) / 5), 0, NB - 1), q) && q < best) best = q;
  }
  r = best + BALL_RADIUS; if (best > 900) return false;
  float dx = trk.x - SENSOR_B[0], dy = trk.y - SENSOR_B[1], d = sqrtf(dx * dx + dy * dy), hx = dx / d, hy = dy / d;
  float S = hx * hx * trk.C[0] + 2 * hx * hy * trk.C[1] + hy * hy * trk.C[2] + SIG_R * SIG_R;
  return (r - d) * (r - d) < 9 * S;                 // 3-sigma gate: ignore an echo that cannot be this object
}
#endif

void drawOled(const SatPkt *s, const bool *alive) {
#if USE_OLED
  char b[40];
  oled.clearBuffer(); oled.setFont(u8g2_font_5x7_tf);
  oled.drawStr(0, 7, "GROUND STATION");
  oled.drawStr(0, 17, !present ? "No debris" : precise ? "Track: FINE" : "Track: COARSE");
  for (int i = 1; i <= 2; i++) {
    snprintf(b, sizeof b, "S%d %s", i, alive[i] ? STATE_NAME[s[i].state & 3] : "no link"); oled.drawStr(0, 17 + i * 17, b);
    if (alive[i]) { snprintf(b, sizeof b, "Pc %.0e", s[i].pc); oled.drawStr(0, 25 + i * 17, b); }
  }
  oled.drawFrame(76, 0, 52, 64);                    // map: x -30..30, y 0..60
  for (int i = 1; i <= 2; i++) oled.drawFrame(102 + SAT_POS[i][0] * .85 - 2, 62 - SAT_POS[i][1] - 2, 5, 5);
  if (present) {
    int px = constrain((int)(102 + trk.x * .85), 78, 125), py = constrain((int)(62 - trk.y), 2, 61);
    oled.drawDisc(px, py, 2); oled.drawCircle(px, py, constrain((int)sda::sigmaMajor(trk.C) * 2, 3, 14));
  }
  oled.sendBuffer();
#endif
}

void setup() {
  Serial.begin(115200); radioBegin();
#if USE_OLED
  oled.begin();
#endif
#if !USE_JOYSTICK
  pinMode(TRIG_A, OUTPUT); pinMode(ECHO_A, INPUT); pinMode(TRIG_B, OUTPUT); pinMode(ECHO_B, INPUT);
  servoBegin(SERVO_A, 2); servoBegin(SERVO_B, 4); calibrate();
#endif
}

void loop() {
#if !USE_JOYSTICK
  while (Serial.available()) if (Serial.read() == 'c') { present = focus = false; calibrate(); }
#endif
  sda::Track2 old = trk;
  if (readCoarse()) { present = true; emptySweeps = 0; }
  else { trk = old; if (++emptySweeps >= 2) present = precise = focus = false; }

  SatPkt s[3]; bool alive[3] = {false, false, false}, fresh[3] = {false, false, false};
  portENTER_CRITICAL(&mux);
  for (int i = 1; i <= 2; i++) { s[i] = rxSat[i]; alive[i] = satHeard[i] && millis() - satHeard[i] < 3000; fresh[i] = newSat[i]; newSat[i] = false; }
  portEXIT_CRITICAL(&mux);
  for (int i = 1; i <= 2; i++) if (alive[i] && s[i].state == UNCERTAIN) focus = true;   // a satellite asked for a better look

  if (present && emptySweeps == 0) {
    static int misses = 0; float r;
    if (focus && readFine(r)) { sda::rangeUpdate(trk, SENSOR_B[0], SENSOR_B[1], r, SIG_R); precise = true; misses = 0; }
    else if (precise && ++misses < 3) trk = old;    // one bad echo from B: keep the last fine track
    else precise = false;
  }
  sendTrack();                                      // also the heartbeat, so it goes out even with no debris
  for (int i = 1; i <= 2; i++) if (fresh[i])
    Serial.printf("{\"t\":\"sat\",\"id\":%d,\"st\":\"%s\",\"auto\":%d,\"pc\":%.3e,\"miss\":%.0f,\"sig\":%.0f,\"dv\":%.3f,\"pc2\":%.3e,\"miss2\":%.0f,\"us\":%lu}\n",
                  i, STATE_NAME[s[i].state & 3], s[i].autonomous, s[i].pc, s[i].miss, s[i].sigma, s[i].dv, s[i].pcAfter, s[i].missAfter, (unsigned long)s[i].us);
  drawOled(s, alive);
}

// ================================================================ SATELLITE
#else
const int LED_R = 4, LED_Y = 18, LED_G = 16, BUZZER = 17, IR_SENSOR = 13, THRUSTER = 14;   // THRUSTER drives the vibration motor through a transistor
const double BALLISTIC = 0.01;
sda::State now_;                                    // this satellite's own orbit
sda::Burn burn; bool burned = false;
int state = SAFE; int confirms = 0; uint16_t lastSeq = 0; uint32_t uncertainSince = 0, clearSince = 0, lastEval = 0, thrustUntil = 0;

void setup() {
  Serial.begin(115200);
  for (int p : {LED_R, LED_Y, LED_G, BUZZER, THRUSTER}) { pinMode(p, OUTPUT); digitalWrite(p, LOW); }
  pinMode(IR_SENSOR, INPUT_PULLUP);
  now_ = ROLE == ROLE_SAT1 ? sda::circular(550, 97.6, 20, 10) : sda::circular(620, 53.0, 80, 40);
  radioBegin();
  for (int p : {LED_R, LED_Y, LED_G}) { digitalWrite(p, HIGH); delay(200); digitalWrite(p, LOW); }
}

void evaluate() {
  static uint32_t lastOrbit = millis();
  uint32_t t = millis(); double el = (t - lastOrbit) / 1000.0; lastOrbit = t;
  if (el > 0) now_ = sda::propagate(now_, BALLISTIC, el);

  portENTER_CRITICAL(&mux); TrackPkt k = rxTrack; uint32_t heard = groundHeard; portEXIT_CRITICAL(&mux);
  double age = heard ? (t - heard) / 1000.0 : 1e9;
  bool autonomous = age > 5, have = heard && k.present && age < 15;
  double x = k.x, y = k.y, C[3] = {k.C[0], k.C[1], k.C[2]}; bool fine = k.precise;
  if (autonomous) {                                 // ground is gone: old track gets vaguer, own IR sensor takes over
    double g = 0.5 * age; C[0] += g * g; C[2] += g * g;
    if (digitalRead(IR_SENSOR) == LOW) { x = SAT_POS[ROLE][0]; y = SAT_POS[ROLE][1] - 4; C[0] = C[2] = 9; C[1] = 0; have = fine = true; }
  }

  SatPkt p = {MAGIC, 2, ROLE, SAFE, autonomous, 0, 9999, 0, 0, 0, 9999, 0};
  if (have) {
    uint32_t u0 = micros();
    double mx = (x - SAT_POS[ROLE][0]) * M_PER_CM, my = (y - SAT_POS[ROLE][1]) * M_PER_CM, D[3];
    for (int i = 0; i < 3; i++) D[i] = C[i] * M_PER_CM * M_PER_CM + (i == 1 ? 0 : ORBIT_SIGMA_M * ORBIT_SIGMA_M);
    p.pc = sda::foster(mx, my, D, HBR_M); p.miss = sqrt(mx * mx + my * my); p.sigma = sda::sigmaMajor(D);
    double pcNow = burned ? sda::foster(mx - burn.sx, my - burn.sy, D, HBR_M) : p.pc;

    if (burned && !fine && !autonomous) state = AVOIDED;   // a vague track is no reason to undo a planned burn
    else if (pcNow >= PC_ALERT) {
      if (autonomous || (fine && k.seq != lastSeq)) confirms++;
      if (!uncertainSince) uncertainSince = t;
      bool waited = t - uncertainSince > 8000;      // nobody could improve the track: act anyway
      if (confirms >= 2 || waited) {          // two risky readings, not one
        state = ALERT_;
        sda::State tca = sda::propagate(now_, BALLISTIC, TCA_SEC);
        burn = sda::planBurn(now_, tca, sda::encounterPlane(tca, 60), BALLISTIC, TCA_SEC, mx, my, D, HBR_M, PC_GOAL);
        burned = false;
      } else state = UNCERTAIN;
    } else { confirms = 0; uncertainSince = 0; state = burned ? AVOIDED : SAFE; }
    if (burned && p.pc < PC_GOAL) { if (!clearSince) clearSince = t; if (t - clearSince > 3000) burned = false; } else clearSince = 0;
    if (burned || state == ALERT_) {
      p.dv = burn.dv; p.pcAfter = sda::foster(mx - burn.sx, my - burn.sy, D, HBR_M);
      p.missAfter = sqrt((mx - burn.sx) * (mx - burn.sx) + (my - burn.sy) * (my - burn.sy));
    }
    p.us = micros() - u0;
  } else { state = SAFE; burned = false; confirms = 0; uncertainSince = clearSince = 0; }

  lastSeq = k.seq; p.state = state;
  esp_now_send(EVERYONE, (uint8_t *)&p, sizeof p);
  Serial.printf("SAT%d %-9s %s Pc %.1e miss %.0f m sigma %.0f m | burn %+.2f m/s -> Pc %.1e miss %.0f m | %lu us\n", ROLE, STATE_NAME[state],
                autonomous ? "AUTONOMOUS" : "linked    ", p.pc, p.miss, p.sigma, p.dv, p.pcAfter, p.missAfter, (unsigned long)p.us);
}

void loop() {
  static uint32_t alertAt = 0;
  uint32_t t = millis();
  if (t - lastEval >= 500 && state != ALERT_) { lastEval = t; evaluate(); if (state == ALERT_) alertAt = t; }
  if (state == ALERT_ && t - alertAt > 2500) {      // show red for a moment, then fire
    burned = burn.ok || burn.dv != 0; state = AVOIDED; uncertainSince = 0; confirms = 0; thrustUntil = t + 1200; lastEval = t - 500;
  }
  bool blink = (t / 150) % 2;
  digitalWrite(LED_R, state == ALERT_);
  digitalWrite(LED_Y, state == UNCERTAIN && blink);
  digitalWrite(LED_G, state == SAFE || (state == AVOIDED && blink));
  digitalWrite(THRUSTER, t < thrustUntil);
  static bool buzzing = false; bool want = state == ALERT_ && blink;
  if (want != buzzing) { buzzing = want; if (want) tone(BUZZER, 2200); else noTone(BUZZER); }
}
#endif
