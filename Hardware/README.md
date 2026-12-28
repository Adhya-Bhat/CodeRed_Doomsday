# Hardware: tabletop satellite collision-avoidance demo

Two ESP32 "satellites" and an ESP32-S3 "ground station" run the collision check on the boards themselves.
The ground station tracks a piece of debris and broadcasts the track. Each satellite then works out its own
risk, asks for a better track if it is unsure, and plans its own avoidance burn.

This is a scaled analogue: 1 cm on the table stands for 20 m at closest approach. The orbit prediction,
collision probability and burn planning are real calculations that run on the ESP32. The debris position is
simulated with a joystick for now, and the burn is planned and displayed, not physically carried out.

## Status

| Part | Status |
|---|---|
| Radio link between all three boards | Working |
| On-board collision probability and burn planning | Working |
| Joystick-controlled virtual debris | Working |
| Laptop dashboard | Working |
| LEDs and buzzer on the satellites | To do |
| IR sensor (satellite works without the ground station) | To do |
| Battery power for the satellites | To do |
| OLED on the ground station | To do |
| Real sensing: 2 ultrasonic sensors on 2 servos | To do |

## Folder layout

```
hardware/
  README.md
  ground_dashboard.py      laptop dashboard, reads the ground station over USB
  sda_node/
    sda_node.ino           one sketch for every board
    sda_core.h             orbit, collision probability and burn maths
```

`sda_node.ino` and `sda_core.h` must stay together in a folder named `sda_node`.

## Boards and settings

One sketch runs on all boards. Change these lines near the top of `sda_node.ino` before each upload:

| Board | `ROLE` | `USE_JOYSTICK` | `USE_OLED` |
|---|---|---|---|
| Satellite 1 (ESP32) | `ROLE_SAT1` | ignored | ignored |
| Satellite 2 (ESP32) | `ROLE_SAT2` | ignored | ignored |
| Ground station (ESP32-S3) | `ROLE_GROUND` | `1` for joystick, `0` for real sensors | `1` if the OLED is fitted, else `0` |

Arduino IDE settings:

| | Satellites | Ground station |
|---|---|---|
| Board | ESP32 Dev Module | ESP32S3 Dev Module |
| USB port on the board | The only one | The one labelled USB |
| USB CDC On Boot | Not applicable | Enabled |
| Serial Monitor speed | 115200 | 115200 |

The U8g2 library is needed only when `USE_OLED` is `1`.

If an S3 upload cannot connect: hold BOOT, tap RESET, release BOOT, upload, then tap RESET once.

## Wiring

### Each satellite

| Part | ESP32 pin | Notes |
|---|---|---|
| Red LED | 4 | 220-330 ohm resistor in series |
| Yellow LED | 18 | 220-330 ohm resistor in series |
| Green LED | 16 (RX2) | 220-330 ohm resistor in series |
| Buzzer + | 17 (TX2) | Buzzer - to GND |
| IR obstacle sensor OUT | 13 | Power it from 3.3 V |
| Battery through a boost converter | VIN, GND | Set to 5 V before connecting |

### Ground station (ESP32-S3)

| Part | ESP32-S3 pin | Notes |
|---|---|---|
| Joystick VRx / VRy | 1 / 2 | Power it from 3.3 V, not 5 V |
| OLED SDA / SCL | 16 / 17 | 0.96 inch SSD1306; a 1.3 inch SH1106 needs one line changed |
| Ultrasonic A trigger / echo | 4 / 5 | Echo needs a voltage divider |
| Servo A signal | 13 | Separate 5 V supply |
| Ultrasonic B trigger / echo | 14 / 18 | Echo needs a voltage divider |
| Servo B signal | 21 | Separate 5 V supply |

### Safety

- Ultrasonic echo is 5 V and the ESP32 accepts 3.3 V. Use 1 kohm from echo to the pin and 2 kohm from the pin to GND.
- Do not power servos from an ESP32 pin. Join the grounds of all supplies.
- Do not connect USB and the battery to the same board at the same time.
- Unplug a board before changing its wiring. Do not use a swollen LiPo battery.

## Running the demo

1. Power both satellites and plug the ground station into the laptop.
2. Close the Arduino Serial Monitor. Only one program can use the port.
3. In this folder, run (use your own port number):

   ```
   python -m pip install pyserial
   python ground_dashboard.py COM7
   ```

4. Open http://localhost:8001.
5. Move the debris onto a satellite and let go of the joystick.

`python ground_dashboard.py --fake` shows the page with made-up data and no hardware.
Press Ctrl+C to stop the dashboard before uploading code again.

| State | Meaning | LED |
|---|---|---|
| SAFE | Collision probability below 1 in 10,000 | Green |
| UNCERTAIN | Risky, but the track is too vague: a better one is requested | Yellow, blinking |
| ALERT | Risk confirmed, burn being planned | Red, with buzzer |
| AVOIDED | Burn chosen that removes the risk | Green, blinking |

If the ground station goes silent for 5 seconds, the satellites switch to `AUTONOMOUS` and use their own IR sensor.

## How it works

1. The ground station sends the debris position and its uncertainty over ESP-NOW (direct board-to-board radio, no router).
2. Each satellite predicts its own orbit with gravity, J2 and drag, using RK4 in `double` precision.
3. It computes the 2-D Foster collision probability against a 20 m combined radius.
4. At 1e-4 or above it goes to UNCERTAIN, and the ground station assigns a second sensor to refine the track.
5. If two readings in a row confirm the risk, it searches for the smallest along-track burn that brings the
   probability below 1e-6 at closest approach, 45 minutes ahead.

The maths follows the same models as `sda/dynamics.py` and `sda/pc.py` in the main simulation.

## Measured on our boards

| Quantity | Value |
|---|---|
| Collision risk check on the ESP32 | about 17 ms |
| Risk check plus burn planning | 120 to 205 ms |
| Example burn | +0.02 m/s cut the probability from 2.8e-2 to 2.8e-7 |

## Troubleshooting

| Problem | Fix |
|---|---|
| Satellite prints `"trk"` lines | It has the ground station code: set `ROLE` and upload again |
| Satellite stays `AUTONOMOUS` | The ground station is off or out of range: tap RESET on both |
| S3 prints only `ESP-ROM...` | Enable USB CDC On Boot, upload again, tap RESET |
| Debris stuck in a corner | Joystick not connected, or not powered |
| Joystick left and right swapped | In `readCoarse()`, change `vx += joy(JOY_X)` to `vx -= joy(JOY_X)` |
| Dashboard says "disconnected" | Close the Serial Monitor and check the COM number |
| Dashboard says "No link" for a satellite | That satellite has no power |
| Real sensors turn the wrong way | Change `SERVO_DIR` to `1` |
