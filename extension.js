import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {Picker} from './picker.js';
import {loadSettings, savePng} from './settings.js';

const shortcut = 'select-screenshot';
const title = 'Weyland Screenshot';

export default class WeylandScreenshot extends Extension {
    enable() {
        this._lastTarget = null;
        this._keybindings = this.getSettings();
        this._lockdown = new Gio.Settings({schema_id: 'org.gnome.desktop.lockdown'});
        Main.wm.addKeybinding(shortcut, this._keybindings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL, () => this._select());
        this._layoutChanged = Main.layoutManager.connect('monitors-changed', () => {
            if (this._lastTarget?.region)
                this._lastTarget = null;
            this._cancel();
        });
        this._sessionChanged = Main.sessionMode.connect('updated', () => {
            if (Main.sessionMode.isLocked || Main.sessionMode.isGreeter)
                this._cancel();
        });
    }

    disable() {
        Main.wm.removeKeybinding(shortcut);
        Main.layoutManager.disconnect(this._layoutChanged);
        Main.sessionMode.disconnect(this._sessionChanged);
        this._cancel();
        this._lastTarget = null;
        this._keybindings = null;
        this._lockdown = null;
    }

    _cancel() {
        if (this._timer) {
            GLib.Source.remove(this._timer);
            this._timer = 0;
        }
        this._picker?.destroy();
        this._picker = null;
        this._job = null;
    }

    _select() {
        if (this._picker)
            return;
        if (this._job) {
            this._cancel();
            return;
        }
        try {
            this._checkAllowed();
            const settings = loadSettings();
            const lastTarget = this._getReusableTarget();
            this._picker = new Picker(settings.delayMs, target => {
                this._picker = null;
                if (target)
                    this._schedule(target, settings);
            }, lastTarget);
        } catch (error) {
            Main.notifyError(title, error.message);
        }
    }

    _getReusableTarget() {
        const target = this._lastTarget;
        if (!target)
            return null;
        if (target.region) {
            const [x, y, width, height] = target.region;
            return x >= 0 && y >= 0 && width > 0 && height > 0 &&
                x + width <= global.stage.width && y + height <= global.stage.height
                ? target : null;
        }
        const {window} = target;
        const workspace = global.workspace_manager.get_active_workspace();
        return this._getWindowActor(window) && window.located_on_workspace(workspace)
            ? target : null;
    }

    _getWindowActor(window) {
        const actor = global.get_window_actors().find(candidate => candidate.metaWindow === window);
        return actor && !window.minimized && window.showing_on_its_workspace() ? actor : null;
    }

    _schedule(target, settings) {
        const job = {target, settings};
        this._job = job;
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, settings.delayMs, () => {
            this._timer = 0;
            void this._capture(job);
            return GLib.SOURCE_REMOVE;
        });
    }

    _checkAllowed() {
        if (Main.sessionMode.isLocked || Main.sessionMode.isGreeter ||
            this._lockdown.get_boolean('disable-save-to-disk'))
            throw new Error('Saving screenshots is not allowed in this session.');
    }

    async _capture(job) {
        try {
            this._checkAllowed();
            const time = GLib.DateTime.new_now_local();
            const {region, window} = job.target;
            let content;
            let scale = 1;
            let geometry = [0, 0, -1, -1];
            if (region) {
                const shooter = new Shell.Screenshot();
                [content, scale] = await shooter.screenshot_stage_to_content();
                if (this._job !== job)
                    return;
                const [x, y, width, height] = region;
                const left = Math.round(x * scale);
                const top = Math.round(y * scale);
                geometry = [
                    left, top,
                    Math.round((x + width) * scale) - left,
                    Math.round((y + height) * scale) - top,
                ];
            } else {
                const actor = this._getWindowActor(window);
                if (!actor)
                    throw new Error('The selected window is no longer available.');
                content = actor.paint_to_content(null);
                scale = actor.get_resource_scale();
            }

            const texture = content?.get_texture();
            if (!texture)
                throw new Error('The selected target could not be captured.');
            const [x, y, width, height] = geometry;
            if (region && (x + width > texture.get_width() || y + height > texture.get_height()))
                throw new Error('The selected region no longer fits the display.');
            const stream = Gio.MemoryOutputStream.new_resizable();
            try {
                await Shell.Screenshot.composite_to_stream(
                    texture, x, y, width, height, scale, null, 0, 0, 1, stream);
            } finally {
                stream.close(null);
            }
            if (this._job !== job)
                return;
            this._checkAllowed();
            const file = savePng(job.settings, stream.steal_as_bytes(), time);
            this._lastTarget = job.target;
            Main.notify(title, `Saved ${file.get_parse_name()}`);
        } catch (error) {
            if (this._job === job)
                Main.notifyError(title, error.message);
        } finally {
            if (this._job === job)
                this._job = null;
        }
    }
}
