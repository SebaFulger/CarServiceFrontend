import Capacitor
import UIKit

/// What the page decides about the window around it.
@objc(AppWindow)
class AppWindow: CAPPlugin, CAPBridgedPlugin {
    let identifier = "AppWindow"
    let jsName = "AppWindow"
    let pluginMethods: [CAPPluginMethod] = [.init(#selector(setTheme)), .init(#selector(setSecret))]

    /// The bars, dialogs and the keyboard follow the theme that is chosen in the app, not only that of the phone.
    @objc func setTheme(_ call: CAPPluginCall) {
        let styles: [String: UIUserInterfaceStyle] = ["light": .light, "dark": .dark]
        let style = styles[call.getString("theme") ?? ""] ?? .unspecified
        DispatchQueue.main.async {
            self.bridge?.viewController?.view.window?.overrideUserInterfaceStyle = style
            call.resolve()
        }
    }

    /// Somebody has swiped from the edge. What that means is up to the page, as with the back button of Android.
    func goBack(canGoBack: Bool) {
        notifyListeners("back", data: ["canGoBack": canGoBack])
    }

    /// Nothing to do: on iOS the cover is always there, and screenshots go on working.
    @objc func setSecret(_ call: CAPPluginCall) {
        call.resolve()
    }
}
