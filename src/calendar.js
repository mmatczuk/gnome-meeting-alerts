import ECal from 'gi://ECal?version=2.0';
import EDataServer from 'gi://EDataServer?version=1.2';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import ICalGLib from 'gi://ICalGLib?version=3.0';

import {connectClient, listComponents, refreshClient, sourceRegistry} from './eds.js';

const REFRESH_SECONDS = 120;
const SYNC_SECONDS = 10;
const LOOKBEHIND_SECONDS = 12 * 3600;
const LOOKAHEAD_SECONDS = 24 * 3600;
const LINK_PATTERN = /https:\/\/(?:meet\.google\.com\/[a-z-]+|[\w.-]*zoom\.us\/j\/[^\s"'<>)]+)/i;

export class Calendar {
    constructor(settings, onUpdate) {
        this.meetings = [];
        this._settings = settings;
        this._onUpdate = onUpdate;
        this._cancellable = new Gio.Cancellable();
        this._clients = new Map();
        this._generation = 0;
        this._settingsId = settings.connect('changed::calendars', () => this.refresh());
        this._syncSettingsId = settings.connect('changed::sync-requested', () => this.sync());
        this._syncId = null;
        this._timerId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, REFRESH_SECONDS, () => {
            this.refresh();
            return GLib.SOURCE_CONTINUE;
        });
        this.refresh();
    }

    destroy() {
        this._cancellable.cancel();
        GLib.source_remove(this._timerId);
        if (this._syncId)
            GLib.source_remove(this._syncId);
        this._settings.disconnect(this._settingsId);
        this._settings.disconnect(this._syncSettingsId);
        this._clients.clear();
        this._registry = null;
    }

    async refresh() {
        const generation = ++this._generation;
        try {
            this._registry ??= await sourceRegistry(this._cancellable);
            const now = Math.floor(Date.now() / 1000);
            const sources = this._settings.get_strv('calendars')
                .map(uid => this._registry.ref_source(uid))
                .filter(source => source?.get_enabled());
            const lists = await Promise.all(sources.map(source => this._read(source, now)));
            if (generation !== this._generation)
                return;
            this.meetings = lists.flat().sort((a, b) => a.start - b.start);
            this._onUpdate();
        } catch (e) {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                logError(e, 'Meeting Alerts');
        }
    }

    async sync() {
        const clients = await Promise.allSettled(this._clients.values());
        const results = await Promise.allSettled(clients
            .filter(result => result.status === 'fulfilled')
            .map(result => result.value)
            .filter(client => client.check_refresh_supported())
            .map(client => refreshClient(client, this._cancellable)));
        if (this._cancellable.is_cancelled())
            return;
        results.filter(r => r.status === 'rejected').forEach(r => logError(r.reason, 'Meeting Alerts'));
        if (this._syncId)
            GLib.source_remove(this._syncId);
        this._syncId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, SYNC_SECONDS, () => {
            this._syncId = null;
            this.refresh();
            return GLib.SOURCE_REMOVE;
        });
    }

    async _read(source, now) {
        const uid = source.get_uid();
        try {
            if (!this._clients.has(uid))
                this._clients.set(uid, connectClient(source, this._cancellable));
            const client = await this._clients.get(uid);
            const [start, end] = [now - LOOKBEHIND_SECONDS, now + LOOKAHEAD_SECONDS];
            const query = `(occur-in-time-range? (make-time "${icalTime(start)}") (make-time "${icalTime(end)}"))`;
            const components = await listComponents(client, query, this._cancellable);
            return toMeetings(components, ownerEmail(source), start, end).filter(m => m.end > now);
        } catch (e) {
            this._clients.delete(uid);
            throw e;
        }
    }
}

function toMeetings(components, email, start, end) {
    const local = ECal.util_get_system_timezone() ?? ICalGLib.Timezone.get_utc_timezone();
    const moved = new Set(components
        .filter(c => c.get_recurid())
        .map(c => `${c.get_uid()} ${toEpoch(c.get_recurid().get_datetime(), local)}`));
    const meetings = [];
    for (const component of components.filter(c => isMeeting(c, email))) {
        const uid = component.get_uid();
        const isMoved = Boolean(component.get_recurid());
        const title = component.get_summary()?.get_value() ?? '';
        const url = findLink(component);
        ECal.recur_generate_instances_sync(
            component.get_icalcomponent(), utcTime(start), utcTime(end),
            (_icomp, instanceStart, instanceEnd) => {
                const id = `${uid} ${epoch(instanceStart, local)}`;
                if (isMoved || !moved.has(id))
                    meetings.push({id, title, url, start: epoch(instanceStart, local), end: epoch(instanceEnd, local)});
                return true;
            },
            resolveTimezone, local, null);
    }
    return meetings;
}

function isMeeting(component, email) {
    if (component.get_dtstart()?.get_value().is_date())
        return false;
    if (component.get_status() === ICalGLib.PropertyStatus.CANCELLED)
        return false;
    return !component.get_attendees().some(a =>
        a.get_value()?.toLowerCase() === `mailto:${email}` &&
        a.get_partstat() === ICalGLib.ParameterPartstat.DECLINED);
}

function findLink(component) {
    const conference = ECal.util_component_find_x_property(component.get_icalcomponent(), 'X-GOOGLE-CONFERENCE');
    const texts = [
        conference?.get_value_as_string(),
        component.get_location(),
        ...component.get_descriptions().map(d => d.get_value()),
    ];
    return texts.map(text => text?.match(LINK_PATTERN)?.[0]).find(Boolean) ?? null;
}

function ownerEmail(source) {
    if (!source.has_extension(EDataServer.SOURCE_EXTENSION_WEBDAV_BACKEND))
        return null;
    return source.get_extension(EDataServer.SOURCE_EXTENSION_WEBDAV_BACKEND).get_email_address()?.toLowerCase() ?? null;
}

function toEpoch(dateTime, local) {
    const time = dateTime.get_value();
    const zone = time.is_utc() ? null : resolveTimezone(dateTime.get_tzid()) ?? local;
    return time.as_timet_with_zone(zone);
}

function epoch(time, local) {
    return time.as_timet_with_zone(time.is_utc() ? null : time.get_timezone() ?? local);
}

function resolveTimezone(tzid) {
    if (!tzid)
        return null;
    return ICalGLib.Timezone.get_builtin_timezone(tzid) ?? ICalGLib.Timezone.get_builtin_timezone_from_tzid(tzid);
}

function utcTime(seconds) {
    return ICalGLib.Time.new_from_timet_with_zone(seconds, 0, ICalGLib.Timezone.get_utc_timezone());
}

function icalTime(seconds) {
    return GLib.DateTime.new_from_unix_utc(seconds).format('%Y%m%dT%H%M%SZ');
}
