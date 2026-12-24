import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const group = 'Screenshot';
const defaultPattern = '%Y_%m_%d-%H-%M_%S.png';

export function loadSettings() {
    const config = new GLib.KeyFile();
    const path = GLib.build_filenamev([GLib.get_user_config_dir(), 'weyland', 'config.ini']);
    try {
        config.load_from_file(path, GLib.KeyFileFlags.NONE);
    } catch (error) {
        if (!error.matches(GLib.FileError, GLib.FileError.NOENT))
            throw error;
    }

    const get = (key, fallback) => {
        try {
            return config.get_string(group, key).trim();
        } catch (error) {
            if (error.matches(GLib.KeyFileError, GLib.KeyFileError.KEY_NOT_FOUND) ||
                error.matches(GLib.KeyFileError, GLib.KeyFileError.GROUP_NOT_FOUND))
                return fallback;
            throw error;
        }
    };
    const delay = get('delay', '2');
    const delayMs = Math.ceil(Number(delay) * 1000);
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(delay) || delayMs > 2147483647)
        throw new Error('Set delay to a non-negative number of seconds (at most 2147483.647).');

    let directory = get('directory',
        GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_PICTURES) || GLib.get_home_dir());
    if (directory.startsWith('~/'))
        directory = GLib.build_filenamev([GLib.get_home_dir(), directory.slice(2)]);
    if (!GLib.path_is_absolute(directory))
        throw new Error('Set directory to an absolute path or a path starting with ~/.');

    const pattern = get('filename', defaultPattern);
    filenameAt(pattern, GLib.DateTime.new_now_local());
    return {delayMs, directory, pattern};
}

function filenameAt(pattern, time) {
    const name = time.format(pattern);
    if (!name || !name.endsWith('.png') || name.includes('/') || name === '.png')
        throw new Error('Set filename to a valid date/time pattern ending in .png, without a directory.');
    return name;
}

export function savePng(settings, bytes, time) {
    const directory = Gio.File.new_for_path(settings.directory);
    try {
        directory.make_directory_with_parents(null);
    } catch (error) {
        if (!error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
            throw error;
    }

    const name = filenameAt(settings.pattern, time);
    for (let index = 0; index <= 999; index++) {
        const basename = index === 0 ? name : `${name.slice(0, -4)}-${index}.png`;
        const file = directory.get_child(basename);
        let stream;
        try {
            stream = file.create(Gio.FileCreateFlags.PRIVATE, null);
        } catch (error) {
            if (error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
                continue;
            throw error;
        }

        try {
            stream.write_all(bytes.get_data(), null);
            stream.close(null);
            return file;
        } catch (error) {
            try {
                if (!stream.is_closed())
                    stream.close(null);
            } finally {
                file.delete(null);
            }
            throw error;
        }
    }
    throw new Error(`No unused filename for ${name}.`);
}
