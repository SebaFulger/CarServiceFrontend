import Capacitor
import UIKit
import WebKit

/// What only the system can do for the page.
@objc(PhoneSystem)
class PhoneSystem: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PhoneSystem"
    let jsName = "PhoneSystem"
    let pluginMethods: [CAPPluginMethod] = [
        .init(#selector(deletePhotos)),
        .init(#selector(clearCaches)),
        .init(#selector(areMessagesShown)),
        .init(#selector(letMessagesIn)),
        .init(#selector(openNotificationSettings))
    ]

    /// The web view puts everything that somebody chooses or takes for the page into a folder of its own, as it was, and
    /// leaves it there.
    @objc func deletePhotos(_ call: CAPPluginCall) {
        let files = FileManager.default
        let folder = files.temporaryDirectory
        for name in (try? files.contentsOfDirectory(atPath: folder.path)) ?? [] where name.hasPrefix("WKFileUploadPanel") {
            try? files.removeItem(at: folder.appendingPathComponent(name))
        }
        call.resolve()
    }

    /// Pictures from the storage. What the page itself keeps, such as the language, stays.
    @objc func clearCaches(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let types: Set = [WKWebsiteDataTypeDiskCache, WKWebsiteDataTypeMemoryCache, WKWebsiteDataTypeFetchCache]
            let store = self.webView?.configuration.websiteDataStore ?? .default()
            store.removeData(ofTypes: types, modifiedSince: .distantPast) {
                call.resolve()
            }
        }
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
