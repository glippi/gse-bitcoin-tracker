import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Soup from 'gi://Soup';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';
import * as ModalDialog from 'resource:///org/gnome/shell/ui/modalDialog.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

export default class BitcoinPriceExtension extends Extension {
    constructor(metadata) {
        super(metadata);
        this._uuid = metadata.uuid;
        this._indicator = null;
        this._label = null;
        this._session = null;
        this._timeoutId = null;
        this._alerts = [];
        this._lastPrice = null;
        this._stylesheet = null;
        this._source = null;
    }

    enable() {
        // Create notification source
        this._source = new MessageTray.Source({
            title: this.metadata.name,
            iconName: 'dialog-information-symbolic'
        });
        Main.messageTray.add(this._source);

        // Create a new Soup session
        this._session = new Soup.Session();

        // Load the stylesheet
        const themeContext = St.ThemeContext.get_for_stage(global.stage);
        const theme = themeContext.get_theme();
        this._stylesheet = Gio.File.new_for_path(`${this.metadata.path}/stylesheet.css`);
        theme.load_stylesheet(this._stylesheet);

        // Create a panel indicator with a dropdown menu
        this._indicator = new PanelMenu.Button(0.0, this.metadata.name, false);
        
        // Add custom class to the menu and scope it
        this._indicator.add_style_class_name('bitcoin-price-indicator');
        this._indicator.menu.box.style_class = 'bitcoin-price-indicator bitcoin-popup-menu';

        // Create the label with Bitcoin symbol
        this._label = new St.Label({
            text: '₿ Loading...',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'bitcoin-price-label'
        });

        // Add the label to the indicator
        this._indicator.add_child(this._label);

        // Add the indicator to the top panel
        Main.panel.addToStatusArea(this._uuid, this._indicator);

        // Load saved alerts
        this._loadAlerts();

        // Build the menu
        this._buildMenu();

        // Initial price update
        this._updatePrice();

        // Set up periodic updates every 5 minutes
        this._timeoutId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 300, () => {
            this._updatePrice();
            return GLib.SOURCE_CONTINUE;
        });
    }

    disable() {
        // Clean up the timeout
        if (this._timeoutId) {
            GLib.source_remove(this._timeoutId);
            this._timeoutId = null;
        }

        // Remove and destroy the indicator
        if (this._indicator) {
            this._indicator.destroy();
            this._indicator = null;
        }

        // Clean up the HTTP session
        if (this._session) {
            this._session.abort();
            this._session = null;
        }

        // Destroy notification source
        if (this._source) {
            this._source.destroy();
            this._source = null;
        }

        // Unload the stylesheet
        if (this._stylesheet) {
            const themeContext = St.ThemeContext.get_for_stage(global.stage);
            const theme = themeContext.get_theme();
            theme.unload_stylesheet(this._stylesheet);
            this._stylesheet = null;
        }

        // Reset alerts and last price
        this._alerts = [];
        this._lastPrice = null;
    }

    _loadAlerts() {
        try {
            const file = Gio.File.new_for_path(`${this.metadata.path}/alerts.json`);
            if (file.query_exists(null)) {
                const [, contents] = file.load_contents(null);
                this._alerts = JSON.parse(new TextDecoder().decode(contents));
                this._alerts.sort((a, b) => a - b);
            }
        } catch (e) {
            logError(e, 'Failed to load alerts');
            this._alerts = [];
        }
    }

    _saveAlerts() {
        try {
            const file = Gio.File.new_for_path(`${this.metadata.path}/alerts.json`);
            const contents = new TextEncoder().encode(JSON.stringify(this._alerts));
            file.replace_contents(contents, null, false, Gio.FileCreateFlags.NONE, null);
        } catch (e) {
            logError(e, 'Failed to save alerts');
        }
    }

    _buildMenu() {
        this._indicator.menu.removeAll();

        // Section 1: Alert List (sorted)
        this._alerts.forEach((alert, index) => {
            const item = new PopupMenu.PopupBaseMenuItem();
            item.style_class = 'bitcoin-popup-menu-item';
            const box = new St.BoxLayout({ 
                style_class: 'bitcoin-popup-menu-item-box',
                vertical: false,
                x_expand: true // Ensure full width
            });
            
            // Alert value label
            const label = new St.Label({ 
                text: `Alert at ${alert.toLocaleString()}`,
                style_class: 'bitcoin-alert-label',
                y_align: Clutter.ActorAlign.CENTER,
                x_expand: true // Expand label to take available space
            });
            box.add_child(label);

            // Trash button
            const trashButton = new St.Button({
                child: new St.Icon({ 
                    icon_name: 'user-trash-symbolic',
                    style_class: 'bitcoin-trash-icon'
                }),
                style_class: 'bitcoin-popup-menu-icon',
                can_focus: true
            });
            
            trashButton.connect('clicked', () => {
                this._alerts.splice(index, 1);
                this._saveAlerts();
                this._buildMenu();
                const title = 'Alert Removed';
                const body = `${alert.toLocaleString()}`;
                const notification = new MessageTray.Notification(this._source, title, body, { bannerStyleClass: 'bitcoin-notification-banner' });
                this._source.showNotification(notification);
            });
            
            box.add_child(trashButton);
            item.add_child(box);
            this._indicator.menu.addMenuItem(item);
        });

        // Add separator before buttons
        const separator = new PopupMenu.PopupSeparatorMenuItem();
        separator.style_class = 'bitcoin-popup-separator';
        this._indicator.menu.addMenuItem(separator);

        // Section 2: Button Box for Refresh and Add Alert
        const buttonBox = new St.BoxLayout({
            style_class: 'bitcoin-button-box',
            x_expand: true,
            vertical: false
        });

        // Refresh button with symbolic icon
        const refreshBox = new St.BoxLayout({
            vertical: false,
            style_class: 'bitcoin-refresh-box',
            y_align: Clutter.ActorAlign.CENTER,
            x_align: Clutter.ActorAlign.CENTER,
            x_expand: true
        });
        const refreshIcon = new St.Icon({
            icon_name: 'view-refresh-symbolic',
            style_class: 'bitcoin-refresh-icon'
        });
        refreshBox.add_child(refreshIcon);
        const refreshLabel = new St.Label({
            text: 'Refresh',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'bitcoin-refresh-label'
        });
        refreshBox.add_child(refreshLabel);
        const refreshItem = new PopupMenu.PopupBaseMenuItem({
            style_class: 'bitcoin-refresh-item',
            reactive: true,
            can_focus: true
        });
        refreshItem.add_child(refreshBox);
        refreshItem.connect('activate', () => {
            this._updatePrice();
        });
        buttonBox.add_child(refreshItem);

        // Add Alert button
        const bellBox = new St.BoxLayout({
            vertical: false,
            style_class: 'bitcoin-bell-box',
            y_align: Clutter.ActorAlign.CENTER,
            x_align: Clutter.ActorAlign.CENTER,
            x_expand: true
        });
        const bellIcon = new St.Icon({
            icon_name: 'alarm-symbolic',
            style_class: 'bitcoin-bell-icon'
        });
        bellBox.add_child(bellIcon);
        const bellLabel = new St.Label({
            text: 'Add Alert',
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'bitcoin-bell-label'
        });
        bellBox.add_child(bellLabel);
        const bellItem = new PopupMenu.PopupBaseMenuItem({
            style_class: 'bitcoin-bell-item',
            reactive: true,
            can_focus: true
        });
        bellItem.add_child(bellBox)
        bellItem.connect('activate', () => {
            this._showAddDialog();
        });
        buttonBox.add_child(bellItem);

        const buttonItem = new PopupMenu.PopupBaseMenuItem();
        buttonItem.style_class = 'bitcoin-button-item';
        buttonItem.add_child(buttonBox);
        this._indicator.menu.addMenuItem(buttonItem);
    }

    _showAddDialog() {
        const dialog = new ModalDialog.ModalDialog({ 
            styleClass: 'bitcoin-price-indicator bitcoin-modal-dialog',
            destroyOnClose: true
        });

        // Add a title
        const title = new St.Label({ 
            text: 'Add Bitcoin Price Alert',
            style_class: 'bitcoin-dialog-title'
        });
        dialog.contentLayout.add_child(title);

        // Entry field
        const entry = new St.Entry({ 
            hint_text: 'Enter target price (e.g., 120000)',
            style_class: 'bitcoin-entry',
            can_focus: true
        });
        dialog.contentLayout.add_child(entry);

        // Buttons
        dialog.addButton({
            label: 'Cancel',
            action: () => dialog.close(),
            key: Clutter.KEY_Escape,
            style_class: 'bitcoin-modal-button bitcoin-cancel-button'
        });

        dialog.addButton({
            label: 'Add Alert',
            action: () => {
                const value = parseFloat(entry.text.replace(/,/g, ''));
                if (!isNaN(value) && value > 0) {
                    if (!this._alerts.includes(value)) {
                        this._alerts.push(value);
                        this._alerts.sort((a, b) => a - b);
                        this._saveAlerts();
                        this._buildMenu();
                        const title = 'Alert Added';
                        const body = `Alert set for $${value.toLocaleString()}`;
                        const notification = new MessageTray.Notification(this._source, title, body, { bannerStyleClass: 'bitcoin-notification-banner' });
                        this._source.showNotification(notification);
                    } else {
                        const title = 'Alert Exists';
                        const body = `An alert at $${value.toLocaleString()} already exists`;
                        const notification = new MessageTray.Notification(this._source, title, body, { bannerStyleClass: 'bitcoin-notification-banner' });
                        this._source.showNotification(notification);
                    }
                } else {
                    const title = 'Invalid Input';
                    const body = 'Please enter a valid positive number';
                    const notification = new MessageTray.Notification(this._source, title, body, { bannerStyleClass: 'bitcoin-notification-banner' });
                    this._source.showNotification(notification);
                }
                dialog.close();
            },
            default: true,
            style_class: 'bitcoin-modal-button bitcoin-add-alert-button'
        });

        dialog.open();
        entry.grab_key_focus();
    }

    _updatePrice() {
        if (this._session === null) {
            log('BitcoinPriceExtension: Session is null, skipping update');
            return;
        }

        const url = 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd';
        const message = Soup.Message.new('GET', url);

        this._session.send_and_read_async(message, GLib.PRIORITY_DEFAULT, null, (session, result) => {
            if (this._label === null) {
                return;
            }

            try {
                const bytes = session.send_and_read_finish(result);
                const text = new TextDecoder().decode(bytes.get_data());
                const data = JSON.parse(text);
                const price = data?.bitcoin?.usd;
                
                if (typeof price !== 'number') {
                    throw new Error('Invalid price data');
                }
                
                // Update label with formatted price
                this._label.text = `₿ ${price.toLocaleString('en-US', {
                    minimumFractionDigits: 0,
                    maximumFractionDigits: 0
                })}`;

                // Check alerts for upward crossings
                if (this._lastPrice !== null && this._lastPrice !== price) {
                    this._alerts.forEach(alert => {
                        if (price >= alert && this._lastPrice < alert) {
                            const title = '🎯 Bitcoin Alert Triggered!';
                            const body = `Bitcoin has reached your target of $${alert.toLocaleString()}!\nCurrent price: $${price.toLocaleString()}`;
                            const notification = new MessageTray.Notification(this._source, title, body, { bannerStyleClass: 'bitcoin-notification-banner' });
                            this._source.showNotification(notification);
                        }
                    });
                }
                this._lastPrice = price;
            } catch (e) {
                this._label.text = '₿ Error';
                logError(e, 'Failed to update Bitcoin price');
            }
        });
    }
}
