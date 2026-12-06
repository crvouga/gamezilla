import SwiftUI
import Capacitor
import WebKit

public final class ProductBridgeViewController: CAPBridgeViewController {
    private let lobbyCountsHandler = LobbyCountsHandler()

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
        let controller = configuration.userContentController
        controller.addScriptMessageHandler(
            lobbyCountsHandler,
            contentWorld: .page,
            name: "lobbyCounts"
        )
        controller.addUserScript(script)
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

private func recoveredLobbyLiteral() -> String? {
    if let stored = LobbyCountsFile.read().flatMap(lobbyCountsLiteral) {
        return stored
    }
    return websiteLobbyLiteral()
}

private func lobbyLiteral(in data: Data) -> String? {
    let needle = Data("{\"hosted\":".utf8)
    var offset = data.startIndex
    var remaining = 4
    while remaining > 0, offset < data.endIndex {
        remaining -= 1
        guard let found = data.range(of: needle, in: offset..<data.endIndex) else {
            return nil
        }
        guard let end = data[found.lowerBound...].firstIndex(of: UInt8(ascii: "}")) else {
            return nil
        }
        let slice = data[found.lowerBound...end]
        if let text = String(data: Data(slice), encoding: .utf8),
           let literal = lobbyCountsLiteral(text) {
            return literal
        }
        offset = found.upperBound
    }
    return nil
}

private func websiteLobbyLiteral() -> String? {
    guard let library = FileManager.default.urls(
        for: .libraryDirectory,
        in: .userDomainMask
    ).first else { return nil }
    let root = library.appendingPathComponent("WebKit", isDirectory: true)
    guard let found = FileManager.default.enumerator(
        at: root,
        includingPropertiesForKeys: [.fileSizeKey, .isRegularFileKey]
    ) else { return nil }
    let cap = 8_000_000
    while let item = found.nextObject() {
        guard let url = item as? URL else { continue }
        let values = try? url.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey])
        guard values?.isRegularFile == true,
              let size = values?.fileSize,
              size > 0,
              size <= cap,
              let data = try? Data(contentsOf: url, options: [.mappedIfSafe]),
              let literal = lobbyLiteral(in: data) else { continue }
        return literal
    }
    return nil
}

private func lobbyCountsSource() -> String {
    let literal = recoveredLobbyLiteral() ?? ""
    return """
    globalThis.__iosLobbyCounts='\(literal)';\
    globalThis.__iosLobbyPost=function(body){\
    var handlers=globalThis.webkit&&globalThis.webkit.messageHandlers;\
    var poster=handlers&&handlers.lobbyCounts;\
    if(!poster)return Promise.reject(new Error('lobby'));\
    var message=body;\
    try{message=JSON.parse(body);}catch(error){message=body;}\
    return poster.postMessage(message);\
    };\
    \(lobbyPaintSource())
    """
}

private func lobbyPaintSource() -> String {
    """
    (function(){\
    var raw=globalThis.__iosLobbyCounts;\
    if(!raw)return;\
    var counts;\
    try{counts=JSON.parse(raw);}catch(error){return;}\
    if(!counts||typeof counts.hosted!=='number'||typeof counts.live!=='number')return;\
    if(!isFinite(counts.hosted)||!isFinite(counts.live))return;\
    function line(){\
    var hosted=counts.hosted>0?Math.floor(counts.hosted):0;\
    var live=counts.live>0?Math.floor(counts.live):0;\
    if(hosted<=0&&live<=0)return 'No spaces yet';\
    if(hosted===1)return 'Hosting 1 space';\
    if(hosted>1)return 'Hosting '+hosted+' spaces';\
    return null;\
    }\
    function paint(){\
    var root=document.getElementById('root');\
    if(!root||root.dataset.iosLobbyPainted==='1')return;\
    root.dataset.iosLobbyPainted='1';\
    var shell=document.querySelector('[data-startup-shell]');\
    if(shell)shell.remove();\
    var text=line();\
    root.textContent='';\
    var button=document.createElement('button');\
    button.type='button';\
    button.textContent='New space';\
    button.addEventListener('click',function(){\
    button.disabled=true;\
    globalThis.__iosLobbyTapped=true;\
    });\
    root.appendChild(button);\
    if(text){var paragraph=document.createElement('p');paragraph.textContent=text;root.appendChild(paragraph);}\
    }\
    if(document.getElementById('root')){paint();return;}\
    var observer=new MutationObserver(function(){\
    if(!document.getElementById('root'))return;\
    observer.disconnect();\
    paint();\
    });\
    observer.observe(document.documentElement,{childList:true,subtree:true});\
    })();
    """
}

private final class LobbyCountsHandler: NSObject, WKScriptMessageHandlerWithReply {
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        let stored = postedLobbyText(message.body).flatMap(lobbyCountsLiteral)
        if let stored {
            LobbyCountsFile.write(stored)
        }
        DispatchQueue.main.async {
            replyHandler(stored != nil, nil)
        }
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
