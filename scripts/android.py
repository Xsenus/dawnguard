"""Build the bundled offline Android package; signing keys stay with the publisher."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED
import json
import os
import shutil
import subprocess

root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
version = json.loads((root / 'package.json').read_bytes())['version']
major, minor, patch = map(int, version.split('.'))
version_code = major * 1000000 + minor * 1000 + patch
source = dist / 'channels' / f'dawn-rustore-{version}.zip'
sdk = Path(os.environ.get('ANDROID_HOME') or os.environ['ANDROID_SDK_ROOT'])
tools = sdk / 'build-tools' / '36.0.0'
platform = sdk / 'platforms' / 'android-36' / 'android.jar'
ext = '.exe' if os.name == 'nt' else ''
aapt = tools / ('aapt2' + ext)
align = tools / ('zipalign' + ext)
target = dist / f'dawn-rustore-{version}-unsigned.apk'

def run(*args):
    subprocess.run(list(map(str, args)), check=True, cwd=root)

if not source.is_file():
    raise SystemExit('Run npm run build:channels before building Android')
run('node', 'scripts/artwork.cjs')
with TemporaryDirectory(dir=dist) as folder:
    temp = Path(folder)
    assets, res = temp / 'assets', temp / 'res'
    classes, dex = temp / 'classes', temp / 'dex'
    for directory in [assets, res / 'drawable-nodpi', classes, dex]:
        directory.mkdir(parents=True)
    with ZipFile(source) as archive:
        for name in archive.namelist():
            if not (assets / name).resolve().is_relative_to(assets):
                raise ValueError(name)
        archive.extractall(assets)
    shutil.copyfile(dist / 'publication/rustore/icon.png', res / 'drawable-nodpi/icon.png')
    run(aapt, 'compile', '--dir', res, '-o', temp / 'res.zip')
    apk = temp / 'base.apk'
    run(aapt, 'link', '-I', platform, '--manifest', root / 'android/AndroidManifest.xml',
        '--version-code', version_code, '--version-name', version,
        '-A', assets, '-o', apk, temp / 'res.zip')
    run('javac', '-encoding', 'UTF-8', '--release', '11', '-classpath', platform,
        '-d', classes, root / 'android/MainActivity.java')
    run('java', '-classpath', tools / 'lib/d8.jar', 'com.android.tools.r8.D8',
        '--lib', platform, '--min-api', '26', '--output', dex, *sorted(classes.rglob('*.class')))
    # Materialise local file sizes before zipalign checks both ZIP headers.
    merged = temp / 'with-dex.apk'
    with ZipFile(apk) as resources, ZipFile(merged, 'w', compression=ZIP_DEFLATED) as package:
        for item in resources.infolist():
            package.writestr(item.filename, resources.read(item), compress_type=item.compress_type)
        package.write(dex / 'classes.dex', 'classes.dex')
    run(align, '-f', '-P', '16', '4', merged, target)
    run(align, '-c', '-P', '16', '4', target)
    with ZipFile(target) as package, ZipFile(source) as web:
        if package.testzip() or 'classes.dex' not in package.namelist():
            raise ValueError('Invalid APK')
        for name in web.namelist():
            if web.read(name) != package.read('assets/' + name):
                raise ValueError(name)
    run(aapt, 'dump', 'badging', target)
    print(target.name, target.stat().st_size, 'bytes. Unsigned.')
