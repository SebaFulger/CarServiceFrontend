import Capacitor
import SwiftUI

struct CapacitorView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> CAPBridgeViewController { AppViewController() }

    func updateUIViewController(_ controller: CAPBridgeViewController, context: Context) {}
}
