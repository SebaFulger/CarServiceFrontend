import Capacitor
import UIKit

/// The page, and what lies over it while the app is not in front.
class AppViewController: CAPBridgeViewController {
    private let cover = UIView()

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(AppWindow())
        bridge?.registerPluginInstance(PhoneSystem())
        bridge?.registerPluginInstance(TextReader())
        webView?.allowsBackForwardNavigationGestures = true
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
    }

    @objc private func hidePage() {
        guard let window = view.window else { return }
        cover.frame = window.bounds
        window.addSubview(cover)
    }

    @objc private func showPage() {
        cover.removeFromSuperview()
    }
}
