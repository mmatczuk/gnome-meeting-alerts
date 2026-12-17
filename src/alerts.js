import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as MessageTray from 'resource:///org/gnome/shell/ui/messageTray.js';

import {clock} from './indicator.js';

const NONE = 0;
const EARLY = 1;
const FINAL = 2;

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
        const earlySeconds = settings.get_int('alert-minutes') * 60;
        const finalSeconds = settings.get_int('final-alert-minutes') * 60;
        for (const meeting of meetings) {
            const state = this._states.get(meeting.id) ?? {stage: NONE, notification: null};
            this._states.set(meeting.id, state);
            let stage = NONE;
            if (now >= meeting.start - finalSeconds)
                stage = FINAL;
            else if (now >= meeting.start - earlySeconds)
                stage = EARLY;
            if (stage > state.stage) {
                state.stage = stage;
                state.notification?.destroy(MessageTray.NotificationDestroyedReason.REPLACED);
                this._notify(meeting, state, now, settings);
            }
        }
    }

    joined(meeting) {
        const state = this._states.get(meeting.id);
        if (!state)
            return;
        state.stage = FINAL;
        state.notification?.destroy();
    }

    _notify(meeting, state, now, settings) {
        const notification = new MessageTray.Notification({
            source: this._getSource(),
            title: meeting.title,
            body: `${meeting.start > now ? 'Starts' : 'Started'} at ${clock(meeting.start)}`,
            iconName: meeting.url ? 'camera-web-symbolic' : 'x-office-calendar-symbolic',
            urgency: MessageTray.Urgency.CRITICAL,
            sound: settings.get_boolean('sound') ? new MessageTray.Sound(null, 'message-new-instant') : null,
        });
        if (meeting.url) {
            notification.addAction('Join', () => {
                state.stage = FINAL;
                this._onOpen(meeting);
            });
        }
        notification.addAction('Dismiss', () => {});
        notification.connect('activated', () => this._onOpenMenu());
        notification.connect('destroy', () => {
            state.notification = null;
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
