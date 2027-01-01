# Connector test support

- [settings-world.mjs](<settings-world.mjs>): the connector's settings pages (its client.js and real chunks) in a
  scripted DSH page: slots, locale, configForms, the plugin manager, the model catalog and the connector's settings
  routes (phone/qr included), answered from the world; optionally a manual clock for the page's timers, and recorders
  of its console, storage, location and clipboard. Used by the settings-page area.
- [manual-clock.mjs](<manual-clock.mjs>): that clock, on its own.
- [settings-constants.mjs](<settings-constants.mjs>): its vocabulary (DSH contracts, the connector's page surfaces,
  the design's English words).
- [git-repository.mjs](<git-repository.mjs>): real Git repositories for the worktree cases, and a handle on any checkout. Used by
  the worktree and wire areas.
