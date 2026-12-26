"""Deterministic public-only packages independent of build time and host OS."""
from pathlib import Path
import json
import sys
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

base = Path(sys.argv[1]).resolve()
target = Path(sys.argv[2])
names = json.load(sys.stdin)
with ZipFile(target, 'w') as archive:
    for name in names:
        source = base / name
        if source.resolve() != source or not source.is_relative_to(base) or not source.is_file():
            raise ValueError(name)
        if name not in ('index.html', 'licenses.txt') and not name.startswith('assets/'):
            raise ValueError(name)
        entry = ZipInfo(name, (2020, 1, 1, 0, 0, 0))
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, source.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
with ZipFile(target) as archive:
    if archive.testzip() or archive.namelist() != names:
        raise ValueError('invalid channel archive')
