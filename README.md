# Festive Shipping Customization

A Shopify extension-only app containing a **Delivery Customization Function** (`festive-shipping-rule`) that dynamically hides **Express** shipping options at checkout when a merchant-controlled **Store Settings** metaobject flag (`festive_day_active`) is enabled, and restores them when disabled—without requiring any code changes or redeployment.

---

## Business Requirements

- **Festive Flag ON (`festive_day_active = true`)**: Hide all Express shipping options (case-insensitive match on title or code, e.g., `Express`, `Express Shipping`, `Express Delivery`) across all cart delivery groups while preserving non-Express options (e.g., `Standard`, `Economy`).
- **Festive Flag OFF (`festive_day_active = false`)**: Return empty operations so all shipping options remain visible.
- **Fail-Safe Behavior**: If the metaobject or boolean field is missing, `null`, or invalid, safely return empty operations without interrupting checkout.
- **No Code Changes / Redeployment**: Merchants toggle `festive_day_active` directly in Shopify Admin (`Content > Metaobjects > Store Settings > default`).

---

## Implementation Approach

- **Direct App-Owned Metaobject Access**: Function API `2026-07` supports `shop.metaobject(handle: { type: "$app:store_settings", handle: "default" })` directly in the Function's GraphQL input query. No metafield mirroring, webhooks, backend server, or Shopify Flow automation is needed.
- **Declarative Configuration**: The app-owned metaobject definition (`store_settings`) and access scopes (`write_delivery_customizations,read_metaobjects,write_metaobjects`) are declared in `shopify.app.toml`.
- **Supported Hide Operation**: Uses `Operation.deliveryOptionHide` (`deliveryOptionHandle`) rather than the deprecated `hide` field.

---

## Architecture and Data Flow

```text
Merchant (Shopify Admin)
  └─ Updates Metaobject: $app:store_settings (handle: "default")
       └─ field: festive_day_active (boolean)

Checkout (Cart Delivery Options Transform)
  └─ Shopify invokes Function: cart.delivery-options.transform.run
       ├─ GraphQL Input Query reads:
       │    ├─ shop.metaobject(handle: { type: "$app:store_settings", handle: "default" })
       │    └─ cart.deliveryGroups[].deliveryOptions[].{ handle, title, code }
       └─ JS Logic (src/cart_delivery_options_transform_run.js):
            ├─ If festiveDayActive !== true -> { operations: [] }
            └─ If festiveDayActive === true -> hide every option whose title or code
               matches /(?:^|[^a-z0-9])express(?:[^a-z0-9]|$)/i
```

---

## API Versions and Function Target

- **App Webhooks API Version**: `2027-01` (`shopify.app.toml`)
- **Function API Version**: `2026-07` (`extensions/festive-shipping-rule/shopify.extension.toml`)
- **Function Target**: `cart.delivery-options.transform.run`
- **Function Export**: `cart-delivery-options-transform-run`
- **Extension Handle**: `festive-shipping-rule`
- **Language / Package Manager**: JavaScript / `npm`

---

## Metaobject Configuration

Declared in `shopify.app.toml`:

- **Name**: `Store Settings`
- **Type**: `$app:store_settings` (configured via `[metaobjects.app.store_settings]`)
- **Entry Handle**: `default`
- **Admin Access**: `access.admin = "merchant_read_write"`
- **Fields**:
  - `festive_day_active` — **Festive Day Active** (`boolean`)
  - `festive_message` — **Festive Message** (`single_line_text_field`)

---

## Installation and Development Instructions

1. Navigate to the app directory:
   ```bash
   cd festive-shipping-customization
   ```
2. Install dependencies (if not already installed):
   ```bash
   npm install
   ```
3. Regenerate GraphQL types (if you modify the `.graphql` input query):
   ```bash
   shopify app function typegen --path extensions/festive-shipping-rule
   ```
4. Run tests:
   ```bash
   npm --prefix extensions/festive-shipping-rule test -- --run
   ```
5. Build the Function and app:
   ```bash
   shopify app build
   ```
6. Start local development and link to your **personal Shopify Plus development store**:
   ```bash
   shopify app dev
   ```
   When prompted, log in with your **personal** Shopify Partner account and select your personal development store.

---

## Delivery Customization Activation (Admin GraphQL API)

After deploying or running `shopify app dev` and installing the app on your development store, activate the Delivery Customization using the Admin GraphQL API (e.g., via Shopify GraphiQL):

```graphql
mutation DeliveryCustomizationCreate($deliveryCustomization: DeliveryCustomizationInput!) {
  deliveryCustomizationCreate(deliveryCustomization: $deliveryCustomization) {
    deliveryCustomization {
      id
      title
      enabled
      functionId
    }
    userErrors {
      field
      message
      code
    }
  }
}
```

Variables:

```json
{
  "deliveryCustomization": {
    "functionHandle": "festive-shipping-rule",
    "title": "Hide Express Shipping on Festive Days",
    "enabled": true
  }
}
```

Verify in Shopify Admin under **Settings > Shipping and delivery > Delivery customizations** that **Hide Express Shipping on Festive Days** appears as **Active**.

---

## Function Input / Output Examples

### Input (Festive Flag ON)

```json
{
  "shop": {
    "festiveSettings": {
      "festiveDayActive": {
        "jsonValue": true
      }
    }
  },
  "cart": {
    "deliveryGroups": [
      {
        "deliveryOptions": [
          { "handle": "standard-shipping", "title": "Standard", "code": "Standard" },
          { "handle": "express-shipping", "title": "Express", "code": "Express" }
        ]
      }
    ]
  }
}
```

