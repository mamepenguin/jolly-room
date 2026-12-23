"""Import it in a script Blender runs, and an error there ends Blender with 1: by itself it prints the error, ends with 0, and the
model of the time before passes for a new one."""
import os
import sys
import traceback


def _stop(kind, value, trace):
    traceback.print_exception(kind, value, trace)
    print('FAILED', file=sys.stderr)
    sys.stdout.flush(); sys.stderr.flush()
    os._exit(1)


sys.excepthook = _stop
