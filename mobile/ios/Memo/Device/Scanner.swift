import AVFoundation
import SwiftUI

/// The camera's picture, reporting the first QR code it sees.
struct Scanner: UIViewRepresentable {
    let found: (String) -> Void

    /// Whether the app may use the camera; asks the first time.
    static func allowed() async -> Bool {
        await AVCaptureDevice.requestAccess(for: .video)
    }

    func makeUIView(context: Context) -> Preview {
        let view = Preview()
        view.start(reporting: context.coordinator)
        return view
    }

    func updateUIView(_: Preview, context _: Context) {}

    static func dismantleUIView(_ view: Preview, coordinator _: Coordinator) { view.stop() }

    func makeCoordinator() -> Coordinator { Coordinator(found: found) }

    final class Coordinator: NSObject, AVCaptureMetadataOutputObjectsDelegate {
        private var found: ((String) -> Void)?

        init(found: @escaping (String) -> Void) { self.found = found }

        // The delegate queue is the main one, set below.
        nonisolated func metadataOutput(_: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from _: AVCaptureConnection) {
            guard let text = objects.lazy.compactMap({ ($0 as? AVMetadataMachineReadableCodeObject)?.stringValue }).first else { return }
            MainActor.assumeIsolated {
                found?(text)
                found = nil
            }
        }
    }

    final class Preview: UIView {
        private let session = AVCaptureSession()
        private let queue = DispatchQueue(label: "com.memo.app.scanner")

        override static var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }

        func start(reporting delegate: Coordinator) {
            guard let camera = AVCaptureDevice.default(for: .video),
                  let input = try? AVCaptureDeviceInput(device: camera), session.canAddInput(input) else { return }
            let output = AVCaptureMetadataOutput()
            session.addInput(input)
            guard session.canAddOutput(output) else { return }
            session.addOutput(output)
            output.setMetadataObjectsDelegate(delegate, queue: .main)
            output.metadataObjectTypes = [.qr]
            if let layer = layer as? AVCaptureVideoPreviewLayer {
                layer.session = session
                layer.videoGravity = .resizeAspectFill
            }
            // Starting blocks until the camera runs.
            nonisolated(unsafe) let session = session
            queue.async { session.startRunning() }
        }

        func stop() {
            nonisolated(unsafe) let session = session
            queue.async { session.stopRunning() }
        }
    }
}
