import Clutter from 'gi://Clutter';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';

export class Picker {
    constructor(delayMs, onDone, lastTarget = null) {
        this._onDone = onDone;
        this._root = new St.Widget({
            reactive: true,
            layout_manager: new Clutter.FixedLayout(),
        });
        this._root.add_constraint(new Clutter.BindConstraint({
            source: global.stage,
            coordinate: Clutter.BindCoordinate.ALL,
        }));
        this._root.connect('key-press-event', (_actor, event) => this._onKeyPress(event));
        this._root.connect('button-press-event', (_actor, event) => this._beginDrag(event));
        this._root.connect('motion-event', (_actor, event) => this._updateDrag(event));
        this._root.connect('button-release-event', (_actor, event) => this._endDrag(event));

        const monitor = Main.layoutManager.currentMonitor;
        const width = Math.min(380, monitor.width - 32);
        const panel = new St.BoxLayout({
            style_class: 'weyland-picker',
            orientation: Clutter.Orientation.VERTICAL,
            width,
            x: monitor.x + Math.floor((monitor.width - width) / 2),
            y: monitor.y + 48,
        });
        this._root.add_child(panel);
        const title = new St.Label({text: `Capture after ${delayMs / 1000} s`});
        panel.add_child(title);
        const region = this._addButton(panel, 'Select a region…', () => this._showRegionPicker());
        if (lastTarget)
            this._addButton(panel, 'Use last selection', () => this._finish(lastTarget));

        const workspace = global.workspace_manager.get_active_workspace();
        const windows = global.get_window_actors()
            .map(actor => actor.metaWindow)
            .filter(window => !window.is_override_redirect() && !window.minimized &&
                window.located_on_workspace(workspace) && window.showing_on_its_workspace());
        if (windows.length > 0) {
            panel.add_child(new St.Label({text: 'Or choose a window:'}));
            const scroll = new St.ScrollView({
                overlay_scrollbars: true,
                hscrollbar_policy: St.PolicyType.NEVER,
                vscrollbar_policy: St.PolicyType.AUTOMATIC,
                height: Math.min(32 * windows.length + 8, Math.max(48, monitor.height - 240), 260),
            });
            const list = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL});
            scroll.set_child(list);
            panel.add_child(scroll);
            for (const window of windows)
                this._addButton(list, window.get_title() || 'Untitled window',
                    () => this._finish({window}));
        }

        this._panel = panel;
        Main.uiGroup.add_child(this._root);
        Main.uiGroup.set_child_above_sibling(this._root, null);
        Main.layoutManager.emit('system-modal-opened');
        this._grab = Main.pushModal(this._root);
        region.grab_key_focus();
    }

    _addButton(parent, text, action) {
        const label = new St.Label({text});
        label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        const button = new St.Button({
            style_class: 'weyland-picker-button',
            child: label,
            can_focus: true,
            x_expand: true,
            accessible_name: text,
        });
        button.connect('clicked', action);
        parent.add_child(button);
        return button;
    }

    _onKeyPress(event) {
        const key = event.get_key_symbol();
        if (key === Clutter.KEY_Escape) {
            this._finish(null);
            return Clutter.EVENT_STOP;
        }
        if (this._panel.visible && (key === Clutter.KEY_Tab || key === Clutter.KEY_ISO_Left_Tab)) {
            const backward = key === Clutter.KEY_ISO_Left_Tab ||
                (event.get_state() & Clutter.ModifierType.SHIFT_MASK);
            this._panel.navigate_focus(global.stage.get_key_focus(),
                backward ? St.DirectionType.TAB_BACKWARD : St.DirectionType.TAB_FORWARD, true);
            return Clutter.EVENT_STOP;
        }
        return Clutter.EVENT_PROPAGATE;
    }

    _showRegionPicker() {
        this._panel.hide();
        this._root.grab_key_focus();
        this._root.set_cursor_type(Clutter.CursorType.CROSSHAIR);
        this._rubberband = new St.Widget({
            style_class: 'select-area-rubberband',
            visible: false,
        });
        this._root.add_child(this._rubberband);
    }

    _beginDrag(event) {
        if (!this._rubberband || this._origin || event.get_button() !== 1)
            return Clutter.EVENT_PROPAGATE;
        this._origin = this._point(event);
        return Clutter.EVENT_STOP;
    }

    _point(event) {
        const [x, y] = event.get_coords();
        return [
            Math.min(Math.max(Math.floor(x), 0), global.stage.width),
            Math.min(Math.max(Math.floor(y), 0), global.stage.height),
        ];
    }

    _geometry(event) {
        const [x, y] = this._point(event);
        const [startX, startY] = this._origin;
        return [Math.min(x, startX), Math.min(y, startY), Math.abs(x - startX), Math.abs(y - startY)];
    }

    _updateDrag(event) {
        if (!this._origin)
            return Clutter.EVENT_PROPAGATE;
        const [x, y, width, height] = this._geometry(event);
        this._rubberband.set_position(x, y);
        this._rubberband.set_size(width, height);
        this._rubberband.show();
        return Clutter.EVENT_STOP;
    }

    _endDrag(event) {
        if (!this._origin || event.get_button() !== 1)
            return Clutter.EVENT_PROPAGATE;
        const region = this._geometry(event);
        this._origin = null;
        if (region[2] > 0 && region[3] > 0)
            this._finish({region});
        else
            this._rubberband.hide();
        return Clutter.EVENT_STOP;
    }

    _finish(target) {
        this.destroy();
        this._onDone(target);
    }

    destroy() {
        if (!this._root)
            return;
        if (this._grab)
            Main.popModal(this._grab);
        this._root.destroy();
        this._root = null;
    }
}
