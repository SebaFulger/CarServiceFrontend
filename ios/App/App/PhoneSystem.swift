import Capacitor
import UIKit

/// What only the system can do for the page.
@objc(PhoneSystem)
class PhoneSystem: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PhoneSystem"
    let jsName = "PhoneSystem"
    let pluginMethods: [CAPPluginMethod] = [
        .init(#selector(deletePhotos)),
        .init(#selector(areMessagesShown)),
        .init(#selector(letMessagesIn)),
        .init(#selector(openNotificationSettings))
    ]

    /// Nothing to do: only Capacitor for Android keeps the photos of the camera.
    @objc func deletePhotos(_ call: CAPPluginCall) {
        call.resolve()
    }

    /// iOS says it with the permission.
    @objc func areMessagesShown(_ call: CAPPluginCall) {
        call.resolve(["shown": true])
    }

    /// Nothing to do: on iOS a phone ends its registration by itself, also without a signal.
    @objc func letMessagesIn(_ call: CAPPluginCall) {
        call.resolve()
    }

    @objc func openNotificationSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let settings = URL(string: UIApplication.openNotificationSettingsURLString) {
                UIApplication.shared.open(settings)
            }
            call.resolve()
        }
    }
}
