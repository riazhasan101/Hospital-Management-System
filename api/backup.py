"""Safe copy of the live database, checked, with old copies pruned.

    python backup.py                 one backup now
    python backup.py --loop          one backup every NIROG_BACKUP_EVERY_HOURS (default 6)

Restore: stop the api container, copy a backup file over /data/nirog.db, delete nirog.db-wal and nirog.db-shm, start again.
"""
import os
import sqlite3
import sys
import time
from pathlib import Path

DB = os.environ.get('NIROG_DB', '/data/nirog.db')
OUT = Path(os.environ.get('NIROG_BACKUP_DIR', '/backups'))
KEEP_DAYS = int(os.environ.get('NIROG_BACKUP_KEEP_DAYS', '14'))
EVERY_HOURS = float(os.environ.get('NIROG_BACKUP_EVERY_HOURS', '6'))


def backup():
    if not os.path.exists(DB):
        print(f'backup: {DB} does not exist yet', flush=True)
        return None
    OUT.mkdir(parents=True, exist_ok=True)
    tmp = OUT / 'nirog-in-progress.tmp'
    src = sqlite3.connect(f'file:{DB}?mode=ro', uri=True, timeout=30)
    dst = sqlite3.connect(tmp)
    try:
        src.backup(dst)  # consistent even while the api is writing
        ok = dst.execute('PRAGMA integrity_check').fetchone()[0]
    finally:
        dst.close()
        src.close()
    if ok != 'ok':
        tmp.unlink(missing_ok=True)
        print(f'backup: FAILED integrity check: {ok}', flush=True)
        return None
    final = OUT / time.strftime('nirog-%Y%m%d-%H%M%S.db', time.gmtime())
    tmp.replace(final)
    cutoff = time.time() - KEEP_DAYS * 86400
    for f in OUT.glob('nirog-*.db'):
        if f.stat().st_mtime < cutoff:
            f.unlink()
    print(f'backup: wrote {final.name} ({final.stat().st_size // 1024} KB), keeping {KEEP_DAYS} days', flush=True)
    return final


if __name__ == '__main__':
    if '--loop' in sys.argv:
        while True:
            try:
                backup()
            except Exception as e:  # keep the loop alive; the next run may succeed
                print(f'backup: FAILED {e!r}', flush=True)
            time.sleep(EVERY_HOURS * 3600)
    else:
        sys.exit(0 if backup() else 1)
