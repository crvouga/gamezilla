import SwiftUI
import Capacitor
import WebKit

public final class ProductBridgeViewController: CAPBridgeViewController {
    private let lobbyCountsHandler = LobbyCountsHandler()
    private var lobbyContentController: WKUserContentController?

    public override func capacitorDidLoad() {
        bridge?.registerPluginInstance(StoreBillingPlugin())
        installLobbyCounts()
    }

    public override func webView(
        with frame: CGRect,
        configuration: WKWebViewConfiguration
    ) -> WKWebView {
        lobbyContentController = configuration.userContentController
        return super.webView(with: frame, configuration: configuration)
    }

    private func installLobbyCounts() {
        guard let controller = lobbyContentController else { return }
        let script = WKUserScript(
            source: lobbyCountsSource(),
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        controller.add(lobbyCountsHandler, name: "lobbyCounts")
        controller.addUserScript(script)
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

private struct LobbyCountsNumbers: Decodable {
    let hosted: Double
    let live: Double
}

private func lobbyDictionary(_ data: Data) -> NSDictionary? {
    guard let object = try? JSONSerialization.jsonObject(with: data) else {
        return nil
    }
    return object as? NSDictionary
}

private func decodedLobbyCounts(_ data: Data) -> LobbyCountsNumbers? {
    try? JSONDecoder().decode(LobbyCountsNumbers.self, from: data)
}

private func wholeLobbyCount(_ value: Double) -> String? {
    guard value.isFinite, value >= 0, value <= 1_000_000,
          value.rounded() == value else { return nil }
    return String(Int(value))
}

private func lobbyCountsLiteral(_ stored: String) -> String? {
    guard stored.count <= LobbyCountsFile.limit,
          let data = stored.data(using: .utf8),
          let dictionary = lobbyDictionary(data),
          dictionary.count == 2,
          let counts = decodedLobbyCounts(data),
          let hosted = wholeLobbyCount(counts.hosted),
          let live = wholeLobbyCount(counts.live) else { return nil }
    return "{\"hosted\":\(hosted),\"live\":\(live)}"
}

private func postedLobbyText(_ body: Any) -> String? {
    if let text = body as? String { return text }
    guard JSONSerialization.isValidJSONObject(body),
          let data = try? JSONSerialization.data(withJSONObject: body),
          let text = String(data: data, encoding: .utf8) else { return nil }
    return text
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
        guard let text = postedLobbyText(message.body),
              let literal = lobbyCountsLiteral(text) else { return }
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
