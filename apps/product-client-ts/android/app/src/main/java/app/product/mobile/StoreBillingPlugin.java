package app.product.mobile;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.annotation.NonNull;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;

@CapacitorPlugin(name = "StoreBilling")
public class StoreBillingPlugin extends Plugin implements PurchasesUpdatedListener {
    private BillingClient billingClient;
    private PluginCall pendingPurchaseCall;
    private String pendingProductId;

    private synchronized void withReadyClient(Runnable onReady, PluginCall errorCall) {
        if (billingClient == null) {
            billingClient = BillingClient.newBuilder(getContext())
                .setListener(this)
                .enablePendingPurchases(
                    PendingPurchasesParams.newBuilder().enableOneTimeProducts().build()
                )
                .build();
        }
        if (billingClient.isReady()) {
            onReady.run();
            return;
        }
        billingClient.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(@NonNull BillingResult result) {
                if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) {
                    onReady.run();
                } else {
                    errorCall.reject("Google Play Billing unavailable: " + result.getDebugMessage());
                }
            }

            @Override
            public void onBillingServiceDisconnected() {}
        });
    }

    @PluginMethod
    public void loadProducts(PluginCall call) {
        JSArray ids = call.getArray("productIds");
        if (ids == null || ids.length() == 0) {
            JSObject empty = new JSObject();
            empty.put("products", new JSArray());
            call.resolve(empty);
            return;
        }
        List<QueryProductDetailsParams.Product> products = new ArrayList<>();
        for (int i = 0; i < ids.length(); i++) {
            try {
                products.add(
                    QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(ids.getString(i))
                        .setProductType(BillingClient.ProductType.SUBS)
                        .build()
                );
            } catch (JSONException ignored) {}
        }
        QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
            .setProductList(products)
            .build();
        withReadyClient(() -> billingClient.queryProductDetailsAsync(params, (result, list) -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                call.reject("Unable to query Play products: " + result.getDebugMessage());
                return;
            }
            JSArray out = new JSArray();
            for (ProductDetails details : list) {
                List<ProductDetails.SubscriptionOfferDetails> offers = details.getSubscriptionOfferDetails();
                if (offers == null || offers.isEmpty()) continue;
                List<ProductDetails.PricingPhase> phases = offers.get(0).getPricingPhases().getPricingPhaseList();
                if (phases.isEmpty()) continue;
                ProductDetails.PricingPhase phase = phases.get(phases.size() - 1);
                JSObject item = new JSObject();
                item.put("productId", details.getProductId());
                item.put("displayPrice", phase.getFormattedPrice());
                item.put("currencyCode", phase.getPriceCurrencyCode());
                out.put(item);
            }
            JSObject payload = new JSObject();
            payload.put("products", out);
            call.resolve(payload);
        }), call);
    }

    @PluginMethod
    public void purchase(PluginCall call) {
        String productId = call.getString("productId");
        String accountId = call.getString("accountId");
        if (productId == null || accountId == null) {
            call.reject("productId and accountId are required");
            return;
        }
        if (pendingPurchaseCall != null) {
            call.reject("A Play Billing purchase is already in progress");
            return;
        }
        List<QueryProductDetailsParams.Product> list = new ArrayList<>();
        list.add(
            QueryProductDetailsParams.Product.newBuilder()
                .setProductId(productId)
                .setProductType(BillingClient.ProductType.SUBS)
                .build()
        );
        QueryProductDetailsParams query = QueryProductDetailsParams.newBuilder()
            .setProductList(list)
            .build();
        withReadyClient(() -> billingClient.queryProductDetailsAsync(query, (result, detailsList) -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK || detailsList.isEmpty()) {
                call.reject("Play subscription product not found: " + productId);
                return;
            }
            ProductDetails details = detailsList.get(0);
            List<ProductDetails.SubscriptionOfferDetails> offers = details.getSubscriptionOfferDetails();
            if (offers == null || offers.isEmpty()) {
                call.reject("Play subscription offer unavailable: " + productId);
                return;
            }
            BillingFlowParams.ProductDetailsParams productParams = BillingFlowParams.ProductDetailsParams.newBuilder()
                .setProductDetails(details)
                .setOfferToken(offers.get(0).getOfferToken())
                .build();
            List<BillingFlowParams.ProductDetailsParams> paramsList = new ArrayList<>();
            paramsList.add(productParams);
            BillingFlowParams flowParams = BillingFlowParams.newBuilder()
                .setProductDetailsParamsList(paramsList)
                .setObfuscatedAccountId(accountId)
                .build();
            Activity activity = getActivity();
            if (activity == null) {
                call.reject("Activity unavailable for Play Billing flow");
                return;
            }
            pendingPurchaseCall = call;
            pendingProductId = productId;
            activity.runOnUiThread(() -> {
                BillingResult launch = billingClient.launchBillingFlow(activity, flowParams);
                if (launch.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                    PluginCall active = pendingPurchaseCall;
                    pendingPurchaseCall = null;
                    pendingProductId = null;
                    if (active != null) {
                        active.reject("Unable to launch Play Billing flow: " + launch.getDebugMessage());
                    }
                }
            });
        }), call);
    }

    @Override
    public void onPurchasesUpdated(@NonNull BillingResult result, List<Purchase> purchases) {
        PluginCall call = pendingPurchaseCall;
        String fallbackProduct = pendingProductId;
        pendingPurchaseCall = null;
        pendingProductId = null;
        if (call == null) return;
        int code = result.getResponseCode();
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            JSObject canceled = new JSObject();
            canceled.put("canceled", true);
            call.resolve(canceled);
            return;
        }
        if (code != BillingClient.BillingResponseCode.OK || purchases == null || purchases.isEmpty()) {
            call.reject("Google Play purchase failed: " + result.getDebugMessage());
            return;
        }
        Purchase purchase = purchases.get(0);
        if (purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED) {
            JSObject pending = new JSObject();
            pending.put("canceled", true);
            call.resolve(pending);
            return;
        }
        String productId = purchase.getProducts().isEmpty() ? fallbackProduct : purchase.getProducts().get(0);
        JSObject payload = new JSObject();
        payload.put("canceled", false);
        payload.put("provider", "google");
        payload.put("token", purchase.getPurchaseToken());
        payload.put("productId", productId);
        if (purchase.getOrderId() != null) {
            payload.put("transactionId", purchase.getOrderId());
        }
        call.resolve(payload);
    }

    @PluginMethod
    public void restore(PluginCall call) {
        QueryPurchasesParams params = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.SUBS)
            .build();
        withReadyClient(() -> billingClient.queryPurchasesAsync(params, (result, purchases) -> {
            if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                call.reject("Unable to query Play purchases: " + result.getDebugMessage());
                return;
            }
            JSArray out = new JSArray();
            for (Purchase purchase : purchases) {
                if (purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED) continue;
                String productId = purchase.getProducts().isEmpty() ? "" : purchase.getProducts().get(0);
                JSObject item = new JSObject();
                item.put("provider", "google");
                item.put("token", purchase.getPurchaseToken());
                item.put("productId", productId);
                if (purchase.getOrderId() != null) {
                    item.put("transactionId", purchase.getOrderId());
                }
                out.put(item);
            }
            JSObject payload = new JSObject();
            payload.put("purchases", out);
            call.resolve(payload);
        }), call);
    }

    @PluginMethod
    public void finishTransaction(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void openManagement(PluginCall call) {
        String pkg = getContext().getPackageName();
        Intent intent = new Intent(
            Intent.ACTION_VIEW,
            Uri.parse("https://play.google.com/store/account/subscriptions?package=" + Uri.encode(pkg))
        );
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }
}
