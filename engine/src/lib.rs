//! Distances are in metres, time in seconds. One instance per active journey.
use std::cell::RefCell;

#[derive(Default)]
struct Ride {
    stations: Vec<f64>,
    distance: f64,
    speed: f64,
    boost: u8,
    motion_distance: f64,
    // Remaining manual effort in joules when cycling, metres when walking.
    pending: f64,
    drive: f64,
    cadence: f64,
    crank: f64,
    braking: bool,
    last: i32,
    bike: bool,
    automatic: bool,
    short: bool,
    elapsed: f64,
    travelled: f64,
}

impl Ride {
    fn count(&self) -> usize {
        self.stations.partition_point(|&at| at <= self.distance)
    }

    fn multiplier(&self) -> f64 {
        f64::from(1_u8 << self.boost)
    }

    fn configure(&mut self, bike: bool, automatic: bool) {
        if self.bike != bike {
            // Dismount or mount at rest. Changing control source alone must
            // not reset wheel speed, posture or the integrated crank angle.
            self.speed = 0.;
            self.drive = 0.;
            self.cadence = 0.;
            self.crank = 0.;
            self.motion_distance = 0.;
        }
        if self.bike != bike || self.automatic != automatic {
            self.pending = 0.;
            self.last = 0;
            self.braking = false;
        }
        self.bike = bike;
        self.automatic = automatic;
    }

    fn brake(&mut self, apply: bool) {
        if !self.bike {
            return;
        }
        self.braking = apply && self.speed > 0.;
        if apply {
            self.automatic = false;
            self.last = 0;
            self.pending = 0.;
            self.drive = 0.;
        }
    }

    fn impulse(&mut self, side: i32, force: f64) -> bool {
        if self.last == side
            || !matches!(side, 1 | -1)
            || self.automatic
            || self.count() == self.stations.len()
            || !force.is_finite()
        {
            return false;
        }
        self.last = side;
        self.braking = false;
        let effort = force.clamp(0.5, 1.25);
        if self.bike {
            // Positive work at the wheel (joules). Limit the energy stored
            // in a burst of taps, never the distance a bicycle may travel.
            self.pending = (self.pending + 96. * effort).min(240.);
        } else {
            self.pending = (self.pending + 0.88 * effort).min(3.52);
        }
        true
    }

    fn engaged_cadence(&self) -> f64 {
        (2.7 + self.speed * 0.82).min(10.8)
    }

    // Relative motion between the hub and the sprocket, expressed as
    // equivalent tyre speed (m/s). This is zero under steady pedalling.
    fn freewheel_speed(&self) -> f64 {
        if self.bike {
            self.speed * (1. - self.cadence / self.engaged_cadence()).clamp(0., 1.)
        } else {
            0.
        }
    }

    fn cycle(&mut self, h: f64, slope: f64) -> f64 {
        const MASS: f64 = 86.; // kg, rider + bike
        const WEIGHT: f64 = MASS * 9.80665;
        const ROLL: f64 = 0.0058;
        const DRAG: f64 = 0.5 * 1.225 * 0.44; // 1/2 rho Cd A
        let v = self.speed;
        let parked = v == 0. && !self.automatic && self.pending == 0. && self.drive == 0.;
        if parked {
            return 0.;
        }
        // P = F v. The small-speed floor and force limit stand in for a
        // rider's starting gear. At speed, work spreads over a pedal stroke.
        let wheel_speed = v.max(1.12);
        let watts = if self.automatic {
            // Ease off the pedals on descents without governing gravity.
            152. * ((7.6 - v) / 1.45).clamp(0., 1.)
        } else {
            (self.pending * 3.8).min(365.)
        };
        let effort = (watts / wheel_speed).min(165.);
        if !self.automatic {
            self.pending = (self.pending - effort * wheel_speed * h).max(0.);
            if self.pending < 0.18 {
                self.pending = 0.;
            }
        }
        self.drive += (effort - self.drive) * (1. - (-h / 0.112).exp());
        if effort == 0. && self.drive < 0.12 {
            self.drive = 0.;
        }
        // Freewheel. Cranks slow to rest independently of the wheels.
        let target = self.engaged_cadence() * ((self.drive * wheel_speed) / 33.).clamp(0., 1.);
        self.cadence += (target - self.cadence) * (1. - (-h / 0.126).exp());
        if target == 0. && self.cadence < 0.025 {
            self.cadence = 0.;
        }
        self.crank += self.cadence * h;

        // grade = tan(theta). Signed gravity, tyre resistance against the
        // normal load, and quadratic air resistance act even while coasting.
        let normal = WEIGHT / (1. + slope * slope).sqrt();
        let resistance = normal * (slope + ROLL) + DRAG * v * v + 0.16 * v;
        let brake = if self.braking { 3.5 } else { 0. };
        let accel = (self.drive - resistance) / MASS - brake;
        self.speed = (v + accel * h).clamp(0., 18.);
        if self.speed == 0. {
            self.braking = false;
            if self.pending == 0. && !self.automatic {
                self.cadence = 0.;
                self.drive = 0.;
            }
        }
        (v + self.speed) * 0.5 * h
    }

