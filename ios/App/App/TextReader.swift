import AVFoundation
import Capacitor
import CoreImage
import Vision

/// Reads the text in a photo on the phone itself. The photo never leaves it (ADR 0018).
@objc(TextReader)
class TextReader: CAPPlugin, CAPBridgedPlugin {
    let identifier = "TextReader"
    let jsName = "TextReader"
    let pluginMethods: [CAPPluginMethod] = [.init(#selector(read)), .init(#selector(camera))]

    /// A plate that is seen from the side is narrow, and its line slopes while its letters stand. So the photo is also read
    /// stretched and sheared.
    private static let views: [CGAffineTransform] = [.identity] + [0, 0.12, -0.12].map {
        CGAffineTransform(a: 1.35, b: $0, c: 0, d: 1, tx: 0, ty: 0)
    }

    @objc func read(_ call: CAPPluginCall) {
        guard let text = call.getString("image"), let data = Data(base64Encoded: text), let photo = CIImage(data: data) else {
            call.reject("No image")
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                call.resolve(["passes": try Self.views.map { try Self.lines(in: photo.transformed(by: $0)) }])
            } catch {
                call.reject("Not read")
            }
        }
    }

    private static func lines(in photo: CIImage) throws -> [String] {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        // A plate is no word, and must not be made into one.
        request.usesLanguageCorrection = false
        request.recognitionLanguages = ["en-US"]
        try VNImageRequestHandler(ciImage: photo).perform([request])
        return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }
    }

    /// Whether the person lets the app use the camera. Opening it asks them, if nobody has yet.
    @objc func camera(_ call: CAPPluginCall) {
        let states: [AVAuthorizationStatus: String] = [.authorized: "allowed", .notDetermined: "unknown"]
        call.resolve(["state": states[AVCaptureDevice.authorizationStatus(for: .video)] ?? "refused"])
    }
}
