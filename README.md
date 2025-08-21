# Bitcoin Price Indicator GNOME Extension

This GNOME Shell extension displays the current Bitcoin price in USD in the top panel, styled with Bitcoin's iconic orange palette. It allows setting price alerts with notifications when the price crosses upward thresholds.

![Bitcoin Price Indicator Screenshot](gse-bitcoin-tracker.png)

## Features
- Live Bitcoin price ticker in the top bar (e.g., "₿ 42,069").
- Custom price alerts saved to JSON, with notifications on triggers.
- Dropdown menu to view, add, or remove alerts, plus a refresh button.
- Persistent alerts across sessions.
- Uses CoinGecko API for price data.

## Installation
1. Create the extension directory:
   ```
   mkdir -p ~/.local/share/gnome-shell/extensions/bitcoin-price@example.com
   ```
2. Copy `extension.js`, `stylesheet.css`, and `metadata.json` into the directory.
3. Restart GNOME Shell: Press Alt+F2, type `r`, and Enter.
4. Enable the extension: Use `gnome-extensions enable bitcoin-price@example.com` or the GNOME Extensions app.

If it doesn't appear, check logs with `journalctl -f -o cat /usr/bin/gnome-shell`.

## Customization
- **Polling Interval**: In `extension.js`, edit `GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 300, ...)` – 300 seconds is 5 minutes.
- **API Source**: In `_updatePrice()`, change the URL (e.g., to Coinbase API) and adjust JSON parsing.

Enjoy tracking Bitcoin – may your alerts bring good news! 🍊
