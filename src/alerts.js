import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import {clock} from './indicator.js';

export class Alerts {
    constructor(onOpen, onOpenMenu) {
        this._onOpen = onOpen;
        this._onOpenMenu = onOpenMenu;
        this._states = new Map();
        this._source = null;
    }

    destroy() {
        this._source?.destroy(MessageTray.NotificationDestroyedReason.SOURCE_CLOSED);
        this._source = null;
        this._states.clear();
    }

    update(meetings, now, settings) {
        const ids = new Set(meetings.map(m => m.id));
        for (const [id, state] of this._states) {
            if (!ids.has(id)) {
                state.notification?.destroy(MessageTray.NotificationDestroyedReason.EXPIRED);
                this._states.delete(id);
            }
        }
        const alertSeconds = settings.get_int('alert-minutes') * 60;
        for (const meeting of meetings) {
            const state = this._states.get(meeting.id) ?? {snoozedUntil: 0, done: false, notification: null};
            this._states.set(meeting.id, state);
            if (!state.done && !state.notification && now >= meeting.start - alertSeconds && now >= state.snoozedUntil)
                this._notify(meeting, state, now, settings);
        }
    }

    joined(meeting) {
        const state = this._states.get(meeting.id);
        if (!state)
            return;
        state.done = true;
        state.notification?.destroy();
    }

    _notify(meeting, state, now, settings) {
        const snoozeMinutes = settings.get_int('snooze-minutes');
        const notification = new MessageTray.Notification({
            source: this._getSource(),
            title: meeting.title,
            body: `${meeting.start > now ? 'Starts' : 'Started'} at ${clock(meeting.start)}`,
            iconName: meeting.url ? 'camera-web-symbolic' : 'x-office-calendar-symbolic',
            urgency: MessageTray.Urgency.CRITICAL,
            sound: settings.get_boolean('sound') ? new MessageTray.Sound(null, 'message-new-instant') : null,
        });
        if (meeting.url)
            notification.addAction('Join', () => this._onOpen(meeting));
        notification.addAction(`Snooze ${snoozeMinutes} min`, () => {
            state.snoozedUntil = Math.floor(Date.now() / 1000) + snoozeMinutes * 60;
        });
        notification.connect('activated', () => this._onOpenMenu());
        notification.connect('destroy', (_notification, reason) => {
            state.notification = null;
            if (reason === MessageTray.NotificationDestroyedReason.DISMISSED && state.snoozedUntil * 1000 <= Date.now())
                state.done = true;
        });
        state.notification = notification;
        this._source.addNotification(notification);
    }

    _getSource() {
        if (!this._source) {
            this._source = new MessageTray.Source({title: 'Meeting Alerts', iconName: 'x-office-calendar-symbolic'});
            this._source.connect('destroy', () => {
                this._source = null;
            });
            Main.messageTray.add(this._source);
        }
        return this._source;
    }
}
