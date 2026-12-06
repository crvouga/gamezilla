import SwiftUI
import Capacitor
import WebKit

public final class ProductBridgeViewController: CAPBridgeViewController {
    public override func capacitorDidLoad() {
        bridge?.registerPluginInstance(StoreBillingPlugin())
    }

    public override func webView(
        with frame: CGRect,
        configuration: WKWebViewConfiguration
    ) -> WKWebView {
        let script = WKUserScript(
            source: lobbyCountsSource(),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        configuration.userContentController.addUserScript(script)
        configuration.userContentController.add(
            LobbyCountsHandler(),
            name: "lobbyCounts"
        )
        return super.webView(with: frame, configuration: configuration)
    }
}

private enum LobbyCountsFile {
    static let limit = 80

    static func url() -> URL? {
        FileManager.default
            .urls(for: .libraryDirectory, in: .userDomainMask)
            .first?
            .appendingPathComponent("lobby-counts.txt")
    }

    static func read() -> String? {
        guard let file = url() else { return nil }
        let size = try? file.resourceValues(forKeys: [.fileSizeKey]).fileSize
        guard let size, size > 0, size <= limit else { return nil }
        return try? String(contentsOf: file, encoding: .utf8)
    }

    static func write(_ stored: String) {
        guard stored.count <= limit, let file = url() else { return }
        try? stored.write(to: file, atomically: true, encoding: .utf8)
    }
}

private func lobbyCountsLiteral(_ stored: String) -> String? {
    guard stored.count <= LobbyCountsFile.limit,
          let data = stored.data(using: .utf8),
          let object = try? JSONSerialization.jsonObject(with: data) as? [String: NSNumber],
          object.count == 2,
          let hosted = object["hosted"],
          let live = object["live"],
          hosted.doubleValue.isFinite,
          live.doubleValue.isFinite else { return nil }
    return "{\"hosted\":\(hosted.stringValue),\"live\":\(live.stringValue)}"
}

private func lobbyCountsSource() -> String {
    let literal = LobbyCountsFile.read().flatMap(lobbyCountsLiteral) ?? ""
    return """
    globalThis.__iosLobbyCounts='\(literal)';\
    globalThis.__iosLobbyPost=function(body){\
    var handlers=globalThis.webkit&&globalThis.webkit.messageHandlers;\
    var poster=handlers&&handlers.lobbyCounts;\
    if(poster)poster.postMessage(body);\
    };
    """
}

private final class LobbyCountsHandler: NSObject, WKScriptMessageHandler {
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard let body = message.body as? String,
              let literal = lobbyCountsLiteral(body) else { return }
        LobbyCountsFile.write(literal)
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        let controller = ProductBridgeViewController()
        controller.loadViewIfNeeded()
        controller.webView?.allowsBackForwardNavigationGestures = true
        return controller
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
