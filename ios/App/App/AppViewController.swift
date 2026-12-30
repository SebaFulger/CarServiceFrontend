import Capacitor
import UIKit
import WebKit

/// The page, and what lies over it while the app is not in front.
class AppViewController: CAPBridgeViewController {
    private let cover = UIView()
    /// The page says when the lock is open. It never is before the page has said so, and not after a rest either.
    private var isOpen = false

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(AppWindow())
        bridge?.registerPluginInstance(PhoneSystem())
        bridge?.registerPluginInstance(TextReader())
        allowOtherPages(false)
        if let response = AppDelegate.startedBy {
            // The plugin keeps it until the page listens.
            bridge?.notificationRouter.pushNotificationHandler?.didReceive(response: response)
            AppDelegate.startedBy = nil
        }

        // The app switcher shows a picture of every app, and the page has customers in it (ADR 0016).
        cover.backgroundColor = UIColor(named: "Surface")
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(hidePage), name: UIScene.willDeactivateNotification, object: nil)
        center.addObserver(self, selector: #selector(showPage), name: UIScene.didActivateNotification, object: nil)
        center.addObserver(self, selector: #selector(rest), name: UIScene.didEnterBackgroundNotification, object: nil)
    }

    /// Call it on the main thread. A word that arrives while the app is away comes from before that, so it counts for nothing.
    func setOpen(_ open: Bool) {
        let state = view.window?.windowScene?.activationState
        isOpen = open && state != .background
        // Otherwise `showPage` does it, once the app is in front.
        allowOtherPages(isOpen && state == .foregroundActive)
    }

    /// The lock is a dialog of the page. A swipe from the edge and the preview of a link show other pages, over which it has
    /// no power: iOS draws them itself, from pictures that it has kept (ADR 0016).
    private func allowOtherPages(_ allowed: Bool) {
        webView?.allowsBackForwardNavigationGestures = allowed
        webView?.allowsLinkPreview = allowed
    }

    @objc private func hidePage() {
        allowOtherPages(false)
        guard let window = view.window else { return }
        cover.frame = window.bounds
        window.addSubview(cover)
    }

    /// Also after something that only lay over the app, such as the Control Center.
    @objc private func showPage() {
        cover.removeFromSuperview()
        allowOtherPages(isOpen)
    }

    @objc private func rest() {
        isOpen = false
    }
}
