import Capacitor
import Foundation
import SQLite3

private enum NativeSqliteError: Error, LocalizedError {
    case invalidDatabaseName(String)
    case databaseNotOpen(String)
    case invalidParam(String)
    case sqlite(String)

    var errorDescription: String? {
        switch self {
        case .invalidDatabaseName(let name):
            return "Invalid SQLite database name: \(name)"
        case .databaseNotOpen(let name):
            return "SQLite database is not open: \(name)"
        case .invalidParam(let message):
            return message
        case .sqlite(let message):
            return message
        }
    }
}

private let sqliteTransient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

@objc(NativeSqlitePlugin)
public final class NativeSqlitePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "NativeSqlitePlugin"
    public let jsName = "NativeSqlite"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reset", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "execute", returnType: CAPPluginReturnPromise),
    ]

    private let queue = DispatchQueue(
        label: "app.product.mobile.native-sqlite",
        qos: .userInitiated
    )
    private var databases: [String: OpaquePointer] = [:]

    deinit {
        for handle in databases.values {
            sqlite3_close_v2(handle)
        }
        databases.removeAll()
    }

    private func isValidDatabaseName(_ name: String) -> Bool {
        guard !name.isEmpty, name.count <= 128, !name.contains("..") else {
            return false
        }
        return name.unicodeScalars.allSatisfy { scalar in
            let v = scalar.value
            return (v >= 48 && v <= 57)
                || (v >= 65 && v <= 90)
                || (v >= 97 && v <= 122)
                || v == 45
                || v == 46
                || v == 95
        }
    }

    private func databaseURL(for dbName: String) throws -> URL {
        guard isValidDatabaseName(dbName) else {
            throw NativeSqliteError.invalidDatabaseName(dbName)
        }
        guard let base = FileManager.default.urls(
            for: .applicationSupportDirectory,
            in: .userDomainMask
        ).first else {
            throw NativeSqliteError.sqlite("Application Support directory unavailable")
        }
        let dir = base.appendingPathComponent("sqlite", isDirectory: true)
        try FileManager.default.createDirectory(
            at: dir,
            withIntermediateDirectories: true,
            attributes: nil
        )
        return dir.appendingPathComponent("\(dbName).sqlite3")
    }

    private func sqliteError(_ handle: OpaquePointer?) -> NativeSqliteError {
        if let handle, let msg = sqlite3_errmsg(handle) {
            return .sqlite(String(cString: msg))
        }
        return .sqlite("Unknown SQLite error")
    }

    private func execScript(_ handle: OpaquePointer, sql: String) throws {
        var errMsg: UnsafeMutablePointer<CChar>?
        let rc = sqlite3_exec(handle, sql, nil, nil, &errMsg)
        if rc != SQLITE_OK {
            let message = errMsg.map { String(cString: $0) } ?? "SQLite exec failed (\(rc))"
            if let errMsg {
                sqlite3_free(errMsg)
            }
            throw NativeSqliteError.sqlite(message)
        }
    }

    private func openHandle(for dbName: String) throws -> OpaquePointer {
        if let existing = databases[dbName] {
            return existing
        }
        let url = try databaseURL(for: dbName)
        var handle: OpaquePointer?
        let flags = SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX
        let rc = sqlite3_open_v2(url.path, &handle, flags, nil)
        guard rc == SQLITE_OK, let opened = handle else {
            let err = sqliteError(handle)
            if let handle {
                sqlite3_close_v2(handle)
            }
            throw err
        }
        do {
            try execScript(
                opened,
                sql: "PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -16384;"
            )
        } catch {
            sqlite3_close_v2(opened)
            throw error
        }
        databases[dbName] = opened
        return opened
    }

    private func closeHandle(for dbName: String) {
        guard let handle = databases.removeValue(forKey: dbName) else {
            return
        }
        sqlite3_wal_checkpoint_v2(handle, nil, SQLITE_CHECKPOINT_PASSIVE, nil, nil)
        sqlite3_close_v2(handle)
    }

    private func removeDatabaseFiles(for dbName: String) throws {
        let basePath = try databaseURL(for: dbName).path
        for suffix in ["", "-wal", "-shm"] {
            let candidate = basePath + suffix
            if FileManager.default.fileExists(atPath: candidate) {
                try FileManager.default.removeItem(atPath: candidate)
            }
        }
    }

    private func bindParam(
        _ stmt: OpaquePointer,
        index: Int32,
        item: [String: Any]
    ) throws {
        let kind = item["t"] as? String ?? "n"
        let rc: Int32
        switch kind {
        case "n":
            rc = sqlite3_bind_null(stmt, index)
        case "i":
            guard let num = item["v"] as? NSNumber else {
                throw NativeSqliteError.invalidParam("Expected integer parameter at index \(index)")
            }
            rc = sqlite3_bind_int64(stmt, index, num.int64Value)
        case "d":
            guard let num = item["v"] as? NSNumber else {
                throw NativeSqliteError.invalidParam("Expected float parameter at index \(index)")
            }
            rc = sqlite3_bind_double(stmt, index, num.doubleValue)
        case "s":
            guard let text = item["v"] as? String else {
                throw NativeSqliteError.invalidParam("Expected string parameter at index \(index)")
            }
            let utf8 = Data(text.utf8)
            if utf8.isEmpty {
                rc = sqlite3_bind_text(stmt, index, "", 0, sqliteTransient)
            } else {
                rc = utf8.withUnsafeBytes { raw in
                    sqlite3_bind_text(
                        stmt,
                        index,
                        raw.bindMemory(to: CChar.self).baseAddress,
                        Int32(utf8.count),
                        sqliteTransient
                    )
                }
            }
        case "u":
            guard let b64 = item["v"] as? String,
                  let data = Data(base64Encoded: b64) else {
                throw NativeSqliteError.invalidParam("Expected base64 blob at index \(index)")
            }
            if data.isEmpty {
                rc = sqlite3_bind_zeroblob(stmt, index, 0)
            } else {
                rc = data.withUnsafeBytes { raw in
                    sqlite3_bind_blob(
                        stmt,
                        index,
                        raw.baseAddress,
                        Int32(data.count),
                        sqliteTransient
                    )
                }
            }
        default:
            throw NativeSqliteError.invalidParam("Unsupported parameter type: \(kind)")
        }
        if rc != SQLITE_OK {
            throw NativeSqliteError.sqlite("SQLite bind failed at index \(index) with code \(rc)")
        }
    }

    private func readRow(_ stmt: OpaquePointer) -> [String: Any] {
        let count = sqlite3_column_count(stmt)
        var row: [String: Any] = Dictionary(minimumCapacity: Int(count))
        for i in 0..<count {
            let name = sqlite3_column_name(stmt, i).map { String(cString: $0) } ?? "col_\(i)"
            switch sqlite3_column_type(stmt, i) {
            case SQLITE_NULL:
                row[name] = NSNull()
            case SQLITE_INTEGER:
                row[name] = NSNumber(value: sqlite3_column_int64(stmt, i))
            case SQLITE_FLOAT:
                let val = sqlite3_column_double(stmt, i)
                row[name] = val.isFinite ? NSNumber(value: val) : NSNull()
            case SQLITE_TEXT:
                if let ptr = sqlite3_column_text(stmt, i) {
                    let len = Int(sqlite3_column_bytes(stmt, i))
                    let data = Data(bytes: ptr, count: len)
                    row[name] = String(data: data, encoding: .utf8) ?? String(cString: ptr)
                } else {
                    row[name] = ""
                }
            case SQLITE_BLOB:
                let len = Int(sqlite3_column_bytes(stmt, i))
                if len > 0, let ptr = sqlite3_column_blob(stmt, i) {
                    let data = Data(bytes: ptr, count: len)
                    row[name] = ["__nativeBlob": data.base64EncodedString()]
                } else {
                    row[name] = ["__nativeBlob": ""]
                }
            default:
                row[name] = NSNull()
            }
        }
        return row
    }

    private func runUnparameterizedStatements(
        _ handle: OpaquePointer,
        sql: String
    ) throws -> [String: Any] {
        try sql.withCString { cStr in
            var cursor = cStr
            while cursor.pointee != 0 {
                var stmt: OpaquePointer?
                var tail: UnsafePointer<CChar>?
                let prepRc = sqlite3_prepare_v2(handle, cursor, -1, &stmt, &tail)
                if prepRc != SQLITE_OK {
                    if let stmt {
                        sqlite3_finalize(stmt)
                    }
                    throw sqliteError(handle)
                }
                if let compiled = stmt {
                    defer { sqlite3_finalize(compiled) }
                    while true {
                        let stepRc = sqlite3_step(compiled)
                        if stepRc == SQLITE_ROW {
                            continue
                        }
                        if stepRc == SQLITE_DONE {
                            break
                        }
                        throw sqliteError(handle)
                    }
                }
                guard let next = tail, next != cursor else {
                    break
                }
                cursor = next
            }
        }
        return [
            "changes": Int(sqlite3_changes(handle)),
            "lastInsertRowid": NSNumber(value: sqlite3_last_insert_rowid(handle)),
        ]
    }

    private func executeStatement(
        _ handle: OpaquePointer,
        sql: String,
        params: [[String: Any]],
        isQuery: Bool
    ) throws -> [String: Any] {
        if !isQuery && params.isEmpty {
            return try runUnparameterizedStatements(handle, sql: sql)
        }
        var stmt: OpaquePointer?
        let prepRc = sqlite3_prepare_v2(handle, sql, -1, &stmt, nil)
        guard prepRc == SQLITE_OK, let compiled = stmt else {
            if let stmt {
                sqlite3_finalize(stmt)
            }
            throw sqliteError(handle)
        }
        defer { sqlite3_finalize(compiled) }
        for (offset, item) in params.enumerated() {
            try bindParam(compiled, index: Int32(offset + 1), item: item)
        }
        if isQuery {
            var rows: [[String: Any]] = []
            while true {
                let stepRc = sqlite3_step(compiled)
                if stepRc == SQLITE_ROW {
                    rows.append(readRow(compiled))
                } else if stepRc == SQLITE_DONE {
                    break
                } else {
                    throw sqliteError(handle)
                }
            }
            return ["rows": rows]
        }
        while true {
            let stepRc = sqlite3_step(compiled)
            if stepRc == SQLITE_ROW {
                continue
            }
            if stepRc == SQLITE_DONE {
                break
            }
            throw sqliteError(handle)
        }
        return [
            "changes": Int(sqlite3_changes(handle)),
            "lastInsertRowid": NSNumber(value: sqlite3_last_insert_rowid(handle)),
        ]
    }

    @objc func open(_ call: CAPPluginCall) {
        guard let dbName = call.getString("dbName") else {
            call.reject("dbName is required")
            return
        }
        queue.async {
            do {
                _ = try self.openHandle(for: dbName)
                call.resolve(["ok": true])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    @objc func close(_ call: CAPPluginCall) {
        guard let dbName = call.getString("dbName") else {
            call.reject("dbName is required")
            return
        }
        queue.async {
            self.closeHandle(for: dbName)
            call.resolve(["ok": true])
        }
    }

    @objc func reset(_ call: CAPPluginCall) {
        guard let dbName = call.getString("dbName") else {
            call.reject("dbName is required")
            return
        }
        queue.async {
            do {
                self.closeHandle(for: dbName)
                try self.removeDatabaseFiles(for: dbName)
                _ = try self.openHandle(for: dbName)
                call.resolve(["ok": true])
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }

    private func decodeParams(_ json: String?) throws -> [[String: Any]] {
        guard let json, !json.isEmpty else {
            return []
        }
        let data = Data(json.utf8)
        let parsed = try JSONSerialization.jsonObject(with: data, options: [])
        guard let list = parsed as? [Any] else {
            throw NativeSqliteError.invalidParam("SQL parameters must be a JSON array")
        }
        var params: [[String: Any]] = []
        params.reserveCapacity(list.count)
        for entry in list {
            guard let dict = entry as? [String: Any] else {
                throw NativeSqliteError.invalidParam("Invalid SQL parameter object")
            }
            params.append(dict)
        }
        return params
    }

    @objc func execute(_ call: CAPPluginCall) {
        guard let dbName = call.getString("dbName"),
              let sql = call.getString("sql") else {
            call.reject("dbName and sql are required")
            return
        }
        let isQuery = call.getString("mode") == "query"
        let paramsJson = call.getString("paramsJson")
        queue.async {
            do {
                let params = try self.decodeParams(paramsJson)
                guard let handle = self.databases[dbName] else {
                    throw NativeSqliteError.databaseNotOpen(dbName)
                }
                let result = try self.executeStatement(
                    handle,
                    sql: sql,
                    params: params,
                    isQuery: isQuery
                )
                call.resolve(result)
            } catch {
                call.reject(error.localizedDescription)
            }
        }
    }
}
