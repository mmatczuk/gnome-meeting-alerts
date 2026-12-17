import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Alerts} from './alerts.js';
import {Calendar} from './calendar.js';
import {Indicator} from './indicator.js';

const TICK_SECONDS = 15;

export default class MeetingAlertsExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._indicator = new Indicator(meeting => this._join(meeting), () => this.openPreferences());
        Main.panel.addToStatusArea(this.uuid, this._indicator);
        this._alerts = new Alerts(meeting => this._open(meeting), () => this._indicator.menu.open());
        this._calendar = new Calendar(this._settings, () => this._update());
        this._settingsId = this._settings.connect('changed', () => this._update());
        this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, TICK_SECONDS, () => {
            this._update();
            return GLib.SOURCE_CONTINUE;
        });
        this._update();
    }

    disable() {
        GLib.source_remove(this._timerId);
        this._timerId = null;
        this._settings.disconnect(this._settingsId);
        this._calendar.destroy();
        this._calendar = null;
        this._alerts.destroy();
        this._alerts = null;
        this._indicator.destroy();
        this._indicator = null;
        this._settings = null;
    }

    _update() {
        const now = Math.floor(Date.now() / 1000);
        const meetings = this._calendar?.meetings.filter(m => m.end > now) ?? [];
        this._indicator.update(meetings, now, this._settings);
        this._alerts.update(meetings, now, this._settings);
    }

    _join(meeting) {
        this._indicator.menu.close();
        this._alerts.joined(meeting);
        this._open(meeting);
    }

    _open(meeting) {
        try {
            Gio.AppInfo.launch_default_for_uri(meeting.url, global.create_app_launch_context(0, -1));
        } catch (e) {
            logError(e, 'Meeting Alerts');
        }
    }
}
