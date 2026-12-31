//! Whether this installation can update itself (docs/desktop.md). The update itself is the plugin of
//! Helix.

use tauri::utils::config::BundleType;

/// Not in a package of the system, which only the system updates and `latest.json` has no file for,
/// and not while the start is checked, which looks for nothing.
pub fn offered(start_check: bool, bundle: Option<BundleType>) -> bool {
    !start_check && !matches!(bundle, Some(BundleType::Deb | BundleType::Rpm))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_installers_that_can_replace_themselves_offer_updates() {
        for bundle in [BundleType::AppImage, BundleType::Nsis, BundleType::App] {
            assert!(offered(false, Some(bundle)));
        }
    }

    #[test]
    fn a_package_of_the_system_offers_none() {
        assert!(!offered(false, Some(BundleType::Deb)));
        assert!(!offered(false, Some(BundleType::Rpm)));
    }

    #[test]
    fn the_check_of_the_start_looks_for_nothing() {
        assert!(!offered(true, Some(BundleType::AppImage)));
        assert!(!offered(true, None));
    }
}
