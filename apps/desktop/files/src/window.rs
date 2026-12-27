//! Size and place of the window between two starts, in physical pixels.

/// The window as it was, not maximized; `maximized` says whether it was.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Geometry {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub maximized: bool,
}

/// The part of a screen that windows may use.
#[derive(Debug, Clone, Copy)]
pub struct Area {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    /// Physical pixels per logical one.
    pub scale: f64,
}

/// So much of the top edge has to be on a screen, so that the window can be taken and moved.
const GRIP: (i64, i64) = (120, 32);

impl Geometry {
    pub fn to_text(self) -> String {
        format!(
            "{} {} {} {} {}\n",
            self.x,
            self.y,
            self.width,
            self.height,
            u8::from(self.maximized)
        )
    }

    pub fn from_text(text: &str) -> Option<Self> {
        let mut parts = text.split_whitespace();
        let geometry = Geometry {
            x: parts.next()?.parse().ok()?,
            y: parts.next()?.parse().ok()?,
            width: parts.next()?.parse().ok()?,
            height: parts.next()?.parse().ok()?,
            maximized: parts.next()? == "1",
        };
        (geometry.width > 0 && geometry.height > 0).then_some(geometry)
    }

    /// Raised to the smallest size of the window, given in logical pixels.
    pub fn at_least(self, (width, height): (f64, f64), scale: f64) -> Geometry {
        Geometry {
            width: self.width.max((width * scale).round() as u32),
            height: self.height.max((height * scale).round() as u32),
            ..self
        }
    }

    /// Where the window can be shown on the screens there are now, the first being the main one,
    /// and how large: at least `smallest`, in logical pixels, as far as the screen allows.
    /// One whose top edge is on none of them comes to the middle of the first.
    pub fn on_screen(self, screens: &[Area], smallest: (f64, f64)) -> Geometry {
        let visible = |screen: &&Area| {
            let (x, y) = (i64::from(self.x), i64::from(self.y));
            let (left, top) = (i64::from(screen.x), i64::from(screen.y));
            let across =
                (x + i64::from(self.width)).min(left + i64::from(screen.width)) - x.max(left);
            across >= GRIP.0 && y >= top && y <= top + i64::from(screen.height) - GRIP.1
        };
        if let Some(screen) = screens.iter().find(visible) {
            let raised = self.at_least(smallest, screen.scale);
            return Geometry {
                width: raised.width.min(screen.width),
                height: raised.height.min(screen.height),
                ..self
            };
        }
        let Some(main) = screens.first() else {
            return self;
        };
        let raised = self.at_least(smallest, main.scale);
        let width = raised.width.min(main.width);
        let height = raised.height.min(main.height);
        Geometry {
            x: main.x + ((main.width - width) / 2) as i32,
            y: main.y + ((main.height - height) / 2) as i32,
            width,
            height,
            ..self
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const MAIN: Area = Area {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
        scale: 1.0,
    };
    const LEFT: Area = Area {
        x: -1280,
        y: 0,
        width: 1280,
        height: 1024,
        scale: 1.0,
    };

    const SMALLEST: (f64, f64) = (720.0, 480.0);

    fn at(x: i32, y: i32) -> Geometry {
        Geometry {
            x,
            y,
            width: 800,
            height: 600,
            maximized: false,
        }
    }

    #[test]
    fn keeps_a_window_that_can_be_taken() {
        assert_eq!(at(100, 100).on_screen(&[MAIN], SMALLEST), at(100, 100));
        assert_eq!(
            at(-1000, 50).on_screen(&[MAIN, LEFT], SMALLEST),
            at(-1000, 50)
        );
        assert_eq!(at(1800, 900).on_screen(&[MAIN], SMALLEST), at(1800, 900));
    }

    #[test]
    fn brings_a_window_back_that_would_be_off_the_screen() {
        // The screen on the left is gone, or the window is above, below or nearly past the edge.
        for lost in [at(-1000, 50), at(100, -200), at(100, 1070), at(1850, 100)] {
            assert_eq!(lost.on_screen(&[MAIN], SMALLEST), at(560, 240));
        }
    }

    #[test]
    fn shrinks_a_window_larger_than_the_screen() {
        let large = Geometry {
            width: 3000,
            height: 2000,
            ..at(5000, 5000)
        };
        let shown = large.on_screen(&[MAIN], SMALLEST);
        assert_eq!(
            (shown.x, shown.y, shown.width, shown.height),
            (0, 0, 1920, 1080)
        );
    }

    #[test]
    fn raises_a_window_smaller_than_the_smallest() {
        let small = Geometry {
            width: 640,
            height: 300,
            ..at(100, 100)
        };
        let size = |shown: Geometry| (shown.width, shown.height);
        let dense = Area { scale: 2.0, ..MAIN };

        assert_eq!(size(small.on_screen(&[MAIN], SMALLEST)), (720, 480));
        // The sizes are physical pixels, the smallest ones are not.
        assert_eq!(size(small.on_screen(&[dense], SMALLEST)), (1440, 960));
        // Also when it comes back to the middle.
        let lost = Geometry { x: -5000, ..small };
        assert_eq!(size(lost.on_screen(&[MAIN], SMALLEST)), (720, 480));
        // Without a screen.
        assert_eq!(size(small.at_least(SMALLEST, 1.5)), (1080, 720));
        assert_eq!(at(0, 0).at_least(SMALLEST, 1.0), at(0, 0));
    }

    #[test]
    fn reads_what_it_writes_and_nothing_else() {
        let geometry = Geometry {
            maximized: true,
            ..at(-5, 7)
        };
        assert_eq!(Geometry::from_text(&geometry.to_text()), Some(geometry));
        assert_eq!(Geometry::from_text("1 2 0 4 0"), None);
        assert_eq!(Geometry::from_text("nonsense"), None);
    }
}
