import Capacitor
import UIKit

/// The page, and what lies over it while the app is not in front.
class AppViewController: CAPBridgeViewController, UIGestureRecognizerDelegate {
    private let cover = UIView()
    private let appWindow = AppWindow()

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(appWindow)
        bridge?.registerPluginInstance(PhoneSystem())
        bridge?.registerPluginInstance(TextReader())
        // The gesture of iOS shows the page before from a picture that it has kept, also over the lock and to the next person
        // (ADR 0016). So the page goes back itself. The preview of a link would lie over the lock as well.
        webView?.allowsBackForwardNavigationGestures = false
        webView?.allowsLinkPreview = false
        let edge = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(goBack))
        edge.edges = .left
        edge.delegate = self
        webView?.addGestureRecognizer(edge)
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

    /// The page scrolls at the same time.
    func gestureRecognizer(
        _ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
    ) -> Bool {
        true
    }

    @objc private func goBack(_ edge: UIScreenEdgePanGestureRecognizer) {
        guard edge.state == .ended, let page = webView else { return }
        let isFar = edge.translation(in: page).x > page.bounds.width / 3
        let speed = edge.velocity(in: page).x
        if speed > 500 || (isFar && speed >= 0) {
            appWindow.goBack(canGoBack: page.canGoBack)
        }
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