    fn walk(&mut self, h: f64, slope: f64) -> f64 {
        const ACC: f64 = 3.4;
        let pace = (1. - slope * 2.6).clamp(0.62, 1.16);
        let target = if self.automatic {
            1.62 * pace
        } else {
            // Slow down over the last fraction of a stride.
            // Include this substep's travel in the stopping distance.
            let step = ACC * h;
            let limit = (2. * ACC * self.pending - step * self.speed + 0.25 * step * step)
                .max(0.)
                .sqrt()
                - step * 0.5;
            limit.clamp(0., 2.05 * pace)
        };
        let v = self.speed;
        self.speed += (target - v).clamp(-ACC * h, ACC * h);
        let d = (v + self.speed) * 0.5 * h;
        if self.automatic {
            return d;
        }
        if self.pending <= d + 1.0e-8 {
            self.speed = 0.;
            std::mem::take(&mut self.pending)
        } else {
            self.pending -= d;
            d
        }
    }

    // Integrate the same physical model on slow displays and high-refresh
    // monitors. Menus and background tabs don't contribute elapsed time.
    fn tick(&mut self, dt: f64, grade: f64) -> bool {
        let n = self.count();
        if n == self.stations.len() || !dt.is_finite() || dt <= 0. {
            return false;
        }
        let dt = dt.min(0.25);
        let slope = if grade.is_finite() {
            grade.clamp(-0.32, 0.32)
        } else {
            0.
        };
        let pieces = (dt * 120.).ceil() as u32;
        let h = dt / f64::from(pieces);
        let mut delta = 0.;
        for _ in 0..pieces {
            delta += if self.bike {
                self.cycle(h, slope)
            } else {
                self.walk(h, slope)
            };
        }
        // Boost changes how much ground we cover, without time-warping
        // gravity, effort, the crank or the rider's stride.
        let remaining = self.stations.last().unwrap() - self.distance;
        let factor = self.multiplier();
        delta = (delta * factor).min(remaining);
        if delta <= 0. {
            return false;
        }
        self.motion_distance += delta / factor;
        self.elapsed += dt;
        self.travelled += delta;
        self.distance += delta;
        if self.distance >= *self.stations.last().unwrap() {
            self.speed = 0.;
            self.pending = 0.;
            self.drive = 0.;
            self.cadence = 0.;
            self.braking = false;
            self.automatic = false;
        }
        if self.short
            && n > 0
            && self.distance >= self.stations[n - 1] + 35.
            && self.distance < self.stations[n] - 90.
        {
            self.distance = self.stations[n] - 90.;
            return true;
        }
        false
    }
}

thread_local! { static RIDE: RefCell<Ride> = RefCell::new(Ride::default()); }
fn edit<T>(op: impl FnOnce(&mut Ride) -> T) -> T {
    RIDE.with(|r| op(&mut r.borrow_mut()))
}

