import SwiftUI
import Capacitor
import WebKit
import SQLite3

public final class ProductBridgeViewController: CAPBridgeViewController {
    private let lobbyCountsHandler = LobbyCountsHandler()
    private let lobbyStoreHandler = LobbyStoreHandler()

    public override func capacitorDidLoad() {
        bridge?.registerPluginInstance(StoreBillingPlugin())
        bridge?.registerPluginInstance(LobbyCountsPlugin())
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
        controller.add(lobbyStoreHandler, name: "lobbyStore")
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
    static let defaultsKey = "lobby-counts"

    static func url() -> URL? {
        FileManager.default
            .urls(for: .libraryDirectory, in: .userDomainMask)
            .first?
            .appendingPathComponent("lobby-counts.txt")
    }

    static func read() -> String? {
        if let stored = textFile(), let literal = lobbyCountsLiteral(stored) {
            return literal
        }
        guard let saved = UserDefaults.standard.string(forKey: defaultsKey) else {
            return nil
        }
        return lobbyCountsLiteral(saved)
    }

    static func write(_ stored: String) {
        guard let literal = lobbyCountsLiteral(stored) else { return }
        UserDefaults.standard.set(literal, forKey: defaultsKey)
        guard let file = url() else { return }
        try? literal.write(to: file, atomically: true, encoding: .utf8)
    }

    private static func textFile() -> String? {
        guard let file = url(),
              let data = try? Data(contentsOf: file),
              data.count > 0,
              data.count <= limit,
              let text = String(data: data, encoding: .utf8) else { return nil }
        return text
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

private func storedLobbyBody(_ body: Any) -> String? {
    postedLobbyText(body).flatMap(lobbyCountsLiteral)
}

private func recoveredLobbyLiteral() -> String? {
    if let stored = LobbyCountsFile.read().flatMap(lobbyCountsLiteral) {
        return stored
    }
    guard let recovered = websiteLobbyLiteral() else { return nil }
    LobbyCountsFile.write(recovered)
    return recovered
}

private func utf16Le(_ text: String) -> Data {
    var encoded = Data(capacity: text.utf8.count * 2)
    for byte in text.utf8 {
        encoded.append(byte)
        encoded.append(0)
    }
    return encoded
}

private func lobbyText(_ data: Data, _ width: Int) -> String? {
    if width == 1 { return String(data: data, encoding: .utf8) }
    return String(data: data, encoding: .utf16LittleEndian)
}

private func lobbyClosed(_ data: Data, _ index: Data.Index, _ width: Int) -> Bool {
    if width == 1 { return data[index] == UInt8(ascii: "}") }
    let next = data.index(after: index)
    return next < data.endIndex
        && data[index] == UInt8(ascii: "}")
        && data[next] == 0
}

private func lobbyJsonSlice(
    in data: Data,
    from start: Data.Index,
    width: Int
) -> Data? {
    var cursor = start
    var units = 0
    while units < LobbyCountsFile.limit, cursor < data.endIndex {
        guard let next = data.index(
            cursor,
            offsetBy: width,
            limitedBy: data.endIndex
        ), data.distance(from: cursor, to: next) == width else { return nil }
        units += 1
        let closed = lobbyClosed(data, cursor, width)
        cursor = next
        if closed { return Data(data[start..<cursor]) }
    }
    return nil
}

private func encodedLobbyLiteral(
    in data: Data,
    needle: Data,
    width: Int
) -> String? {
    var offset = data.startIndex
    while offset < data.endIndex {
        guard let found = data.range(of: needle, in: offset..<data.endIndex) else {
            return nil
        }
        guard let slice = lobbyJsonSlice(in: data, from: found.lowerBound, width: width),
              let text = lobbyText(slice, width),
              let literal = lobbyCountsLiteral(text) else {
            offset = found.upperBound
            continue
        }
        return literal
    }
    return nil
}

private func lobbyLiteral(in data: Data) -> String? {
    if let literal = encodedLobbyLiteral(
        in: data,
        needle: utf16Le("{\"hosted\":"),
        width: 2
    ) {
        return literal
    }
    return encodedLobbyLiteral(
        in: data,
        needle: Data("{\"hosted\":".utf8),
        width: 1
    )
}

private let lobbyCountsKey = "lobby-counts"
private let lobbyCountsWindow = 4096

private func lobbySpan(in data: Data, around index: Data.Index) -> Range<Data.Index> {
    let start = data.index(
        index,
        offsetBy: -lobbyCountsWindow,
        limitedBy: data.startIndex
    ) ?? data.startIndex
    let end = data.index(
        index,
        offsetBy: lobbyCountsWindow,
        limitedBy: data.endIndex
    ) ?? data.endIndex
    return start..<end
}

private func lobbyKeyLiteral(in data: Data, key: Data) -> String? {
    var offset = data.startIndex
    while offset < data.endIndex {
        guard let found = data.range(of: key, in: offset..<data.endIndex) else {
            return nil
        }
        let span = lobbySpan(in: data, around: found.lowerBound)
        if let literal = lobbyLiteral(in: Data(data[span])) { return literal }
        offset = found.upperBound
    }
    return nil
}

private func storedLobbyLiteral(in data: Data) -> String? {
    let utf8 = lobbyKeyLiteral(in: data, key: Data(lobbyCountsKey.utf8))
    if let utf8 { return utf8 }
    let wide = lobbyKeyLiteral(in: data, key: utf16Le(lobbyCountsKey))
    if let wide { return wide }
    return lobbyLiteral(in: data)
}

private func isLobbyStorageFile(_ url: URL) -> Bool {
    let name = url.lastPathComponent
    if name.hasSuffix("-shm") { return false }
    if name == "localstorage.sqlite3" || name == "localstorage.sqlite3-wal" {
        return true
    }
    return name.contains(".localstorage")
}

private func skipsLobbyDirectory(_ name: String) -> Bool {
    switch name {
    case "Cache", "GPUCache", "IndexedDB", "ServiceWorkers", "WebSQL", "MediaKeys":
        return true
    default:
        return false
    }
}

private let lobbyFullRead = 32_000_000
private let lobbyEdgeRead = 8_000_000
private let lobbyEdgeOverlap = 8192

private func storageFileSize(_ url: URL) -> Int? {
    let values = try? url.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey])
    guard values?.isRegularFile == true, let size = values?.fileSize, size > 0 else {
        return nil
    }
    return size
}

private func storageSlice(_ url: URL, offset: Int, count: Int) -> Data? {
    guard count > 0, let handle = try? FileHandle(forReadingFrom: url) else {
        return nil
    }
    defer { try? handle.close() }
    do {
        try handle.seek(toOffset: UInt64(offset))
        return try handle.read(upToCount: count)
    } catch {
        return nil
    }
}

private func literalFromStorageFile(_ url: URL) -> String? {
    guard let size = storageFileSize(url) else { return nil }
    if size <= lobbyFullRead {
        guard let data = try? Data(contentsOf: url, options: [.mappedIfSafe]) else {
            return nil
        }
        return storedLobbyLiteral(in: data)
    }
    let edge = lobbyEdgeRead + lobbyEdgeOverlap
    if let head = storageSlice(url, offset: 0, count: edge),
       let literal = storedLobbyLiteral(in: head) {
        return literal
    }
    let tailStart = max(size - edge, 0)
    guard let tail = storageSlice(url, offset: tailStart, count: edge) else {
        return nil
    }
    return storedLobbyLiteral(in: tail)
}

private var lobbyBlockReason = "no-database"

private func noteLobbyBlock(_ reason: String) {
    lobbyBlockReason = reason
}

private func emptyLobbyLiteral() -> String? {
    lobbyCountsLiteral("{\"hosted\":0,\"live\":0}")
}

private func lobbyFileLiteral(at root: URL) -> String? {
    guard let found = FileManager.default.enumerator(
        at: root,
        includingPropertiesForKeys: nil,
        options: [.skipsPackageDescendants]
    ) else {
        noteLobbyBlock("unlisted")
        return nil
    }
    var sawStorage = false
    var sawEmpty = false
    var blocked = false
    while let item = found.nextObject() {
        guard let url = item as? URL else { continue }
        if skipsLobbyDirectory(url.lastPathComponent) {
            found.skipDescendants()
            continue
        }
        guard isLobbyStorageFile(url) else { continue }
        sawStorage = true
        if url.lastPathComponent.hasSuffix("-wal") {
            if lobbyBlockReason == "no-database" { noteLobbyBlock("wal") }
            continue
        }
        if url.lastPathComponent == "localstorage.sqlite3" {
            switch readLobbyDatabase(url) {
            case .literal(let literal):
                return literal
            case .snapshot:
                blocked = true
            case .empty:
                sawEmpty = true
            case .failed:
                if let literal = literalFromStorageFile(url) { return literal }
                blocked = true
            }
            continue
        }
        if let literal = literalFromStorageFile(url) { return literal }
        if lobbyBlockReason == "no-database" || lobbyBlockReason == "wal" {
            noteLobbyBlock("legacy")
        }
    }
    if !sawStorage && !blocked { return emptyLobbyLiteral() }
    guard sawEmpty, !blocked else { return nil }
    return emptyLobbyLiteral()
}

private enum LobbyDatabaseRead {
    case literal(String)
    case snapshot
    case empty
    case failed
}

private enum LobbyQuery {
    case rows(OpaquePointer)
    case failed
}

private func openLobbyDatabase(_ url: URL, _ flags: Int32) -> OpaquePointer? {
    var db: OpaquePointer?
    let opened = url.path.withCString { path in
        sqlite3_open_v2(path, &db, flags, nil)
    }
    guard opened == SQLITE_OK, let db else {
        sqlite3_close(db)
        return nil
    }
    sqlite3_busy_timeout(db, 200)
    return db
}

private func readLobbyDatabase(_ url: URL) -> LobbyDatabaseRead {
    let writing = SQLITE_OPEN_READWRITE | SQLITE_OPEN_FULLMUTEX
    if let db = openLobbyDatabase(url, writing) {
        defer { sqlite3_close(db) }
        guard enableQueryOnly(db) else {
            noteLobbyBlock("query-only")
            return .failed
        }
        return classifyLobbyDatabase(db)
    }
    let reading = SQLITE_OPEN_READONLY | SQLITE_OPEN_FULLMUTEX
    guard let db = openLobbyDatabase(url, reading) else {
        noteLobbyBlock("open-failed")
        return .failed
    }
    defer { sqlite3_close(db) }
    switch classifyLobbyDatabase(db) {
    case .literal(let literal):
        return .literal(literal)
    case .snapshot:
        return .snapshot
    case .empty, .failed:
        noteLobbyBlock("readonly")
        return .failed
    }
}

private func enableQueryOnly(_ db: OpaquePointer) -> Bool {
    switch lobbyQuery(db, "PRAGMA query_only = ON") {
    case .failed:
        return false
    case .rows(let statement):
        defer { sqlite3_finalize(statement) }
        let stepped = sqlite3_step(statement)
        guard stepped == SQLITE_ROW || stepped == SQLITE_DONE else {
            return false
        }
    }
    return queryOnlyEnabled(db)
}

private func queryOnlyEnabled(_ db: OpaquePointer) -> Bool {
    switch lobbyQuery(db, "PRAGMA query_only") {
    case .failed:
        return false
    case .rows(let statement):
        defer { sqlite3_finalize(statement) }
        guard sqlite3_step(statement) == SQLITE_ROW else { return false }
        return sqlite3_column_int(statement, 0) != 0
    }
}

private func classifyLobbyDatabase(_ db: OpaquePointer) -> LobbyDatabaseRead {
    let values = "SELECT value FROM ItemTable WHERE instr(key, 'lobby-counts') > 0 LIMIT 8"
    switch lobbyQuery(db, values) {
    case .failed:
        noteLobbyBlock("query-failed")
        return .failed
    case .rows(let statement):
        defer { sqlite3_finalize(statement) }
        while sqlite3_step(statement) == SQLITE_ROW {
            if let literal = lobbyColumnLiteral(statement) { return .literal(literal) }
        }
    }
    switch lobbySnapshots(db) {
    case .none, .empty:
        return .empty
    case .blocked:
        noteLobbyBlock("snapshot")
        return .snapshot
    }
}

private enum SnapshotRead {
    case none
    case empty
    case blocked
}

private func lobbySnapshots(_ db: OpaquePointer) -> SnapshotRead {
    let sql = "SELECT value FROM ItemTable WHERE key LIKE 'sqlite-snapshot:%' LIMIT 8"
    switch lobbyQuery(db, sql) {
    case .failed:
        return .blocked
    case .rows(let statement):
        defer { sqlite3_finalize(statement) }
        var found = false
        while sqlite3_step(statement) == SQLITE_ROW {
            found = true
            if !snapshotValueEmpty(statement) { return .blocked }
        }
        return found ? .empty : .none
    }
}

private func snapshotValueEmpty(_ statement: OpaquePointer) -> Bool {
    guard let bytes = snapshotDatabaseBytes(statement) else { return false }
    return spacesTableEmpty(bytes)
}

private func snapshotDatabaseBytes(_ statement: OpaquePointer) -> Data? {
    let count = Int(sqlite3_column_bytes(statement, 0))
    guard count > 0, count <= 8_000_000,
          let raw = sqlite3_column_blob(statement, 0) else { return nil }
    let data = Data(bytes: raw, count: count)
    let text = lobbyText(data, 2) ?? lobbyText(data, 1)
    guard let text else { return nil }
    return Data(base64Encoded: text.trimmingCharacters(in: .whitespacesAndNewlines))
}

private func spacesTableEmpty(_ bytes: Data) -> Bool {
    var mem: OpaquePointer?
    let flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_FULLMUTEX
    let opened = ":memory:".withCString { path in
        sqlite3_open_v2(path, &mem, flags, nil)
    }
    guard opened == SQLITE_OK, let mem else {
        sqlite3_close(mem)
        return false
    }
    let buffer = UnsafeMutablePointer<UInt8>.allocate(capacity: bytes.count)
    bytes.copyBytes(to: buffer, count: bytes.count)
    defer { buffer.deallocate() }
    defer { sqlite3_close(mem) }
    guard attachSnapshot(mem, buffer, bytes.count) else { return false }
    guard let count = spacesRowCount(mem) else { return false }
    return count == 0
}

private func attachSnapshot(
    _ db: OpaquePointer,
    _ buffer: UnsafeMutablePointer<UInt8>,
    _ count: Int
) -> Bool {
    let attached = "main".withCString { schema in
        sqlite3_deserialize(
            db,
            schema,
            buffer,
            sqlite3_int64(count),
            sqlite3_int64(count),
            UInt32(4)
        )
    }
    return attached == SQLITE_OK
}

private func spacesRowCount(_ db: OpaquePointer) -> Int? {
    switch lobbyQuery(db, "SELECT count(*) FROM spaces") {
    case .failed:
        return nil
    case .rows(let statement):
        defer { sqlite3_finalize(statement) }
        guard sqlite3_step(statement) == SQLITE_ROW else { return nil }
        return Int(sqlite3_column_int(statement, 0))
    }
}

private func lobbyQuery(_ db: OpaquePointer, _ sql: String) -> LobbyQuery {
    var statement: OpaquePointer?
    let prepared = sql.withCString { query in
        sqlite3_prepare_v2(db, query, -1, &statement, nil)
    }
    guard prepared == SQLITE_OK, let statement else {
        sqlite3_finalize(statement)
        return .failed
    }
    return .rows(statement)
}

private func lobbyColumnLiteral(_ statement: OpaquePointer) -> String? {
    let count = Int(sqlite3_column_bytes(statement, 0))
    guard count > 0, count <= 8192, let bytes = sqlite3_column_blob(statement, 0) else {
        return nil
    }
    let data = Data(bytes: bytes, count: count)
    if let text = lobbyText(data, 2), let literal = lobbyCountsLiteral(text) {
        return literal
    }
    if let text = lobbyText(data, 1), let literal = lobbyCountsLiteral(text) {
        return literal
    }
    return storedLobbyLiteral(in: data)
}

private func websiteLobbyLiteral() -> String? {
    noteLobbyBlock("no-database")
    guard let library = FileManager.default.urls(
        for: .libraryDirectory,
        in: .userDomainMask
    ).first else {
        noteLobbyBlock("no-library")
        return nil
    }
    let root = library.appendingPathComponent("WebKit", isDirectory: true)
    var isDirectory: ObjCBool = false
    if !FileManager.default.fileExists(atPath: root.path, isDirectory: &isDirectory) {
        return emptyLobbyLiteral()
    }
    return lobbyFileLiteral(at: root)
}

private func lobbyCountsSource() -> String {
    let literal = recoveredLobbyLiteral() ?? ""
    let reason = lobbyBlockReason
    return """
    globalThis.__iosLobbyCounts='\(literal)';\
    globalThis.__iosLobbyPost=function(body){\
    var cap=globalThis.Capacitor;\
    var plugins=cap&&cap.Plugins;\
    var lobby=plugins&&plugins.LobbyCounts;\
    if(lobby&&lobby.store){try{var saved=lobby.store({body:body});if(saved&&saved.then)return saved.then(function(){return true;},function(){return false;});}catch(error){}}\
    var handlers=globalThis.webkit&&globalThis.webkit.messageHandlers;\
    var store=handlers&&handlers.lobbyStore;\
    if(store)store.postMessage(body);\
    var poster=handlers&&handlers.lobbyCounts;\
    if(poster){try{var pending=poster.postMessage(body);if(pending&&pending.then)return pending.then(function(){return true;},function(){return false;});}catch(error){}}\
    if(store)return Promise.resolve(true);\
    return Promise.reject(new Error('lobby'));\
    };\
    \(lobbyPaintSource(reason))
    """
}

private func lobbyPaintSource(_ reason: String) -> String {
    """
    (function(){\
    var raw=globalThis.__iosLobbyCounts;\
    if(!raw){\
    var reason='\(reason)';\
    function mark(){\
    var parent=document.documentElement;\
    if(!parent||document.getElementById('ios-lobby-reason'))return;\
    var note=document.createElement('p');\
    note.id='ios-lobby-reason';\
    note.textContent=reason;\
    note.style.position='absolute';\
    note.style.left='-9999px';\
    parent.appendChild(note);\
    }\
    if(document.documentElement)mark();\
    else document.addEventListener('DOMContentLoaded',mark);\
    return;\
    }\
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

@objc(LobbyCountsPlugin)
public final class LobbyCountsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LobbyCountsPlugin"
    public let jsName = "LobbyCounts"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "store", returnType: CAPPluginReturnPromise),
    ]

    @objc func store(_ call: CAPPluginCall) {
        let body = call.getString("body") ?? ""
        if let literal = lobbyCountsLiteral(body) {
            LobbyCountsFile.write(literal)
        }
        call.resolve()
    }
}

@objc(LobbyStoreHandler)
final class LobbyStoreHandler: NSObject, WKScriptMessageHandler {
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) {
        guard let stored = storedLobbyBody(message.body) else { return }
        LobbyCountsFile.write(stored)
    }
}

@objc(LobbyCountsHandler)
final class LobbyCountsHandler: NSObject, WKScriptMessageHandlerWithReply {
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        let stored = storedLobbyBody(message.body)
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
