import AVFoundation
import CoreMIDI
import UIKit
import WebKit

final class TrainerBridge: NSObject, WKScriptMessageHandler {
    weak var web: WKWebView?
    private var client: MIDIClientRef = 0
    private var input: MIDIPortRef = 0
    private var output: MIDIPortRef = 0
    private var sources: [String: MIDIEndpointRef] = [:]
    private var destinations: [String: MIDIEndpointRef] = [:]

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.scheme == "trainer",
              let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
        switch action {
        case "wake":
            UIApplication.shared.isIdleTimerDisabled = body["active"] as? Bool == true
                && UIApplication.shared.applicationState == .active
        case "ports":
            connectMIDI()
            refreshPorts()
        case "send":
            guard let id = body["id"] as? String, let endpoint = destinations[id],
                  let bytes = body["bytes"] as? [UInt8], bytes.count == 3,
                  [0x80, 0x90, 0xb0].contains(bytes[0] & 0xf0), bytes[1] < 128, bytes[2] < 128 else { return }
            let delay = max(0, min(body["delay"] as? Double ?? 0, 2000))
            var list = MIDIEventList()
            let packet = MIDIEventListInit(&list, ._1_0)
            var word = UInt32(0x20000000) | UInt32(bytes[0]) << 16 | UInt32(bytes[1]) << 8 | UInt32(bytes[2])
            let timestamp = mach_absolute_time() + AVAudioTime.hostTime(forSeconds: delay / 1000)
            _ = MIDIEventListAdd(&list, MemoryLayout<MIDIEventList>.size, packet, timestamp, 1, &word)
            MIDISendEventList(output, endpoint, &list)
        case "clear":
            if let id = body["id"] as? String, let endpoint = destinations[id] { MIDIFlushOutput(endpoint) }
        default: break
        }
    }

    private func connectMIDI() {
        guard client == 0 else { return }
        guard MIDIClientCreateWithBlock("Triplet Trainer" as CFString, &client, { [weak self] _ in
            DispatchQueue.main.async { self?.refreshPorts() }
        }) == noErr else { return }
        MIDIOutputPortCreate(client, "Trainer output" as CFString, &output)
        MIDIInputPortCreateWithProtocol(client, "Trainer input" as CFString, ._1_0, &input) { [weak self] events, endpoint in
            guard let endpoint else { return }
            let source = MIDIEndpointRef(UInt(bitPattern: endpoint))
            var received: [[UInt8]] = []
            // CoreMIDI has already translated input to MIDI 1.0 UMP. Channel
            // voice messages fit in one word; other UMPs may span several.
            withUnsafeMutablePointer(to: &received) { context in
                MIDIEventListForEachEvent(events, { context, _, message in
                    guard let context, message.type == .channelVoice1 else { return }
                    let note = message.channelVoice1
                    let status = UInt8(note.status.rawValue) << 4 | note.channel
                    guard status & 0xf0 == 0x90 else { return }
                    context.assumingMemoryBound(to: [[UInt8]].self).pointee.append([status, note.note.number, note.note.velocity])
                }, context)
            }
            for bytes in received {
                DispatchQueue.main.async { self?.deliverInput(source, bytes) }
            }
        }
    }

    private func refreshPorts() {
        guard client != 0 else { sendPorts(); return }
        let newSources = endpoints(count: MIDIGetNumberOfSources(), get: MIDIGetSource)
        for (id, endpoint) in sources where newSources[id] != endpoint { MIDIPortDisconnectSource(input, endpoint) }
        for (id, endpoint) in newSources where sources[id] != endpoint {
            MIDIPortConnectSource(input, endpoint, UnsafeMutableRawPointer(bitPattern: UInt(endpoint)))
        }
        sources = newSources
        destinations = endpoints(count: MIDIGetNumberOfDestinations(), get: MIDIGetDestination)
        sendPorts()
    }

    private func endpoints(count: Int, get: (Int) -> MIDIEndpointRef) -> [String: MIDIEndpointRef] {
        var result: [String: MIDIEndpointRef] = [:]
        for index in 0..<count {
            let endpoint = get(index)
            var uniqueID: Int32 = 0
            guard endpoint != 0, MIDIObjectGetIntegerProperty(endpoint, kMIDIPropertyUniqueID, &uniqueID) == noErr else { continue }
            result[String(uniqueID)] = endpoint
        }
        return result
    }

    private func sendPorts() {
        func describe(_ ports: [String: MIDIEndpointRef]) -> [[String: String]] {
            ports.map { id, endpoint in
                var name: Unmanaged<CFString>?
                MIDIObjectGetStringProperty(endpoint, kMIDIPropertyDisplayName, &name)
                return ["id": id, "name": name?.takeRetainedValue() as String? ?? "MIDI device"]
            }.sorted { ($0["name"] ?? "") < ($1["name"] ?? "") }
        }
        dispatch(["inputs": describe(sources), "outputs": describe(destinations)], to: "ports")
    }

    private func deliverInput(_ source: MIDIEndpointRef, _ bytes: [UInt8]) {
        guard let id = sources.first(where: { $0.value == source })?.key else { return }
        dispatch(["id": id, "bytes": bytes], to: "input")
    }

    private func dispatch(_ payload: [String: Any], to method: String) {
        guard let data = try? JSONSerialization.data(withJSONObject: payload),
              let json = String(data: data, encoding: .utf8) else { return }
        web?.evaluateJavaScript("window.__nativeTrainer?.\(method)(\(json))")
    }

    deinit {
        if input != 0 { MIDIPortDispose(input) }
        if output != 0 { MIDIPortDispose(output) }
        if client != 0 { MIDIClientDispose(client) }
    }
}