#[no_mangle]
pub extern "C" fn init(m: f64, elapsed: f64, travelled: f64, mode: i32, short: i32) {
    edit(|r| {
        *r = Ride {
            distance: m,
            elapsed,
            travelled,
            bike: mode != 0,
            short: short != 0,
            ..Ride::default()
        }
    })
}
#[no_mangle]
pub extern "C" fn checkpoint(at: f64) {
    edit(|r| r.stations.push(at))
}
#[no_mangle]
pub extern "C" fn step(side: i32, force: f64) -> bool {
    edit(|r| r.impulse(side, force))
}
#[no_mangle]
pub extern "C" fn tick(dt: f64, slope: f64) -> bool {
    edit(|r| r.tick(dt, slope))
}
#[no_mangle]
pub extern "C" fn configure(mode: i32, automatic: i32) {
    edit(|r| r.configure(mode != 0, automatic != 0))
}
#[no_mangle]
pub extern "C" fn set_boost(level: i32) {
    edit(|r| {
        r.boost = if (0..=3).contains(&level) {
            level as u8
        } else {
            0
        }
    })
}
// An explicit pause is distinct from releasing the pedals.
#[no_mangle]
pub extern "C" fn park() {
    edit(|r| {
        r.automatic = false;
        r.speed = 0.;
        r.cadence = 0.;
        r.pending = 0.;
        r.drive = 0.;
        r.braking = false;
        r.last = 0;
    })
}
#[no_mangle]
pub extern "C" fn brake(pressed: i32) {
    edit(|r| r.brake(pressed != 0))
}
// Keep the JS export without shadowing the native test runner's POSIX read().
#[cfg_attr(target_arch = "wasm32", no_mangle)]
pub extern "C" fn read(field: i32) -> f64 {
    edit(|r| match field {
        0 => r.distance,
        1 => r.speed * r.multiplier(),
        2 => r.count() as f64,
        3 => r.elapsed,
        4 => r.travelled,
        5 => r.last as f64,
        6 => r.crank,
        7 => r.cadence,
        8 => f64::from(r.braking),
        9 => r.drive,
        10 => r.freewheel_speed(),
        11 => f64::from(r.boost),
        12 => r.motion_distance,
        13 => r.speed,
        _ => 0.,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn start() -> Ride {
        Ride {
            stations: vec![32., 20000., 22000.],
            bike: true,
            ..Ride::default()
        }
    }

    #[test]
    fn boost_scales_ground_speed_and_distance_but_not_rider_or_clock() {
        for bike in [0, 1] {
            for auto in [0, 1] {
                let run = |level| {
                    init(0., 0., 0., bike, 0);
                    checkpoint(20000.);
                    configure(bike, auto);
                    set_boost(level);
                    for i in 0..25 {
                        if auto == 0 && i % 10 == 0 {
                            assert!(step(if i == 10 { 1 } else { -1 }, 1.));
                        }
                        tick(0.05, -0.02);
                    }
                    [read(0), read(1), read(3), read(4), read(6), read(12)]
                };
                let base = run(0);
                assert!(base[0] > 0. && base[1] > 0.);
                for (level, factor) in [(1, 2.), (2, 4.), (3, 8.)] {
                    let [m, speed, time, odo, crank, steps] = run(level);
                    assert_eq!(m, base[0] * factor);
                    assert_eq!(speed, base[1] * factor);
                    assert_eq!(odo, m);
                    assert_eq!([time, crank, steps], [base[2], base[4], base[5]]);
                    set_boost(0);
                    assert_eq!(read(1), base[1]);
                    assert_eq!(read(0), m);
                }
            }
        }
    }

    #[test]
    fn boost_survives_control_changes_and_stops_exactly_at_destination() {
        init(10., 1., 2., 1, 0);
        checkpoint(11.);
        set_boost(3);
        configure(0, 1);
        tick(0.25, 0.);
        assert_eq!(read(11), 3.);
        assert_eq!(read(0), 10.85);
        tick(0.25, 0.);
        assert_eq!(read(2), 1.);
        assert_eq!(read(1), 0.);
        assert_eq!(read(4), 3.);
        assert!((read(12) - 0.125).abs() < 1e-10);
        for bad in [-1, 4, 100] {
            set_boost(bad);
            assert_eq!(read(11), 0.);
        }
        set_boost(2);
        init(0., 0., 0., 0, 0);
        assert_eq!(read(11), 0.);
    }

    fn pedal(hz: i32, seconds: i32) -> Ride {
        let mut r = start();
        for i in 0..hz * seconds {
            let side = if i % hz == 0 { -1 } else { 1 };
            let v = r.speed;
            if i % (hz / 2) == 0 {
                assert!(r.impulse(side, 1.));
                assert!(!r.impulse(side, 1.));
                assert_eq!(r.speed, v);
            }
            r.tick(1. / hz as f64, 0.);
            assert!((r.speed - v).abs() < 2.15 / hz as f64);
        }
        r
    }

    #[test]
    fn alternate_and_coast() {
        let mut r = pedal(60, 12);
        assert!((5.0..8.8).contains(&r.speed), "{}", r.speed);
        for _ in 0..120 {
            r.tick(1. / 60., 0.);
        }
        let cruise = r.speed;
        let m = r.distance;
        for _ in 0..600 {
            r.tick(1. / 60., 0.);
        }
        assert!(r.speed < cruise && r.speed > cruise * 0.62);
        assert!(r.distance > m + cruise * 7.);
        let a = r.crank;
        for _ in 0..600 {
            r.tick(0.2, 0.);
        }
        assert_eq!(r.speed, 0.);
        assert_eq!(r.crank, a);
    }

    #[test]
    fn hub_turns_independently_of_loaded_chain() {
        let mut r = Ride {
            automatic: true,
            ..start()
        };
        for _ in 0..60 {
            r.tick(0.1, 0.);
        }
        assert!(r.drive > 0. && r.cadence > 5.);
        assert!(r.freewheel_speed() < 0.1);
        r.configure(true, false);
        for _ in 0..45 {
            r.tick(0.1, -0.06);
        }
        assert!(r.speed > 5.);
        assert_eq!(r.drive, 0.);
        assert_eq!(r.cadence, 0.);
        assert!((r.freewheel_speed() - r.speed).abs() < 1e-9);
        r.brake(true);
        for _ in 0..60 {
            r.tick(0.1, 0.);
        }
        assert_eq!(r.freewheel_speed(), 0.);
        r.configure(false, true);
        r.tick(0.1, 0.);
        assert_eq!(r.freewheel_speed(), 0.);
    }

    #[test]
    fn gravity_and_braking() {
        let mut r = start();
        // A parked bike does not roll away as a preview opens.
        r.tick(0.25, -0.15);
        assert_eq!(r.distance, 0.);
        r.impulse(-1, 1.);
        for _ in 0..40 {
            r.tick(0.1, -0.04);
        }
        let before = r.speed;
        for _ in 0..100 {
            r.tick(0.1, -0.04);
        }
        assert!(r.speed > before + 2.);
        let downhill = r.speed;
        for _ in 0..20 {
            r.tick(0.1, 0.04);
        }
        assert!(r.speed < downhill - 0.8);
        let v = r.speed;
        r.brake(true);
        r.tick(0.1, -0.04);
        assert!(r.speed < v && r.speed > v - 0.4);
        for _ in 0..40 {
            r.tick(0.1, -0.04);
        }
        assert_eq!(r.speed, 0.);
        assert!(!r.braking);
        assert!(r.impulse(1, 1.));
        r.tick(0.1, 0.);
        assert!(r.speed > 0.);
    }

    #[test]
    fn riders_keep_momentum_across_control_modes() {
        let mut r = pedal(60, 8);
        let v = r.speed;
        r.configure(true, true);
        assert_eq!(r.speed, v);
        for _ in 0..150 {
            r.tick(0.1, -0.06);
        }
        assert!(r.speed > 9.);
        let fast = r.speed;
        r.configure(true, false);
        r.impulse(-1, 1.);
        assert_eq!(r.speed, fast);
        r.tick(0.02, -0.06);
        assert!((r.speed - fast).abs() < 0.05);
        r.configure(false, false);
        assert_eq!(r.speed, 0.);
    }

    #[test]
    fn independent_of_refresh_rate() {
        let mut slow = pedal(20, 16);
        let mut fast = pedal(144, 16);
        for _ in 0..120 {
            slow.tick(1. / 20., -0.03);
        }
        for _ in 0..864 {
            fast.tick(1. / 144., -0.03);
        }
        assert!((slow.speed - fast.speed).abs() < 0.015);
        assert!((slow.distance - fast.distance).abs() < 0.13);
        assert!((slow.crank - fast.crank).abs() < 0.13);
    }

    #[test]
    fn walking_stays_step_limited_even_on_hills() {
        let mut r = start();
        r.configure(false, false);
        assert!(r.impulse(-1, 1.));
        assert!(!r.impulse(-1, 1.));
        for _ in 0..180 {
            let v = r.speed;
            r.tick(1. / 60., -0.12);
            assert!((r.speed - v).abs() < 0.10);
        }
        assert!((r.distance - 0.88).abs() < 1e-7);
        assert_eq!(r.speed, 0.);
    }
    #[test]
    fn short_does_not_award_unvisited_stamps() {
        let mut r = Ride {
            short: true,
            automatic: true,
            ..start()
        };
        while !r.tick(0.1, 0.) {
            assert!(r.elapsed < 20.);
        }
        assert_eq!(r.count(), 1);
        assert_eq!(r.distance, 19910.);
        assert!(r.travelled < 68.);
        for _ in 0..600 {
            r.tick(0.1, 0.);
        }
        assert_eq!(r.count(), 3);
        assert_eq!(r.distance, 22000.);
        assert_eq!(r.speed, 0.);
    }
    #[test]
    fn continuous_mode_and_walking() {
        let mut r = Ride {
            bike: false,
            automatic: true,
            ..start()
        };
        for _ in 0..600 {
            assert!(!r.tick(0.1, 0.));
        }
        assert!(r.distance > 90. && r.distance < 100.);
        assert_eq!(r.travelled, r.distance);
        assert_eq!(r.count(), 1);
    }
}
