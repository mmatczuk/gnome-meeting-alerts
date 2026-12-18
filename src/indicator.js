import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {formatTime} from 'resource:///org/gnome/shell/misc/dateUtils.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const CALENDAR_ICON = 'x-office-calendar-symbolic';
const JOIN_ICON = 'camera-web-symbolic';
const DIM = 180;

export const Indicator = GObject.registerClass(
class Indicator extends PanelMenu.Button {
    _init(onJoin, onSettings) {
        super._init(0.5, 'Meeting Alerts');
        this._onJoin = onJoin;
        this._rendered = null;

        const box = new St.BoxLayout({style_class: 'panel-status-menu-box'});
        this._icon = new St.Icon({icon_name: CALENDAR_ICON, style_class: 'system-status-icon'});
        this._label = new St.Label({y_align: Clutter.ActorAlign.CENTER, style_class: 'meeting-alerts-label'});
        box.add_child(this._icon);
        box.add_child(this._label);
        this.add_child(box);

        this._summary = staticItem();
        const details = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        this._title = new St.Label({style_class: 'meeting-alerts-title'});
        this._time = new St.Label({style_class: 'meeting-alerts-time', opacity: DIM});
        details.add_child(this._title);
        details.add_child(this._time);
        this._join = new St.Button({
            label: 'Join',
            style_class: 'button default meeting-alerts-join',
            can_focus: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._join.connect('clicked', () => this._onJoin(this._primary));
        this._summary.add_child(details);
        this._summary.add_child(this._join);

        const menu = new PopupMenu.PopupMenu(this, 0.5, St.Side.TOP);
        this._list = new PopupMenu.PopupMenuSection();
        menu.addMenuItem(this._summary);
        menu.addMenuItem(this._list);
        menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        menu.addAction('Settings', onSettings);
        this.setMenu(menu);

        menu.actor.connect('key-focus-in', () => {
            if (this._join.visible)
                this._join.grab_key_focus();
        });
    }

    update(meetings, now, settings) {
        const joinSeconds = settings.get_int('join-minutes') * 60;
        const barSeconds = settings.get_int('bar-minutes') * 60;
        const configured = settings.get_strv('calendars').length > 0;
        const today = meetings.filter(m => m.start < endOfToday());
        const primary = pickPrimary(today, now, joinSeconds);
        const joinable = m => Boolean(m.url) && now >= m.start - joinSeconds;
        const rest = today.filter(m => m !== primary);
        const shown = primary && primary.start - now <= barSeconds ? primary : null;

        const rendered = JSON.stringify([configured, primary, rest, today.map(joinable), primary && relative(primary, now), Boolean(shown)]);
        if (rendered === this._rendered)
            return;
        this._rendered = rendered;
        this._primary = primary;

        this._icon.icon_name = primary && joinable(primary) ? JOIN_ICON : CALENDAR_ICON;
        this._label.text = configured ? label(shown, now) : 'Choose calendars';
        this._label.visible = this._label.text !== '';

        this._title.text = configured ? primary?.title ?? 'No more meetings today' : 'Choose calendars to get alerts';
        this._time.text = primary ? `${clock(primary.start)} – ${clock(primary.end)}` : '';
        this._time.visible = Boolean(primary);
        this._join.visible = Boolean(primary) && joinable(primary);

        this._list.removeAll();
        for (const meeting of rest)
            this._list.addMenuItem(this._row(meeting, now, joinable(meeting)));
    }

    _row(meeting, now, joinable) {
        const item = staticItem();
        item.add_child(new St.Label({text: meeting.title, x_expand: true, y_align: Clutter.ActorAlign.CENTER}));
        item.add_child(new St.Label({
            text: meeting.start <= now ? 'Now' : clock(meeting.start),
            style_class: 'meeting-alerts-time',
            opacity: DIM,
            y_align: Clutter.ActorAlign.CENTER,
        }));
        if (joinable) {
            const join = new St.Button({label: 'Join', style_class: 'button', can_focus: true});
            join.connect('clicked', () => this._onJoin(meeting));
            item.add_child(join);
        }
        return item;
    }
});

function staticItem() {
    const item = new PopupMenu.PopupBaseMenuItem({activate: false, can_focus: false});
    item.track_hover = false;
    return item;
}

function pickPrimary(meetings, now, joinSeconds) {
    const soon = meetings.find(m => m.start > now && m.start - now <= joinSeconds);
    const ongoing = meetings.filter(m => m.start <= now).at(-1);
    return soon ?? ongoing ?? meetings[0] ?? null;
}

function label(meeting, now) {
    return meeting ? `${meeting.title} · ${relative(meeting, now)}` : '';
}

function relative(meeting, now) {
    if (meeting.start <= now)
        return 'now';
    const minutes = Math.ceil((meeting.start - now) / 60);
    return minutes < 60 ? `in ${minutes} min` : `at ${clock(meeting.start)}`;
}

export function clock(seconds) {
    return formatTime(new Date(seconds * 1000), {timeOnly: true}).trim();
}

function endOfToday() {
    const now = GLib.DateTime.new_now_local();
    return GLib.DateTime.new_local(now.get_year(), now.get_month(), now.get_day_of_month(), 0, 0, 0)
        .add_days(1).to_unix();
}
