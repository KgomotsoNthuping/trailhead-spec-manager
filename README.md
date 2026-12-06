# Trailhead Spec Manager

An embedded Shopify Admin app for maintaining the product specifications displayed by the Trailhead Gear theme: weight, waterproof rating and materials.

Specifications belong to the merchant's products in Shopify. The app will edit the same `custom` metafields that the theme reads, so a saved specification can appear on the product page, product card and connected weight Stat block.

This repository currently contains the official React Router starter and the implementation plan below. The product dashboard, editor, definition setup and validation tests are planned work. The starter's demonstration pages remain until the dashboard replaces them.

## Run it

### Requirements

- Node.js 22.12 or newer.
- Shopify CLI 5.0.1.
- A Shopify developer account and development store.
- The Trailhead Gear products imported into that store.
- Access to this repository if it is private.

The app uses React Router, Shopify's official authentication library, App Bridge and the earlier Polaris web components with `@shopify/polaris-types` pinned to `1.0.1`.

### Connect your development store

If you generated this app with the CLI under your own account, keep that registration. When running someone else's clone on your own account, link or create your own app registration:

```powershell
shopify.cmd app config link
```

Follow the CLI prompts to select your developer organisation and create or select your app. This writes the registration's public client ID into the local configuration. Keep your existing app settings when linking: the intended product scope is `write_products`, and the app is embedded. Review any configuration changes before committing them.

Start development:

```powershell
shopify.cmd app dev
```

Choose your development store, open the app preview URL printed by the CLI and approve installation. Keep the terminal running while using the app. The preview opens inside Shopify Admin. The customer-facing theme has its own separate preview.

At the current stage, expect the original starter page. Avoid its product-generation demo when your store already contains the Trailhead Gear catalogue.

## Licence

The original Shopify starter is MIT licensed. Its upstream licence remains available in the [source repository](https://github.com/Shopify/shopify-app-template-react-router/blob/main/LICENSE.md).
