"""Single source of truth for the BB_EXCEL application version.

Kept free of imports and side effects so the desktop launcher, the backend and the
build tooling can all read it. It is deliberately not configurable through .env:
older installs wrote VERSION="1.0.0" into their .env, which must not mask the
version of the build that is actually running.
"""

APP_VERSION = "1.5.0"
