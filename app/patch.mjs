/* patch.mjs -- after every npm install: teaches the location plugin setPace({ id, interval }).
 * It asks for a position every second, always. In a hut that empties the phone for nothing (js/pace.js).
 * The request is only exchanged, the service keeps running: starting a new one is not allowed from a pocket. */
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'node_modules/@capacitor-community/background-geolocation');
function edit(f, pairs) { const p = path.join(dir, f); let s = fs.readFileSync(p, 'utf8'); if (s.includes('setPace')) return; for (const [a, b] of pairs) { if (s.split(a).length !== 2) throw new Error(f + ' has changed, patch.mjs does not fit any more: ' + a.trim().slice(0, 60)); s = s.replace(a, () => b); } fs.writeFileSync(p, s); console.log('patched', f); }
const J = 'android/src/main/java/com/equimaps/capacitor_background_geolocation/';
edit(J + 'BackgroundGeolocationService.java', [['        void onPermissionsGranted() {', `        boolean setPace(String id, long interval) {
            for (Watcher watcher : watchers) {
                if (!watcher.id.equals(id)) continue;
                watcher.locationRequest.setInterval(interval);
                watcher.locationRequest.setFastestInterval(Math.min(interval, 1000));
                watcher.locationRequest.setMaxWaitTime(interval);
                try {
                    // the same callback: replaces the request that is running
                    watcher.client.requestLocationUpdates(watcher.locationRequest, watcher.locationCallback, null);
                } catch (SecurityException ignore) {}
                return true;
            }
            return false;
        }

        void onPermissionsGranted() {`]]);
edit(J + 'BackgroundGeolocation.java', [['    @PluginMethod()\n    public void openSettings(', `    @PluginMethod()
    public void setPace(PluginCall call) {
        Integer interval = call.getInt("interval", 1000);
        if (service == null || !service.setPace(call.getString("id"), Math.max(1000, Math.min(60000, interval)))) {
            call.reject("No such watcher.");
            return;
        }
        call.resolve();
    }

    @PluginMethod()
    public void openSettings(`]]);
edit('ios/Plugin/Swift/Plugin.swift', [
    ['        CAPPluginMethod(name: "openSettings",', '        CAPPluginMethod(name: "setPace", returnType: CAPPluginReturnPromise),\n        CAPPluginMethod(name: "openSettings",'],
    ['    @objc func openSettings(', `    @objc func setPace(_ call: CAPPluginCall) {
        // iOS has no interval. Resting it may be content with less, but still sees when somebody leaves.
        DispatchQueue.main.async {
            guard let watcher = self.watchers.first(where: { $0.callbackId == call.getString("id") }) else {
                return call.reject("No such watcher.")
            }
            watcher.locationManager.desiredAccuracy = (call.getInt("interval") ?? 1000) >= 10000
                ? kCLLocationAccuracyNearestTenMeters
                : kCLLocationAccuracyBest
            return call.resolve()
        }
    }

    @objc func openSettings(`]]);
