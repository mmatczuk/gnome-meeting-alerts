import Adw from 'gi://Adw';
import EDataServer from 'gi://EDataServer?version=1.2';
import Gio from 'gi://Gio';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {sourceRegistry} from './eds.js';

export default class MeetingAlertsPreferences extends ExtensionPreferences {
    async fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage();
        page.add(calendarsGroup(settings, await sourceRegistry(null)));
        page.add(alertsGroup(settings));
        page.add(topBarGroup(settings));
        window.add(page);
    }
}

function calendarsGroup(settings, registry) {
    const group = new Adw.PreferencesGroup({
        title: 'Calendars',
        description: 'Get alerts for meetings in these calendars',
    });
    const sources = registry.list_enabled(EDataServer.SOURCE_EXTENSION_CALENDAR);
    if (!sources.length) {
        group.add(new Adw.ActionRow({
            title: 'No calendars',
            subtitle: 'Add an account in Settings → Online Accounts',
        }));
        return group;
    }
    for (const source of sources) {
        const uid = source.get_uid();
        const title = source.get_display_name();
        const account = registry.ref_source(source.get_parent())?.get_display_name() ?? '';
        const row = new Adw.SwitchRow({
            title,
            subtitle: account === title ? '' : account,
            use_markup: false,
            active: settings.get_strv('calendars').includes(uid),
        });
        row.connect('notify::active', () => {
            const uids = settings.get_strv('calendars').filter(u => u !== uid);
            settings.set_strv('calendars', row.active ? [...uids, uid] : uids);
        });
        group.add(row);
    }
    const sync = new Adw.ButtonRow({title: 'Sync Now'});
    sync.connect('activated', () => settings.set_int64('sync-requested', Date.now()));
    group.add(sync);
    return group;
}

function alertsGroup(settings) {
    const group = new Adw.PreferencesGroup({title: 'Alerts'});
    const early = spinRow(settings, 'alert-minutes', 'Early alert', 'Minutes before a meeting starts');
    const final = spinRow(settings, 'final-alert-minutes', 'Final alert', 'Minutes before a meeting starts');
    early.connect('notify::value', () => {
        final.value = Math.min(final.value, early.value - 1);
    });
    final.connect('notify::value', () => {
        early.value = Math.max(early.value, final.value + 1);
    });
    group.add(early);
    group.add(final);
    const sound = new Adw.SwitchRow({title: 'Sound', subtitle: 'Play a sound with the alert'});
    settings.bind('sound', sound, 'active', Gio.SettingsBindFlags.DEFAULT);
    group.add(sound);
    return group;
}

function topBarGroup(settings) {
    const group = new Adw.PreferencesGroup({title: 'Top bar'});
    group.add(spinRow(settings, 'bar-minutes', 'Show meeting', 'Minutes before a meeting starts'));
    group.add(spinRow(settings, 'join-minutes', 'Show Join', 'Minutes before a meeting starts'));
    return group;
}

function spinRow(settings, key, title, subtitle) {
    const [, [min, max]] = settings.settings_schema.get_key(key).get_range().recursiveUnpack();
    const row = Adw.SpinRow.new_with_range(min, max, 1);
    row.set({title, subtitle});
    settings.bind(key, row, 'value', Gio.SettingsBindFlags.DEFAULT);
    return row;
}
