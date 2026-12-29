import SwiftUI
import Capacitor
import CoreMotion

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        SlopedayViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

class SlopedayViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(PhonePlugin())
    }
}

/// Fall detection (js/fall.js): reports hard blows and whether the phone is being moved.
/// It also runs while the phone is locked, as long as the ski day keeps the app alive for its position.
@objc(PhonePlugin)
class PhonePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "PhonePlugin"
    let jsName = "Phone"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "awake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "motionStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "motionStop", returnType: CAPPluginReturnPromise)
    ]
    private let manager = CMMotionManager()
    private var lastBlow = Date.distantPast
    private var lastStir = Date.distantPast

    /* Keeps the display on while a video is made (js/replay.js) */
    @objc func awake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = on; call.resolve() }
    }

    @objc func motionStart(_ call: CAPPluginCall) {
        guard manager.isAccelerometerAvailable else { return call.reject("No accelerometer.") }
        manager.accelerometerUpdateInterval = 0.02
        manager.startAccelerometerUpdates(to: .main) { [weak self] data, _ in
            guard let self, let a = data?.acceleration else { return }
            let g = (a.x * a.x + a.y * a.y + a.z * a.z).squareRoot()
            let now = Date()
            if g > 3, now.timeIntervalSince(self.lastBlow) > 0.2 {
                self.lastBlow = now
            } else if abs(g - 1) > 0.35, now.timeIntervalSince(self.lastStir) > 1.5 {
                self.lastStir = now
            } else {
                return
            }
            self.notifyListeners("motion", data: ["g": g])
        }
        call.resolve()
    }

    @objc func motionStop(_ call: CAPPluginCall) {
        manager.stopAccelerometerUpdates()
        call.resolve()
    }
}
