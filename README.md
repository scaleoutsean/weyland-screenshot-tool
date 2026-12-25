# Weyland Screenshot Tool

A delayed PNG screenshot picker for Ubuntu 26.04.1 LTS with GNOME Shell 50 on Wayland.

## Install

From this directory:

```sh
gnome-extensions pack --extra-source=picker.js --extra-source=settings.js
gnome-extensions install weyland-screenshot@weyland-yutani.shell-extension.zip
```

If GNOME reports `Can't recursively copy directory`, its cache and extension
directory may be on different filesystems. Stage the install on the same
filesystem as the extension:

```sh
XDG_CACHE_HOME="${XDG_DATA_HOME:-$HOME/.local/share}" \
  gnome-extensions install weyland-screenshot@weyland-yutani.shell-extension.zip
```

Log out and back in so GNOME discovers the extension, then run:

```sh
gnome-extensions enable weyland-screenshot@weyland-yutani
```

## Use

Press **Super+Shift+S**, then choose a window or drag a region. The timer starts
when the picker closes. Open a menu or make any other changes before it fires.
Region mode captures what is visible in that rectangle. Window mode follows the
selected window, not keyboard focus. If the selected window closes or is minimized
before capture, nothing is saved.

After a successful capture, choose **Use last selection** in the picker to capture
the same window or region again with the current delay. The option is hidden if
the window is unavailable or the rectangle no longer fits. Display changes clear
a remembered region. The selection does not survive an extension restart or reboot.

Press **Esc** to close the picker without capturing. Press the shortcut again
during the delay to cancel. The built-in **Print Screen** shortcut is unchanged.

## Update

To update an installed copy from source, rebuild and replace the bundle:

```sh
gnome-extensions pack --extra-source=picker.js --extra-source=settings.js --force
XDG_CACHE_HOME="${XDG_DATA_HOME:-$HOME/.local/share}" \
  gnome-extensions install --force weyland-screenshot@weyland-yutani.shell-extension.zip
```

Log out and back in to load the new code. No reboot is needed.

## Configure

Optional: create `~/.config/weyland/config.ini`:

```ini
[Screenshot]
delay=2
directory=~/Pictures
filename=%Y_%m_%d-%H-%M_%S.png
```

The file is read each time the picker opens. `delay` is in seconds and supports
fractions such as `0.12`, or `0` for immediate capture. Without a directory setting,
the extension uses GNOME's Pictures directory, or your home directory if unset.
The filename is a GLib date/time format that must end in `.png`. If the name
already exists, the extension adds a numeric suffix rather than overwriting it.

To change the default shortcut, use the schema installed with the extension:

```sh
gsettings --schemadir "${XDG_DATA_HOME:-$HOME/.local/share}/gnome-shell/extensions/weyland-screenshot@weyland-yutani/schemas" \
  set org.gnome.shell.extensions.weyland-screenshot select-screenshot "['<Super><Shift>p']"
```
