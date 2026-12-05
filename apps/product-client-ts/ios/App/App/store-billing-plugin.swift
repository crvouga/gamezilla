import Capacitor
import CryptoKit
import Foundation
import StoreKit
import UIKit

@objc(StoreBillingPlugin)
public final class StoreBillingPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StoreBillingPlugin"
    public let jsName = "StoreBilling"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "loadProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "finishTransaction", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openManagement", returnType: CAPPluginReturnPromise),
    ]

    private func accountTokenUUID(for accountId: String) -> UUID {
        if let parsed = UUID(uuidString: accountId) {
            return parsed
        }
        let digest = Array(SHA256.hash(data: Data(accountId.utf8)))
        var bytes = Array(digest.prefix(16))
        bytes[6] = (bytes[6] & 0x0F) | 0x50
        bytes[8] = (bytes[8] & 0x3F) | 0x80
        return bytes.withUnsafeBytes { raw in
            UUID(uuid: raw.load(as: uuid_t.self))
        }
    }

    @objc func loadProducts(_ call: CAPPluginCall) {
        let productIds = call.getArray("productIds", String.self) ?? []
        Task {
            do {
                let products = try await Product.products(for: productIds)
                let items: [[String: Any]] = products.map { product in
                    [
                        "productId": product.id,
                        "displayPrice": product.displayPrice,
                        "currencyCode": product.priceFormatStyle.currencyCode,
                    ]
                }
                call.resolve(["products": items])
            } catch {
                call.reject("Unable to load StoreKit products: \(error.localizedDescription)")
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let productId = call.getString("productId"),
              let accountId = call.getString("accountId") else {
            call.reject("productId and accountId are required")
            return
        }
        Task {
            do {
                let products = try await Product.products(for: [productId])
                guard let product = products.first else {
                    call.reject("StoreKit product not found: \(productId)")
                    return
                }
                let token = accountTokenUUID(for: accountId)
                let result = try await product.purchase(options: [.appAccountToken(token)])
                switch result {
                case .success(let verification):
                    guard case .verified(let transaction) = verification else {
                        call.reject("StoreKit transaction failed local verification")
                        return
                    }
                    let txId = String(transaction.id)
                    call.resolve([
                        "canceled": false,
                        "provider": "apple",
                        "token": txId,
                        "productId": transaction.productID,
                        "transactionId": txId,
                    ])
                case .userCancelled, .pending:
                    call.resolve(["canceled": true])
                @unknown default:
                    call.resolve(["canceled": true])
                }
            } catch {
                call.reject("StoreKit purchase failed: \(error.localizedDescription)")
            }
        }
    }

    @objc func restore(_ call: CAPPluginCall) {
        Task {
            do {
                try await AppStore.sync()
                var purchases: [[String: Any]] = []
                for await entitlement in Transaction.currentEntitlements {
                    guard case .verified(let transaction) = entitlement else { continue }
                    let txId = String(transaction.id)
                    purchases.append([
                        "provider": "apple",
                        "token": txId,
                        "productId": transaction.productID,
                        "transactionId": txId,
                    ])
                }
                call.resolve(["purchases": purchases])
            } catch {
                call.reject("StoreKit restore failed: \(error.localizedDescription)")
            }
        }
    }

    @objc func finishTransaction(_ call: CAPPluginCall) {
        guard let transactionId = call.getString("transactionId") else {
            call.resolve()
            return
        }
        Task {
            for await verification in Transaction.unfinished {
                if case .verified(let transaction) = verification,
                   String(transaction.id) == transactionId {
                    await transaction.finish()
                }
            }
            call.resolve()
        }
    }

    @objc func openManagement(_ call: CAPPluginCall) {
        Task { @MainActor in
            guard let scene = self.bridge?.viewController?.view.window?.windowScene else {
                call.reject("No active window scene for subscription management")
                return
            }
            do {
                try await AppStore.showManageSubscriptions(in: scene)
                call.resolve()
            } catch {
                call.reject("Unable to open Apple subscription management: \(error.localizedDescription)")
            }
        }
    }
}