### Output (Festive Flag ON)

```json
{
  "operations": [
    {
      "deliveryOptionHide": {
        "deliveryOptionHandle": "express-shipping"
      }
    }
  ]
}
```

### Output (Festive Flag OFF or Missing/Invalid Metaobject)

```json
{
  "operations": []
}
```

---

## Test Cases and Results

All 14 integration test fixtures in `extensions/festive-shipping-rule/tests/fixtures/` were executed with `vitest --run` against the compiled WASM binary (`dist/function.wasm`) and `schema.graphql` (`2026-07`):

| Fixture | Scenario | Expected Result | Status |
|---|---|---|---|
| `festive-flag-on.json` | Festive flag ON (`true`) | `express-shipping` hidden | Passed |
| `festive-flag-off.json` | Festive flag OFF (`false`) | `operations: []` | Passed |
| `no-operations.json` | Missing metaobject (`null`) | `operations: []` | Passed |
| `missing-boolean-field.json` | Missing `festive_day_active` field (`null`) | `operations: []` | Passed |
| `null-or-invalid-boolean.json` | Invalid non-boolean value (`"invalid-boolean"`) | `operations: []` | Passed |
| `no-express-option.json` | No Express option present | `operations: []` | Passed |
| `case-insensitive-express-title.json` | Lowercase `"express delivery"` title | `express-delivery-lower` hidden | Passed |
| `express-matched-by-code.json` | Title `"Priority Air"`, code `"EXPRESS_AIR"` | `priority-air` hidden | Passed |
| `multiple-delivery-groups.json` | Two delivery groups with Express options | Both Express handles hidden | Passed |
| `multiple-express-options.json` | Multiple Express options in one group | Both Express handles hidden | Passed |
| `standard-and-economy-unaffected.json` | Standard, Economy, and `"Expression Courier"` | `operations: []` | Passed |
| `empty-delivery-groups.json` | Empty `deliveryGroups: []` | `operations: []` | Passed |
| `nullable-title-or-code.json` | `title: null`, `code: null` on option | No runtime error; only Express hidden | Passed |
| `express-only-option.json` | Express is the only available option | `express-only` hidden | Passed |

---

## Merchant Configuration Instructions

1. In Shopify Admin, go to **Content > Metaobjects**.
2. Select **Store Settings**.
3. Click **Add entry** (if `default` does not exist yet):
   - Set **Handle** to `default`.
   - Set **Festive Day Active** to `false` (or `true` when active).
   - Optionally set **Festive Message** (e.g., `"Express shipping is unavailable on festive days. Please select another shipping method."`).
   - Save the entry.
4. To toggle festive mode at any time, open the `default` entry, change **Festive Day Active**, and click **Save**. Changes take effect immediately at checkout without redeploying the app.

---

## Manual Checkout Testing Checklist

- [ ] Set `festive_day_active` to `false` in Shopify Admin and save.
- [ ] Open storefront checkout with a shippable item in the cart.
- [ ] Verify both **Standard — FREE** and **Express — $15.00** are visible.
- [ ] Set `festive_day_active` to `true` in Shopify Admin and save.
- [ ] Refresh or reopen checkout.
- [ ] Verify **Express** is hidden and **Standard** remains visible.
- [ ] Set `festive_day_active` back to `false` in Shopify Admin and save.
- [ ] Refresh or reopen checkout and verify **Express** becomes available again without redeployment.

---

## Known Limitations and Edge Cases

- **Express as the Only Available Option**: If Express is the only shipping option in a delivery group and `festive_day_active` is `true`, the Function still hides it per specification. At checkout, this leaves the customer with no shipping methods for that group. Merchants should ensure at least one non-Express shipping rate (e.g., Standard) is active in their shipping profile before enabling `festive_day_active`.
- **Word-Boundary Matching**: The regex `/(?:^|[^a-z0-9])express(?:[^a-z0-9]|$)/i` matches standalone `"express"` with spaces, hyphens, or underscores (e.g., `"Express"`, `"Express Shipping"`, `"EXPRESS_AIR"`), while avoiding false positives like `"Expression"`.

---

## Bonus Feature Status: Optional Checkout UI Extension

**Status**: Investigated (not implemented locally; requires additional configuration).

To display the banner `"Express shipping is unavailable on festive days. Please select another shipping method."` only when `festive_day_active` is `true`:

1. **Extension Target**: `purchase.checkout.shipping-option-list.render-before` (renders directly above the shipping options list and automatically unmounts when shipping options are not applicable).
2. **UI Component**: `Banner` (`@shopify/ui-extensions-react/checkout` or `@shopify/ui-extensions/checkout`) with `status="info"` or `status="warning"`.
3. **Data Source**: Query `$app:store_settings` (`handle: "default"`) via `useApi().query(...)` (Storefront GraphQL API).
4. **Required Additional Configuration**:
   - Set `access.storefront = "public_read"` under `[metaobjects.app.store_settings]` in `shopify.app.toml` so the Storefront API can read the app-owned metaobject.
   - Generate a Checkout UI Extension (`shopify app generate extension --template checkout_ui`) and enable `api_access = true` in its `shopify.extension.toml`.
   - Consistency with the Function is preserved because both the Function and the Checkout UI Extension read the exact same `$app:store_settings` (`default`) metaobject entry.
